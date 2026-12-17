"""CPU inference for the ReCoDE constitutional pilot."""
import json
import os
import re
from pathlib import Path

import streamlit as st

REPOSITORY = "Archmage64/ReCoDE-Legal-Intelligence"
REVISION = "2f55faec9a3c3e25357d421f3b4acab3a6802533"
ROOT = Path(__file__).resolve().parent
PASSAGES = {
    p["passage_id"]: p for p in map(json.loads, (ROOT / "data/passages.jsonl").read_text(encoding="utf8").splitlines())
}
os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
os.environ.setdefault("HF_HUB_DOWNLOAD_TIMEOUT", "90")
os.environ.setdefault("OMP_NUM_THREADS", "2")


def artifact(filename):
    from huggingface_hub import hf_hub_download

    return Path(hf_hub_download(REPOSITORY, filename, revision=REVISION, token=False))


@st.cache_resource(show_spinner=False)
def retrieval():
    import torch
    import numpy as np
    from transformers import AutoModel, AutoTokenizer
    from train_retrieval import RetrievalAdapter

    torch.set_num_threads(2)
    folder = "multilingual-e5-small/"
    for name in ("config.json", "tokenizer_config.json", "special_tokens_map.json",
                 "tokenizer.json", "model.safetensors"):
        directory = artifact(folder + name).parent
    tokenizer = AutoTokenizer.from_pretrained(directory, local_files_only=True)
    encoder = AutoModel.from_pretrained(directory, local_files_only=True, use_safetensors=True).eval()
    checkpoint = torch.load(artifact("retrieval_adapter.pt"), map_location="cpu", weights_only=True)
    adapter = RetrievalAdapter(checkpoint["input_size"], checkpoint["bottleneck"])
    adapter.load_state_dict(checkpoint["state_dict"])
    with np.load(artifact("passage_embeddings.npz"), allow_pickle=False) as archive:
        ids = archive["passage_ids"].tolist()
        if set(ids) != set(PASSAGES):
            raise ValueError("Passage IDs do not match the model snapshot")
        vectors = {name: torch.from_numpy(archive[name]) for name in ("e5_frozen", "e5_contrastive")}
    return tokenizer, encoder, adapter.eval(), ids, vectors


def query_vector(query, adapted=False):
    import torch

    tokenizer, encoder, adapter, ids, vectors = retrieval()
    inputs = tokenizer("query: " + query, truncation=True, max_length=512, return_tensors="pt")
    with torch.inference_mode():
        hidden = encoder(**inputs).last_hidden_state
        mask = inputs.attention_mask.unsqueeze(-1)
        pooled = (hidden * mask).sum(1) / mask.sum(1).clamp_min(1)
        embedding = torch.nn.functional.normalize(pooled, dim=-1)
        if adapted:
            embedding = adapter(embedding)
        matrix = vectors["e5_contrastive" if adapted else "e5_frozen"]
        scores = (matrix @ embedding[0]).tolist()
    return embedding[0].numpy(), dict(zip(ids, scores))


def search(query, adapted=False):
    _, original = query_vector(query, adapted)
    ids = list(original)
    scores = list(original.values())
    # Bridge common bilingual vocabulary and the wording of the English sources.
    terms = (
        (("আইনজীবী", "উকিল", "lawyer", "attorney", "counsel"), ("legal practitioner", "assistance of counsel")),
        (("ম্যাজিস্ট্রেট", "magistrate"), ("magistrate",)),
        (("বাকস্বাধীনতা", "বাক্‌স্বাধীনতা", "মত প্রকাশ", "মতপ্রকাশ", "freedom of speech"),
         ("freedom of speech", "freedom of expression", "freedom of thought")),
    )
    query = query.casefold()
    for aliases, source_terms in terms:
        if any(alias in query for alias in aliases):
            for index, key in enumerate(ids):
                passage = PASSAGES[key]
                text = (passage["title"] + " " + passage["text"]).casefold()
                if any(term in text for term in source_terms):
                    scores[index] += 0.05
    return [key for _, key in sorted(zip(scores, ids), key=lambda item: (-item[0], item[1]))]


@st.cache_resource(show_spinner=False)
def strategy():
    import numpy as np
    from case_preparation import ACTIONS, FEATURES

    # These are the published Double DQN weights exported as NumPy arrays.
    with np.load(ROOT / "data/strategy_dqn.npz", allow_pickle=False) as weights:
        if tuple(weights["features"]) != FEATURES or tuple(weights["actions"]) != ACTIONS:
            raise ValueError("Unsupported policy checkpoint")
        layers = [(weights[f"{i}.weight"], weights[f"{i}.bias"]) for i in (0, 2, 4)]

    def choose(case):
        values = case.state()
        for i, (weight, bias) in enumerate(layers):
            values = weight @ values + bias
            if i < len(layers) - 1:
                values = np.maximum(values, 0)
        return int(np.argmax(np.where(case.valid(), values, -np.inf)))

    return choose


def simulate(profile_id, budget, witness, record, moves=(), *, source_id=None, objection=True):
    from case_preparation import (
        ACTIONS, COSTS, PROFILES, CaseProfile, PreparationCase, fixed_action, heuristic_action, strategy_episode,
    )

    if profile_id == "custom" and (source_id in {"own", "none"} or
                                    re.fullmatch(r"law-\d+(?:-\d+)?|bdc-[a-z0-9]+", source_id or "")):
        profile = CaseProfile("custom", "interactive", "general", source_id, (budget, budget),
                              float(witness), float(record), float(objection))
    elif profile_id == "custom":
        passage = PASSAGES[source_id]
        if passage["country_code"] != "BD":
            raise ValueError("The policy only supports Bangladesh")
        topic = "expression" if passage["topic"] == "freedom_of_expression" else "detention"
        profile = CaseProfile("custom", "interactive", topic, source_id, (budget, budget),
                              float(witness), float(record), float(objection))
    else:
        profile = next(p for p in PROFILES if p.profile_id == profile_id)
    try:
        choose = strategy()
        agent_type = "trained"
    except (OSError, ValueError, KeyError):
        choose = heuristic_action
        agent_type = "heuristic"
    options = dict(budget_override=budget, witness_override=witness, record_override=record,
                   source_available=profile.source_id != "none")
    if not isinstance(moves, (tuple, list)) or len(moves) > len(ACTIONS):
        raise ValueError("Invalid action history")

    # Replay each choice against the same constraints as the trained policy.
    case = PreparationCase(profile, 40000, **options)
    trace = []
    for name in moves:
        action = ACTIONS.index(name)
        reward, result = case.step(action)
        trace.append({"action": name, "remaining_budget": case.budget,
                      "reward": reward, "result": result})
    manual = {
        **case.grade(), "trace": trace, "steps": len(trace), "initial_budget": budget,
        "submitted": case.terminal,
        "available": [name for name, valid in zip(ACTIONS, case.valid()) if valid],
        "suggestion": None if case.terminal else ACTIONS[choose(case)],
    }
    return {
        "manual": manual,
        "costs": dict(zip(ACTIONS, COSTS)),
        "agent": strategy_episode(profile, 40000, choose, **options),
        "agent_type": agent_type,
        "agent_experimental": profile.topic == "general" and agent_type == "trained",
        "baseline": strategy_episode(profile, 40000, fixed_action, **options)
    }
