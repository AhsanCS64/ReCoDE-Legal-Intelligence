"""Rules and scoring shared by the training and live simulator."""
from dataclasses import dataclass

import numpy as np


ACTIONS = ("check_timeline", "interview_witness", "obtain_record", "verify_provision",
           "address_objection", "corroborate_evidence", "submit_argument")
COSTS = (1, 2, 2, 1, 2, 1, 0)
TIMELINE, WITNESS, RECORD, SOURCE, OBJECTION, CORROBORATE, SUBMIT = range(len(ACTIONS))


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
