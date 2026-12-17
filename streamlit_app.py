import logging
import re

import streamlit as st

from bangladesh_laws import find_laws
from case_generation import FIELDS, build_case, enrich_source, judge_case
from constitutional_search import CATALOG, CONSTITUTION, api_key, explain, match_terms, ranked_search, references
from inference import PASSAGES, ROOT, search, simulate


APP_NAME = "সংবিধান বিশেষজ্ঞ"
st.set_page_config(page_title=APP_NAME, page_icon=str(ROOT / "static/constitution-mark.png"), layout="wide")
st.html("""<style>
[data-testid="stMainBlockContainer"]{max-width:none!important;padding:0!important}
[data-testid="stHeader"]{background:transparent;height:0;pointer-events:none}
[data-testid="stHeader"] :is(button,a,[role="button"]){pointer-events:auto}
[data-testid="stToolbar"]{pointer-events:none}
[data-testid="stMainBlockContainer"] [data-stale="true"]{opacity:1}
[data-testid="stElementContainer"]:has([data-testid="stHtml"]){display:none}
[data-testid="stMainBlockContainer"] > div {gap:0}
</style>""")


def handle_request():
    request = st.session_state["workspace"].request
    if not isinstance(request, dict):
        return
    answer = {"id": request.get("id"), "kind": request.get("kind")}
    try:
        if request["kind"] == "search":
            query = request["query"].strip()
            if not 0 < len(query) <= 500:
                raise ValueError("Invalid query")
            ranked, fallback, boosts = ranked_search(query, request.get("adapted") is True, request.get("country", "BD"))
            answer.update(ranked=ranked, fallback=fallback)
            answer["explanation"] = explain(query, ranked, boosts, request.get("country") or "BD")
        elif request["kind"] == "match":
            story = request["story"].strip()
            if not 1 <= len(story) <= 2000:
                raise ValueError("Invalid narrative")
            laws, status = find_laws(story)
            exact = references(story)
            boosts = match_terms(story)
            relevant = [k for k in sorted(boosts, key=boosts.get, reverse=True)
                        if boosts[k] >= 0.1 and k not in ("bdc-33", "bdc-39")]
            additions = [{**CONSTITUTION[key], "id": key} for key in dict.fromkeys(exact + relevant[:3])
                         if key in CONSTITUTION]
            laws = additions + laws
            expression = re.search(r"freedom of speech|freedom of expression|censor|বাক্?স্বাধীনতা|মত\s*প্রকাশ", story, re.I)
            detention = re.search(r"\barrest\w*\b|\bdetention\b|\bdetained\b|গ্রে[ফপ]তার|আটক|হেফাজত", story, re.I)
            topics = set()
            if expression:
                topics.add("freedom_of_expression")
            if detention:
                topics.add(PASSAGES["bd-33-1-2"]["topic"])
            if topics:
                try:
                    ranked = search(story)
                except Exception:
                    logging.exception("Constitutional matching failed")
                    ranked = PASSAGES
                constitution = [
                    {**PASSAGES[key], "id": key} for key in ranked
                    if PASSAGES[key]["country_code"] == "BD" and PASSAGES[key]["topic"] in topics
                ]
                laws = constitution + laws
            if laws:
                laws[0] = enrich_source(laws[0])
            scenario = build_case(story, laws)
            known = st.session_state.get("case_sources", {})
            updated = {**known, **{law["id"]: law for law in laws}}
            st.session_state.case_sources = dict(list(updated.items())[-80:])
            answer.update(matches=laws, lookup=status, scenario=scenario)
        elif request["kind"] == "simulation":
            budget = int(request["budget"])
            if budget not in range(2, 10):
                raise ValueError("Invalid budget")
            answer["run"] = simulate(request["profile"], budget, request["witness"] is True,
                                     request["record"] is True, request.get("moves", []),
                                     source_id=request.get("source"), objection=request.get("objection") is True)
            run = answer["run"]["manual"]
            supplied = request.get("case")
            if run["submitted"] and isinstance(supplied, dict) and request["profile"] == "custom":
                fields = {"story": 2000, **dict.fromkeys(FIELDS, 700)}
                case = {key: supplied[key][:limit] for key, limit in fields.items()
                        if isinstance(supplied.get(key), str)}
                known = st.session_state.get("case_sources", {})
                law = known.get(request.get("source")) if isinstance(known, dict) else None
                answer["outcome"] = judge_case(case, [enrich_source(law)] if law else [], run)
    except Exception:
        logging.exception("ReCoDE inference failed")
        answer["error"] = {
            "match": "Source lookup failed. Your case is still here. Try building the case again.",
            "search": "Search is temporarily unavailable. Try again or browse the provisions.",
            "simulation": "The simulation could not finish this step. Try again or edit the case."
        }.get(request.get("kind"), "Please try again.")
    st.session_state.answer = answer


app = st.components.v2.component(
    "recode",
    html='<div id="app"></div>',
    css=(ROOT / "style.css").read_text(encoding="utf8"),
    js=(ROOT / "workspace.js").read_text(encoding="utf8"),
)
app(key="workspace", data={"appName": APP_NAME, "passages": PASSAGES, "catalog": CATALOG, "hasAI": bool(api_key()),
                           "answer": st.session_state.get("answer")},
    on_request_change=handle_request)
