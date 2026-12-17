import logging
import re

import streamlit as st

from bangladesh_laws import find_laws
from inference import PASSAGES, ROOT, search, simulate


st.set_page_config(page_title="ReCoDE · Legal Intelligence", page_icon="⚖️", layout="wide")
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
            answer["ranked"] = search(query, request.get("adapted") is True)
        elif request["kind"] == "match":
            story = request["story"].strip()
            if not 1 <= len(story) <= 2000:
                raise ValueError("Invalid narrative")
            laws, status = find_laws(story)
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
            answer.update(matches=laws, lookup=status)
        elif request["kind"] == "simulation":
            budget = int(request["budget"])
            if budget not in range(2, 10):
                raise ValueError("Invalid budget")
            answer["run"] = simulate(request["profile"], budget, request["witness"] is True,
                                     request["record"] is True, request.get("moves", []),
                                     source_id=request.get("source"), objection=request.get("objection") is True)
    except Exception:
        logging.exception("ReCoDE inference failed")
        answer["error"] = "The model could not finish this request. Please try again."
    st.session_state.answer = answer


app = st.components.v2.component(
    "recode",
    html='<div id="app"></div>',
    css=(ROOT / "style.css").read_text(encoding="utf8"),
    js=(ROOT / "workspace.js").read_text(encoding="utf8"),
)
app(key="workspace", data={"passages": PASSAGES, "answer": st.session_state.get("answer")},
    on_request_change=handle_request)
