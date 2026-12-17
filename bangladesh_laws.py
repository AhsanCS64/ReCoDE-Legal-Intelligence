"""Find candidate legislation using the Ministry's public text search."""

from concurrent.futures import ThreadPoolExecutor
import re
import unicodedata

from html.parser import HTMLParser
from urllib.parse import urlencode
from urllib.request import urlopen
from http.client import HTTPException
import streamlit as st


BASE = "https://bdlaws.minlaw.gov.bd"
INDEX = BASE + "/laws-of-bangladesh.html"
PATH = re.compile(r"/act-(\d+)(?:/section-(\d+))?\.html")
WORD = re.compile(r"[a-z]{3,}|[\u0980-\u09e5\u09f0-\u09fe]{2,}")
STOP = set("""
about after also and are because been before being can case could does from gave give had has have
heard her him his how into made may more must name now one only other our paid pay people said says
saw she some take than that their them then there these they this three time told took two used
want was went were what when where which who will with without would year your monday tuesday
wednesday thursday friday saturday sunday yesterday today bangladesh dhaka
আমি আমরা আমার আমাদের তিনি তাকে তার তাঁর তাহার তারা তাদের এবং অথবা কিন্তু যে যেন ওই এই এটি এটা
এক একদিন একজন সেখানে এখানে এখন তখন পরে আগে থেকে জন্য উপর কাছে ছিল ছিলাম ছিলেন আছে হয় হতে
হয় হবে হয়েছে হয়েছে করেন করেছে করে করা করেননি কি কী কেন যদি কোন কোনো টাকা বাংলাদেশ ঢাকা
""".split())

# Vocabulary bridges for acts published in a different language from the case.
# Cases outside these topics also run through the Ministry's full text search.
TOPICS = (
    (r"\b(landlord|tenant|rent|evict\w*)\b|ভাড়া|ভাড়া|ভাড়াট|ভাড়াট", ("বাড়ী ভাড়া নিয়ন্ত্রণ",)),
    (r"\b(wages?|overtime|employee|fired|dismiss\w*|employer)\b|মজুরি|বেতন|চাকরিচ্যুত|শ্রমিক",
     ("বাংলাদেশ শ্রম আইন", "মজুরি")),
    (r"\b(divorce|maintenance|alimony|custody of|dower|child support)\b|তালাক|ভরণপোষণ|দেনমোহর|খোরপোষ",
     ("পারিবারিক আদালত আইন", "Muslim Family Laws Ordinance")),
    (r"\b(refund|defective|consumer|overcharg\w*)\b|ভোক্তা|ভেজাল|ত্রুটিপূর্ণ পণ্য",
     ("ভোক্তা অধিকার সংরক্ষণ আইন",)),
    (r"\b(breach of contract|contract|agreement)\b|চুক্তি", ("Contract Act",)),
    (r"\b(cheque|check bounced|dishonou?r\w*)\b|চেক", ("Negotiable Instruments Act", "dishonour of cheque")),
    (r"\b(inherit\w*|succession|testament|intestate)\b|উত্তরাধিকার|ওয়ারিশ|ওয়ারিশ",
     ("Succession Act", "Muslim Personal Law")),
    (r"\b(theft|stolen|steal\w*|robbery|cheating|fraud|assault)\b|চুরি|চোর|ডাকাতি|প্রতারণা|মারধর",
     ("Penal Code",)),
    (r"\b(arrest\w*|detain\w*|detention|police custody|bail)\b|গ্রে[ফপ]তার|আটক|জামিন|হেফাজত",
     ("Code of Criminal Procedure", "arrest without warrant")),
    (r"\b(pollution|environmental|industrial waste)\b|দূষণ|পরিবেশ", ("পরিবেশ সংরক্ষণ আইন",)),
    (r"\b(bankrupt\w*|insolven\w*)\b|দেউলিয়া|দেউলিয়া", ("দেউলিয়া বিষয়ক আইন",)),
    (r"\b(copyright|plagiari\w*)\b|কপিরাইট", ("কপিরাইট আইন",)),
    (r"\b(domestic violence|abusive spouse)\b|পারিবারিক সহিংসতা", ("পারিবারিক সহিংসতা",)),
)

SECTION_GUIDES = (
    (r"\bevict\w*\b|উচ্ছেদ|বাড়ি ছাড়|বাড়ি ছাড়", "/act-748/section-30648.html",
     "বাড়ী ভাড়া নিয়ন্ত্রণ আইন, ১৯৯১ · ধারা ১৮ (Premises Rent Control Act)",
     "Review the rent due date, proof of payment and the stated ground for eviction."),
    (r"\brent\b|বাড়ী ভাড়া|বাড়ি ভাড়া", "/act-748/section-30643.html",
     "বাড়ী ভাড়া নিয়ন্ত্রণ আইন, ১৯৯১ · ধারা ১৩ (Rent receipts)",
     "Compare the receipt with the date, amount and period of rent in dispute."),
    (r"\bwages?\b|মজুর[িী]|বেতন", "/act-952/section-29450.html",
     "বাংলাদেশ শ্রম আইন, ২০০৬ · ধারা ১২৩ (Timing of wage payment)",
     "Identify the pay period and look for payroll records or payment dates."),
    (r"\b(?:cheque|check)\b.{0,65}\b(?:bounc\w*|dishonou?r\w*|insufficient)\b|"
     r"\b(?:bounc\w*|dishonou?r\w*)\b.{0,65}\bcheque\b|চেক.{0,45}(ফেরত|ডিজঅনার|অপর্যাপ্ত)",
     "/act-46/section-1519.html", "The Negotiable Instruments Act, 1881 · Section 138",
     "Review the bank’s reason for returning the cheque and any written demand for payment."),
    (r"\b(consumer|defective goods|defective product|false advertising)\b|ভোক্তা|ভেজাল|ত্রুটিপূর্ণ পণ্য",
     "/act-1014.html", "ভোক্তা অধিকার সংরক্ষণ আইন, ২০০৯ (Consumer Rights Protection Act)",
     "Compare what the seller advertised or promised with what was delivered and document any complaint."),
)


def normalize(value):
    return unicodedata.normalize("NFC", value.casefold()).replace("\u200c", "").replace("\u200d", "")


class MinistryResults(HTMLParser):
    def __init__(self):
        super().__init__()
        self.seen_results = False
        self.rows = []
        self.field = None
        self.path = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get("id") == "searchtext":
            self.seen_results = True
        if not self.seen_results:
            return
        if tag == "a":
            path = (attrs.get("href") or "").split("?", 1)[0]
            if PATH.fullmatch(path):
                self.path = path
                self.title = []
                self.field = self.title
        elif tag == "p" and self.path:
            self.snippet = []
            self.field = self.snippet

    def handle_data(self, data):
        if self.field is not None:
            self.field.append(data)

    def handle_endtag(self, tag):
        if tag == "a":
            self.field = None
        elif tag == "p" and self.path and self.field is not None:
            self.rows.append((self.path, "".join(self.title).strip(), "".join(self.snippet).strip()))
            self.field = self.path = None


@st.cache_data(ttl=3600, max_entries=512, show_spinner=False)
def search_term(term):
    url = BASE + "/search.html?" + urlencode({"q": term})
    page = MinistryResults()
    with urlopen(url, timeout=7) as response:
        payload = response.read(2_000_000)
        encoding = "utf-16" if payload.startswith((b"\xfe\xff", b"\xff\xfe")) else "utf-8"
        page.feed(payload.decode(encoding, errors="replace"))
    if not page.seen_results:
        raise ValueError("Unexpected Ministry search page")
    matches = []
    for path, title, text in page.rows[:80]:
        match = PATH.fullmatch(path)
        if not match or re.search(r"\brepeal\b|\bamendment\b|রহিত|সংশোধন", title, re.I):
            continue
        heading = None
        if match[2]:
            # Section results lead with their marginal heading before the numbered body.
            heading = re.split(r"(?<=\s)(?=[০-৯0-9]+[ক-হA-Z]?[.৷।])", text, maxsplit=1)[0].strip()
            if len(heading) > 130:
                heading = None
        matches.append({
            "id": "law-" + "-".join(part for part in match.groups() if part),
            "citation": title + (" · " + heading if heading else ""),
            "title": title,
            "text": text[:420],
            "source_url": BASE + path,
            "section": bool(match[2]),
        })
    return matches


def find_laws(story):
    narrative = normalize(story)
    words = list(dict.fromkeys(word for word in WORD.findall(narrative) if word not in STOP))
    hints = list(dict.fromkeys(
        term for pattern, terms in TOPICS if re.search(pattern, narrative) for term in terms
    ))
    # Limit public requests to individual search terms. The full account stays in the app.
    terms = list(dict.fromkeys(hints[:3] + sorted(words, key=len, reverse=True)[:3]))
    if not terms:
        return [], "no-match"

    def lookup(term):
        try:
            return search_term(term)
        except (OSError, HTTPException, ValueError):
            return None

    merged = {}
    official_replies = 0
    with ThreadPoolExecutor(max_workers=4) as pool:
        for term, rows in zip(terms, pool.map(lookup, terms)):
            if rows is None:
                continue
            official_replies += 1
            for row in rows:
                entry = merged.setdefault(row["id"], (row, set()))
                entry[1].add(term)

    def relevance(item):
        row, found = item
        title = normalize(row["title"])
        body = normalize(row["text"])
        title_hints = sum(normalize(hint) in title for hint in hints)
        title_terms = set(WORD.findall(title)).intersection(words)
        body_terms = set(WORD.findall(body)).intersection(words)
        score = 8 * title_hints + 3 * len(title_terms) + len(body_terms) + len(found)
        if row["section"] and (title_hints or len(body_terms) >= 2):
            score += 0.5
        return score

    ranked = []
    per_act = {}
    for pattern, path, citation, guide in SECTION_GUIDES:
        if not re.search(pattern, narrative):
            continue
        act, section = PATH.fullmatch(path).groups()
        key = f"law-{act}-{section}" if section else f"law-{act}"
        hit = merged.pop(key, None)
        ranked.append({
            "id": key, "citation": citation, "text": hit[0]["text"] if hit else "",
            "source_url": BASE + path, "guide": guide,
        })
        per_act[act] = per_act.get(act, 0) + 1
    for item in sorted(merged.values(), key=relevance, reverse=True):
        row, _ = item
        act = row["id"].split("-")[1]
        if len(ranked) >= 6:
            break
        if relevance(item) < 4 or per_act.get(act, 0) >= 2:
            continue
        ranked.append(row)
        per_act[act] = per_act.get(act, 0) + 1
    return ranked, ("ok" if ranked else "no-match") if official_replies else "unavailable"
