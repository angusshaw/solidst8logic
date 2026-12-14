"""Rebuild theater/trailers/tdt.json from The Digital Theater's Master Trailer List.

Runs weekly from .github/workflows/update-tdt.yml. Standard library only.
Writes the file only when the list of films changes, so quiet weeks make no commit.
"""
import json
import re
import sys
import urllib.parse
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

SOURCE = "https://thedigitaltheater.com/master-trailer-list/"
OUT = Path(__file__).resolve().parents[2] / "theater" / "trailers" / "tdt.json"
UA = "SOLID-ST8-LOGIC-trailer-picker/1.0 (weekly list check; solidst8logic.com)"


class TableParser(HTMLParser):
    """Collects the first cell's text and link from each body row of the tablepress table."""

    def __init__(self):
        super().__init__()
        self.in_table = False
        self.depth = 0
        self.rows = []
        self.row = None
        self.cell_index = -1
        self.in_cell = False
        self.cell_tag = ""

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "table" and "tablepress" in (a.get("class") or ""):
            self.in_table = True
            self.depth = 1
            return
        if not self.in_table:
            return
        if tag == "table":
            self.depth += 1
        elif tag == "tr":
            self.row = {"title": "", "href": None, "is_head": False}
            self.cell_index = -1
        elif tag in ("td", "th") and self.row is not None:
            self.cell_index += 1
            self.in_cell = True
            self.cell_tag = tag
            if self.cell_index == 0 and tag == "th":
                self.row["is_head"] = True
        elif tag == "a" and self.in_cell and self.cell_index == 0 and self.row and not self.row["href"]:
            self.row["href"] = a.get("href")

    def handle_endtag(self, tag):
        if not self.in_table:
            return
        if tag == "table":
            self.depth -= 1
            if self.depth == 0:
                self.in_table = False
        elif tag in ("td", "th"):
            self.in_cell = False
        elif tag == "tr" and self.row is not None:
            if not self.row["is_head"] and self.row["title"].strip():
                self.rows.append(self.row)
            self.row = None

    def handle_data(self, data):
        if self.in_table and self.in_cell and self.cell_index == 0 and self.row is not None:
            self.row["title"] += data


def clean(row):
    raw = re.sub(r"\s+", " ", row["title"]).strip()
    # Title is everything before the first "(YYYY". Some rows add trailer notes after it,
    # e.g. "Top Gun: Maverick (2022) Trailer 1 4K"; some miss the closing bracket.
    m = re.search(r"\s*\(((?:19|20)\d\d)\)?", raw)
    year = int(m.group(1)) if m else None
    title = raw[:m.start()].strip() if m else raw
    href = row["href"]
    if year is None and href:
        s = re.search(r"-(\d{4})(?:-[a-z-]+)?/?$", urllib.parse.urlparse(href).path)
        if s and 1990 <= int(s.group(1)) <= 2100:
            year = int(s.group(1))
    if href:
        href = urllib.parse.urljoin(SOURCE, href)
    else:
        href = "https://thedigitaltheater.com/?s=" + urllib.parse.quote_plus(title)
    return {"t": title, "y": year, "u": href}


def main():
    req = urllib.request.Request(SOURCE, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        html = r.read().decode("utf-8", "replace")
    p = TableParser()
    p.feed(html)
    films = [clean(r) for r in p.rows]
    films = [f for f in films if f["t"]]
    if len(films) < 50:
        sys.exit(f"Only found {len(films)} films; the page layout may have changed. Leaving tdt.json as is.")
    old = None
    if OUT.exists():
        try:
            old = json.loads(OUT.read_text())
        except ValueError:
            old = None
    if old and old.get("films") == films:
        print(f"No change ({len(films)} films).")
        return
    from datetime import date
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"source": SOURCE, "updated": date.today().isoformat(), "films": films}, ensure_ascii=False, indent=1) + "\n")
    print(f"Wrote {len(films)} films to {OUT}.")


if __name__ == "__main__":
    main()
