from collections import deque
from copy import deepcopy
from dataclasses import dataclass
import random

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F


ACTIONS = ("check_timeline", "interview_witness", "obtain_record", "verify_provision",
           "address_objection", "corroborate_evidence", "submit_argument")
COSTS = (1, 2, 2, 1, 2, 1, 0)
TIMELINE, WITNESS, RECORD, SOURCE, OBJECTION, CORROBORATE, SUBMIT = range(len(ACTIONS))
EXPLORE_SEED = 138


@dataclass(frozen=True)
class CaseProfile:
    profile_id: str
    split: str
    topic: str
    source_id: str
    budget_bounds: tuple[int, int]
    witness_odds: float
    record_odds: float
    objection_odds: float


# Probabilities and point values are scenario design choices. They are not judicial data.
PROFILES = (
    CaseProfile("speech-event", "train", "expression", "bd-39", (4, 8), .72, .38, .65),
    CaseProfile("speech-publication", "train", "expression", "bd-39", (5, 9), .30, .83, .72),
    CaseProfile("ordinary-custody", "train", "detention", "bd-33-1-2", (4, 8), .55, .70, .42),
    CaseProfile("preventive-order", "train", "detention", "bd-33-3-4", (4, 9), .28, .82, .90),
    CaseProfile("speech-interview", "validation", "expression", "bd-39", (5, 8), .69, .44, .76),
    CaseProfile("detention-disputed-time", "validation", "detention", "bd-33-1-2", (4, 7), .35, .72, .58),
    CaseProfile("speech-letter", "test", "expression", "bd-39", (4, 7), .28, .92, .84),
    CaseProfile("detention-stop", "test", "detention", "bd-33-1-2", (3, 6), .87, .28, .52),
    CaseProfile("preventive-grounds", "test", "detention", "bd-33-5-6", (5, 8), .40, .78, .90),
)
FEATURES = ("budget_fraction", "detention_topic", "witness_lead", "record_lead",
            "objection_notice", "witness_found", "record_found") + tuple(
                "done_" + action for action in ACTIONS[:-1])


class PreparationCase:
    def __init__(self, profile, seed, *, witness_override=None, record_override=None, budget_override=None,
                 source_available=True):
        self.profile = profile
        self.seed = seed
        rng = np.random.default_rng(seed)
        sampled = int(rng.integers(profile.budget_bounds[0], profile.budget_bounds[1] + 1))
        self.initial_budget = sampled if budget_override is None else budget_override
        self.source_available = source_available
        self.budget = self.initial_budget
        self.witness_lead = float(np.clip(profile.witness_odds + rng.uniform(-.23, .23), .02, .98))
        self.record_lead = float(np.clip(profile.record_odds + rng.uniform(-.23, .23), .02, .98))
        self.objection = bool(rng.random() < profile.objection_odds)
        self.witness_exists = bool(rng.random() < self.witness_lead)
        self.record_exists = bool(rng.random() < self.record_lead)
        if witness_override is not None:
            self.witness_exists = bool(witness_override)
            self.witness_lead = float(witness_override)
        if record_override is not None:
            self.record_exists = bool(record_override)
            self.record_lead = float(record_override)
        self.flags = np.zeros(len(ACTIONS) - 1, dtype=bool)
        self.witness_found = False
        self.record_found = False
        self.terminal = False

    def state(self):
        return np.asarray([self.budget / 9, self.profile.topic == "detention",
                           self.witness_lead, self.record_lead, self.objection,
                           self.witness_found, self.record_found, *self.flags], dtype=np.float32)

    def valid(self):
        mask = np.asarray([self.budget >= cost for cost in COSTS])
        mask[:-1] &= ~self.flags
        mask[SOURCE] &= self.source_available
        mask[RECORD] &= self.flags[TIMELINE]
        has_evidence = self.witness_found or self.record_found
        mask[OBJECTION] &= self.objection and self.flags[SOURCE] and has_evidence
        mask[CORROBORATE] &= has_evidence
        if self.terminal:
            mask[:] = False
        return mask

    def grade(self):
        evidence = float(self.witness_found) * 2.2 + float(self.record_found) * 3.4
        cited = bool(self.flags[SOURCE])
        supported = evidence > 0 and cited
        addressed = bool(self.flags[OBJECTION])
        score = (.6 * self.flags[TIMELINE] + evidence + 2.1 * cited + 1.8 * supported
                 + 2.9 * addressed + 1.3 * self.flags[CORROBORATE])
        return {"rubric_score": float(score), "source_verified": cited, "evidence_supported": supported,
                "objection_addressed": addressed, "objection_present": self.objection,
                "witness_found": self.witness_found, "record_found": self.record_found,
                "budget_spent": self.initial_budget - self.budget}

    def step(self, action):
        if not self.valid()[action]:
            raise ValueError(f"Infeasible action: {ACTIONS[action]}")
        if action == SUBMIT:
            self.terminal = True
            return self.grade()["rubric_score"], "Argument evaluated against the simulation rubric"
        self.flags[action] = True
        self.budget -= COSTS[action]
        detail = {
            TIMELINE: "Timeline established and record search unlocked",
            SOURCE: f"Source verified: {self.profile.source_id}",
            OBJECTION: "Known objection addressed with evidence and a provision",
            CORROBORATE: "Available evidence corroborated",
        }
        if action == WITNESS:
            self.witness_found = self.witness_exists
            detail[action] = "Witness statement obtained" if self.witness_found else "Witness unavailable"
        if action == RECORD:
            self.record_found = self.record_exists
            detail[action] = "Record obtained" if self.record_found else "Record unavailable"
        return -0.18 * COSTS[action], detail[action]


class StrategyDQN(nn.Sequential):
    def __init__(self):
        super().__init__(nn.Linear(len(FEATURES), 64), nn.ReLU(), nn.Linear(64, 64),
                         nn.ReLU(), nn.Linear(64, len(ACTIONS)))


def strategy_action(model, case):
    with torch.no_grad():
        scores = model(torch.from_numpy(case.state()))
        return int(scores.masked_fill(~torch.from_numpy(case.valid()), -torch.inf).argmax())


def fixed_action(case):
    mask = case.valid()
    return next(action for action in (SOURCE, TIMELINE, RECORD, WITNESS, OBJECTION, CORROBORATE, SUBMIT)
                if mask[action])


def heuristic_action(case):
    has_evidence = case.witness_found or case.record_found
    source_bonus = 0.9 if case.flags[SOURCE] else 0.0
    checks = {
        SOURCE: 2.1 + 1.8 * has_evidence,
        OBJECTION: 2.9 / COSTS[OBJECTION],
        CORROBORATE: 1.3,
        TIMELINE: .6 + (3.4 * case.record_lead / 3 if case.budget >= 3 else 0),
        RECORD: case.record_lead * (3.4 + source_bonus) / COSTS[RECORD],
        WITNESS: case.witness_lead * (2.2 + source_bonus) / COSTS[WITNESS],
        SUBMIT: .18,
    }
    return max((action for action, valid in enumerate(case.valid()) if valid), key=checks.get)


def strategy_episode(profile, seed, policy, **overrides):
    case = PreparationCase(profile, seed, **overrides)
    total_return, trace = 0.0, []
    while not case.terminal:
        action = policy(case)
        reward, result = case.step(action)
        total_return += reward
        trace.append({"action": ACTIONS[action], "remaining_budget": case.budget,
                      "reward": reward, "result": result})
        assert len(trace) <= len(ACTIONS)
    return {"profile_id": profile.profile_id, "topic": profile.topic, "source_id": profile.source_id,
            "seed": seed, "return": total_return, "initial_budget": case.initial_budget,
            **case.grade(), "steps": len(trace), "trace": trace}


def make_cases(split, count, seed):
    profiles = [profile for profile in PROFILES if profile.split == split]
    return [(profile, seed + index * 1000 + n) for index, profile in enumerate(profiles) for n in range(count)]


def summarize_strategies(results):
    objections = [row["objection_addressed"] for row in results if row["objection_present"]]
    return {"n": len(results), "mean_return": float(np.mean([row["return"] for row in results])),
            "mean_rubric_score": float(np.mean([row["rubric_score"] for row in results])),
            "mean_budget_spent": float(np.mean([row["budget_spent"] for row in results])),
            "supported_argument_rate": float(np.mean([row["evidence_supported"] for row in results])),
            "objection_addressed_rate": float(np.mean(objections)) if objections else None,
            "objection_cases": len(objections)}


def paired_gain(candidate, baseline, seed):
    differences = np.array([a["return"] - b["return"] for a, b in zip(candidate, baseline)])
    groups = sorted({row["profile_id"] for row in candidate})
    rng = np.random.default_rng(seed)
    sample_means = []
    for profile in groups:
        values = differences[[row["profile_id"] == profile for row in candidate]]
        sample_means.append(rng.choice(values, size=(1500, len(values)), replace=True).mean(axis=1))
    low, high = np.quantile(np.mean(sample_means, axis=0), [.025, .975])
    return {"mean_return_gain": float(differences.mean()), "paired_bootstrap_95": [float(low), float(high)]}


def test_simulator():
    assert len({profile.profile_id for profile in PROFILES}) == len(PROFILES)
    case = PreparationCase(PROFILES[0], 17, witness_override=True, record_override=True, budget_override=8)
    case.objection = True
    assert not case.valid()[RECORD] and not case.valid()[OBJECTION]
    try:
        case.step(RECORD)
    except ValueError:
        pass
    else:
        raise AssertionError("Record search should require a timeline")
    for action in (TIMELINE, RECORD, SOURCE, OBJECTION, CORROBORATE):
        assert case.valid()[action]
        case.step(action)
    assert case.grade()["evidence_supported"] and case.grade()["objection_addressed"]
    assert not case.valid()[RECORD] and case.budget >= 0
    reward, _ = case.step(SUBMIT)
    assert reward == case.grade()["rubric_score"] and not case.valid().any()


def train_strategy(output, write_json, write_jsonl, passages, episodes=1800):
    test_simulator()
    assert {profile.source_id for profile in PROFILES} <= {row["passage_id"] for row in passages}
    torch.manual_seed(EXPLORE_SEED)
    torch.set_num_threads(1)
    rng = random.Random(EXPLORE_SEED)
    online = StrategyDQN()
    target = deepcopy(online).eval()
    optimizer = torch.optim.AdamW(online.parameters(), lr=.001)
    replay = deque(maxlen=14000)
    train_profiles = [profile for profile in PROFILES if profile.split == "train"]
    development = make_cases("validation", 36, 20000)
    holdout = make_cases("test", 100, 40000)
    history, recent, total_steps, updates = [], deque(maxlen=100), 0, 0
    best = None
    for episode in range(1, episodes + 1):
        profile = train_profiles[(episode - 1) % len(train_profiles)]
        case = PreparationCase(profile, 100000 + episode)
        epsilon = max(.07, 1.0 - .93 * episode / (.72 * episodes))
        cumulative = 0.0
        while not case.terminal:
            previous = case.state()
            action = rng.choice(np.flatnonzero(case.valid()).tolist()) if rng.random() < epsilon else strategy_action(online, case)
            value, _ = case.step(action)
            cumulative += value
            total_steps += 1
            replay.append((previous, action, value, case.state(), case.valid(), case.terminal))
            if len(replay) < 192 or total_steps % 3:
                continue
            states, acts, rewards, next_states, next_masks, dones = zip(*rng.sample(list(replay), 64))
            states = torch.from_numpy(np.stack(states))
            next_states = torch.from_numpy(np.stack(next_states))
            mask = torch.from_numpy(np.stack(next_masks))
            done = torch.tensor(dones, dtype=torch.bool)
            estimates = online(states).gather(1, torch.tensor(acts).unsqueeze(1)).squeeze(1)
            with torch.no_grad():
                best_next = online(next_states).masked_fill(~mask, -torch.inf).argmax(1)
                future = target(next_states).gather(1, best_next.unsqueeze(1)).squeeze(1).masked_fill(done, 0)
                expected = torch.tensor(rewards, dtype=torch.float32) + .98 * future
            loss = F.smooth_l1_loss(estimates, expected)
            assert torch.isfinite(loss)
            optimizer.zero_grad()
            loss.backward()
            torch.nn.utils.clip_grad_norm_(online.parameters(), 5.0)
            optimizer.step()
            updates += 1
            if updates % 110 == 0:
                target.load_state_dict(online.state_dict())
        recent.append(cumulative)
        if episode % 100 == 0 or episode == episodes:
            validation = [strategy_episode(p, s, lambda case: strategy_action(online, case)) for p, s in development]
            value = summarize_strategies(validation)["mean_return"]
            history.append({"episode": episode, "train_return_last_100": float(np.mean(recent)),
                            "validation_mean_return": value, "epsilon": epsilon})
            if best is None or value > best[0]:
                best = value, episode, deepcopy(online.state_dict())
            if episode % 300 == 0 or episode == episodes:
                print(f"RL episode {episode}: validation mean return {value:.3f}", flush=True)
    assert best is not None and updates > 0
    online.load_state_dict(best[2])
    checkpoint = output / "strategy_dqn.pt"
    torch.save({"state_dict": best[2], "features": FEATURES, "actions": ACTIONS,
                "hidden_dim": 64, "best_episode": best[1]}, checkpoint)
    restored = StrategyDQN()
    restored.load_state_dict(torch.load(checkpoint, map_location="cpu", weights_only=True)["state_dict"])
    restored.eval()

    results = {}
    for name, policy in {"fixed_checklist": fixed_action, "greedy_heuristic": heuristic_action,
                         "dqn": lambda case: strategy_action(restored, case)}.items():
        results[name] = [strategy_episode(profile, seed, policy) for profile, seed in holdout]
    results["random"] = [
        strategy_episode(profile, seed, random_policy(seed + 800000))
        for profile, seed in holdout
    ]
    report = {"scope": "Bangladesh synthetic constitutional case preparation", "episodes": episodes,
              "device": "cpu", "optimizer_updates": updates, "selected_episode": best[1],
              "validation_return_at_selection": best[0],
              "profiles_by_split": {name: [p.profile_id for p in PROFILES if p.split == name]
                                    for name in ("train", "validation", "test")},
              "test": {method: summarize_strategies(rows) for method, rows in results.items()},
              "dqn_paired_gain": {method: paired_gain(results["dqn"], rows, EXPLORE_SEED)
                                  for method, rows in results.items() if method != "dqn"}}
    write_json(output / "strategy_report.json", report)
    write_jsonl(output / "strategy_training_history.jsonl", history)
    write_jsonl(output / "strategy_test_episodes.jsonl",
                ({"policy": method, **row} for method, rows in results.items() for row in rows))
    profile, seed = holdout[0]
    replays = {label: strategy_episode(profile, seed, lambda case: strategy_action(restored, case), **overrides)
               for label, overrides in (("original", {}), ("witness_available", {"witness_override": True}),
                                        ("witness_unavailable", {"witness_override": False}),
                                        ("less_preparation_time", {"budget_override": 3}))}
    write_json(output / "strategy_what_if_replays.json", replays)
    print("RL test:", report["test"], flush=True)
    return report


def random_policy(seed):
    rng = random.Random(seed)

    def choose(case):
        return rng.choice(np.flatnonzero(case.valid()).tolist())

    return choose
