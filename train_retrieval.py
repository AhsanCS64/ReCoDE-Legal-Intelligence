from collections import defaultdict
from contextlib import nullcontext

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F
from transformers import AutoModel, AutoTokenizer


ENCODER_ID = "intfloat/multilingual-e5-small"
ENCODER_REVISION = "614241f622f53c4eeff9890bdc4f31cfecc418b3"
SEED = 73


class RetrievalAdapter(nn.Module):
    def __init__(self, width, bottleneck=64):
        super().__init__()
        self.down = nn.Linear(width, bottleneck, bias=False)
        self.up = nn.Linear(bottleneck, width, bias=False)
        nn.init.zeros_(self.up.weight)

    def forward(self, embeddings):
        return F.normalize(embeddings + self.up(F.gelu(self.down(embeddings))), dim=-1)


def encode_texts(texts, device):
    tokenizer = AutoTokenizer.from_pretrained(ENCODER_ID, revision=ENCODER_REVISION)
    encoder = AutoModel.from_pretrained(ENCODER_ID, revision=ENCODER_REVISION, use_safetensors=True)
    encoder.to(device).eval()
    batches = []
    with torch.inference_mode():
        for start in range(0, len(texts), 12):
            inputs = tokenizer(texts[start:start + 12], padding=True, truncation=True,
                               max_length=512, return_tensors="pt").to(device)
            precision = torch.autocast("cuda", dtype=torch.float16) if device.type == "cuda" else nullcontext()
            with precision:
                output = encoder(**inputs).last_hidden_state
            mask = inputs.attention_mask.unsqueeze(-1)
            pooled = (output.float() * mask).sum(1) / mask.sum(1).clamp_min(1)
            batches.append(F.normalize(pooled, dim=-1).cpu())
    del encoder
    return torch.cat(batches).clone()


def retrieval_split(queries):
    # Keep both languages of each family together. Keep the pilot holdout fixed.
    dev_families = {"in-arrest-deadline", "pk-speech-right", "us-seizure"}
    split = {name: [] for name in ("train", "validation", "test")}
    for row in queries:
        name = ("test" if row["split"] == "holdout" else
                "validation" if row["query_family_id"] in dev_families else "train")
        split[name].append(row)
    family_sets = [{row["query_family_id"] for row in rows} for rows in split.values()]
    assert all(family_sets[i].isdisjoint(family_sets[j]) for i in range(3) for j in range(i))
    return split


def evaluate_retrieval(rows, passages, score_rows, method):
    results = []
    for row in rows:
        scores = score_rows(row)
        candidates = [p for p in passages if p["country_code"] == row["country_code"]]
        ranked = sorted((p["passage_id"] for p in candidates if p["passage_id"] in scores),
                        key=lambda key: (-scores[key], key))
        rank = next((i for i, key in enumerate(ranked, 1) if key in row["positive_passage_ids"]), None)
        results.append({"query_id": row["query_id"], "language": row["language"], "method": method,
                        "rank": rank, "top_3": ranked[:3]})
    return results


def retrieval_metrics(results):
    report = {}
    for language in ("all", "en", "bn"):
        ranks = [row["rank"] for row in results if language == "all" or row["language"] == language]
        report[language] = {"n": len(ranks),
                            "recall_at_1": sum(rank == 1 for rank in ranks) / len(ranks),
                            "recall_at_3": sum(rank is not None and rank <= 3 for rank in ranks) / len(ranks),
                            "mrr": float(np.mean([1 / rank if rank else 0 for rank in ranks]))}
    return report


def train_retrieval(passages, queries, triplets, bm25_ranking, output, write_json, write_jsonl):
    torch.manual_seed(SEED)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print("Embedding device:", device, flush=True)
    split = retrieval_split(queries)
    passage_index = {row["passage_id"]: i for i, row in enumerate(passages)}
    query_index = {row["query_id"]: i for i, row in enumerate(queries)}
    values = encode_texts(
        [f'passage: {row["title"]}. {row["text"]}' for row in passages] +
        [f'query: {row["query"]}' for row in queries], device)
    p_base = values[:len(passages)].to(device)
    q_base = values[len(passages):].to(device)
    base_scores = (q_base @ p_base.T).cpu().numpy()

    def semantic_scores(matrix, row):
        return dict(zip(passage_index, matrix[query_index[row["query_id"]]].tolist()))

    def lexical_scores(row):
        corpus = [p for p in passages if p["country_code"] == row["country_code"]]
        return {key: -i for i, key in enumerate(bm25_ranking(row["query"], corpus))}

    training_ids = {row["query_id"] for row in split["train"]}
    negatives_by_query = defaultdict(set)
    for row in triplets:
        if row["query_id"] in training_ids:
            negatives_by_query[row["query_id"]].add(row["negative_passage_id"])
    assert set(negatives_by_query) == training_ids
    groups = []
    for row in split["train"]:
        q = query_index[row["query_id"]]
        targets = [row["positive_passage_ids"][0], *sorted(negatives_by_query[row["query_id"]])]
        groups.append((q, [passage_index[key] for key in targets]))

    adapter = RetrievalAdapter(p_base.shape[1]).to(device)
    optimizer = torch.optim.AdamW(adapter.parameters(), lr=0.002, weight_decay=0.01)
    history, best = [], None
    for epoch in range(1, 51):
        adapter.train()
        q_out, p_out = adapter(q_base), adapter(p_base)
        losses = [
            F.cross_entropy((q_out[q] @ p_out[p].T / 0.07).unsqueeze(0),
                            torch.zeros(1, dtype=torch.long, device=device))
            for q, p in groups
        ]
        contrastive_loss = torch.stack(losses).mean()
        q_train = [q for q, _ in groups]
        p_train = sorted({p for _, group in groups for p in group})
        anchor = ((q_out[q_train] - q_base[q_train]).square().sum(-1).mean()
                  + (p_out[p_train] - p_base[p_train]).square().sum(-1).mean())
        optimizer.zero_grad()
        (contrastive_loss + 0.20 * anchor).backward()
        optimizer.step()
        adapter.eval()
        with torch.no_grad():
            scores = (adapter(q_base) @ adapter(p_base).T).cpu().numpy()
        validation = evaluate_retrieval(split["validation"], passages,
                                       lambda row: semantic_scores(scores, row), "e5_contrastive")
        criterion = retrieval_metrics(validation)["all"]["mrr"]
        history.append({"epoch": epoch, "contrastive_loss": contrastive_loss.item(), "validation_mrr": criterion})
        if best is None or criterion > best[0]:
            best = criterion, epoch, {key: value.detach().cpu().clone() for key, value in adapter.state_dict().items()}
    assert np.isfinite(history[-1]["contrastive_loss"])
    assert any(tensor.abs().sum().item() > 0 for key, tensor in best[2].items() if key == "up.weight")
    adapter.load_state_dict(best[2])
    with torch.no_grad():
        p_final = adapter(p_base).cpu()
        adapted_scores = (adapter(q_base).cpu() @ p_final.T).numpy()
    print("Selected contrastive epoch:", best[1], flush=True)
    methods = {
        "bm25": lexical_scores,
        "e5_frozen": lambda row: semantic_scores(base_scores, row),
        "e5_contrastive": lambda row: semantic_scores(adapted_scores, row),
    }
    report = {
        "encoder_id": ENCODER_ID, "encoder_revision": ENCODER_REVISION, "device": str(device),
        "selected_epoch": best[1], "query_counts": {name: len(rows) for name, rows in split.items()},
        "train_triplets": sum(len(group) - 1 for _, group in groups),
        "initial_contrastive_loss": history[0]["contrastive_loss"],
        "final_contrastive_loss": history[-1]["contrastive_loss"],
        "validation": {}, "test": {},
    }
    predictions = []
    for name in ("validation", "test"):
        for method, scorer in methods.items():
            rows = evaluate_retrieval(split[name], passages, scorer, method)
            report[name][method] = retrieval_metrics(rows)
            predictions.extend({"split": name, **row} for row in rows)
    report["recommended_retriever"] = (
        "e5_contrastive" if report["validation"]["e5_contrastive"]["all"]["mrr"] >
        report["validation"]["e5_frozen"]["all"]["mrr"] else "e5_frozen")
    torch.save({"state_dict": best[2], "encoder_id": ENCODER_ID,
                "encoder_revision": ENCODER_REVISION, "input_size": p_base.shape[1],
                "bottleneck": 64, "max_length": 512, "selected_epoch": best[1]},
               output / "retrieval_adapter.pt")
    np.savez_compressed(output / "passage_embeddings.npz",
                        passage_ids=np.array(list(passage_index)), e5_frozen=p_base.cpu().numpy(),
                        e5_contrastive=p_final.numpy())
    write_json(output / "retrieval_report.json", report)
    write_json(output / "retrieval_split.json",
               {name: [row["query_id"] for row in rows] for name, rows in split.items()})
    write_jsonl(output / "retrieval_predictions.jsonl", predictions)
    write_jsonl(output / "retrieval_training_history.jsonl", history)
    print("Retrieval test:", report["test"], flush=True)
    return report
