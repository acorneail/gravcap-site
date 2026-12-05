#!/usr/bin/env python3
"""Tag every editable text block, image and section in site/index.html with stable keys, and write
site/cms-manifest.json (the defaults the back office Website editor shows).

  data-k="<scope>.<n>"  text block or image (kept forever once assigned; new elements get the next free number)
  data-sec="<id>"       a section that can be switched off

Idempotent: run again after editing index.html; existing keys never change.
Usage: python3 tools/cms_annotate.py
"""
import html, json, re, sys
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "site" / "index.html"
OUT = ROOT / "site" / "cms-manifest.json"

VOID = {"img", "br", "input", "meta", "link", "source", "hr", "wbr", "area", "base", "col", "embed", "track", "param"}
TEXT_TAGS = {"h1", "h2", "h3", "h4", "h5", "h6", "p", "li", "dt", "dd", "figcaption", "address", "span", "b", "strong",
             "small", "a", "button", "div", "label", "time", "blockquote", "em"}
SKIP = {"script", "style", "svg", "video", "head", "noscript", "template", "select", "textarea"}

class Node:
    def __init__(self, tag, attrs, start, start_end, parent):
        self.tag, self.attrs, self.start, self.start_end, self.parent = tag, dict(attrs), start, start_end, parent
        self.children, self.text, self.end = [], "", None
    def cls(self): return (self.attrs.get("class") or "").split()

class P(HTMLParser):
    def __init__(self, src):
        super().__init__(convert_charrefs=False)
        self.src = src
        self.lines = [0]
        for m in re.finditer("\n", src): self.lines.append(m.end())
        self.root = Node("#root", [], 0, 0, None); self.cur = self.root
    def off(self):
        l, c = self.getpos(); return self.lines[l - 1] + c
    def handle_starttag(self, tag, attrs):
        s = self.off(); n = Node(tag, attrs, s, s + len(self.get_starttag_text()), self.cur)
        self.cur.children.append(n)
        if tag in VOID: n.end = n.start_end
        else: self.cur = n
    def handle_startendtag(self, tag, attrs):
        s = self.off(); n = Node(tag, attrs, s, s + len(self.get_starttag_text()), self.cur); n.end = n.start_end
        self.cur.children.append(n)
    def handle_endtag(self, tag):
        if tag in VOID: return
        n = self.cur
        while n is not self.root and n.tag != tag: n = n.parent
        if n is self.root: return
        n.end = self.off()
        self.cur = n.parent
    def handle_data(self, d): self.cur.text += d
    def handle_entityref(self, name): self.cur.text += "&" + name + ";"
    def handle_charref(self, name): self.cur.text += "&#" + name + ";"

def inline_ok(n):
    if n.tag in ("b", "strong", "em", "br"): pass
    elif n.tag == "span" and n.cls() == ["glow"]: pass
    else: return False
    return all(inline_ok(c) for c in n.children)

def has_text(n):
    return bool(n.text.strip()) or any(has_text(c) for c in n.children)

def to_markup(inner):
    s = re.sub(r"\s+", " ", inner)
    s = re.sub(r'<span class="glow">(.*?)</span>', r"{\1}", s)
    s = re.sub(r"</?(b|strong)>", "**", s)
    s = re.sub(r"</?em>", "__", s)
    s = re.sub(r"\s*<br\s*/?>\s*", "\n", s)
    if "<" in s: raise SystemExit("unexpected markup left: " + s)
    return html.unescape(s).strip()

LABELS = {"h1": "Big heading", "h2": "Heading", "h3": "Subheading", "h4": "Small heading", "li": "List item", "dt": "Label",
          "dd": "Detail", "figcaption": "Caption", "a": "Button / link", "button": "Button", "time": "Date", "address": "Address"}
def label(n):
    c = n.cls()
    if n.tag == "p":
        for k, v in (("kicker", "Small label"), ("fine", "Fine print"), ("lead", "Intro"), ("when", "When"), ("since", "Since"), ("narrow", "Intro")):
            if k in c: return v
        return "Paragraph"
    if "tag" in c: return "Photo tag"
    if "chip" in c: return "Chip"
    return LABELS.get(n.tag, "Text")

def main():
    src = SRC.read_text(encoding="utf-8")
    p = P(src); p.feed(src); p.close()
    used = set(re.findall(r'data-k="([^"]+)"', src))
    counters = {}
    for k in used:
        s, _, num = k.rpartition(".")
        if num.isdigit(): counters[s] = max(counters.get(s, 0), int(num))
    inserts = []  # (offset, text)
    items, sections = [], []

    def scope_of(n):
        a = n
        while a is not None and a.tag != "#root":
            if a.tag in ("section", "header", "footer", "dialog") and a.attrs.get("id"): return a.attrs["id"]
            if a.tag == "section" and a.attrs.get("data-sec"): return a.attrs["data-sec"]
            if "marquee" in a.cls(): return "marquee"
            a = a.parent
        return "page"

    def key_for(n, forced=None):
        if n.attrs.get("data-k"): return n.attrs["data-k"]
        if forced: k = forced
        else:
            s = scope_of(n); counters[s] = counters.get(s, 0) + 1; k = f"{s}.{counters[s]}"
        ins = n.start + 1 + len(n.tag)
        inserts.append((ins, f' data-k="{k}"')); n.attrs["data-k"] = k
        return k

    def sec_of(n):
        a = n
        while a is not None and a.tag != "#root":
            if a.attrs.get("data-sec"): return a.attrs["data-sec"]
            a = a.parent
        return "page"

    def walk(n, marquee_keys=None):
        if n.tag in SKIP: return
        if n.tag == "section" or "marquee" in n.cls():
            sid = n.attrs.get("data-sec") or n.attrs.get("id") or ("marquee" if "marquee" in n.cls() else "highlights")
            if not n.attrs.get("data-sec"):
                inserts.append((n.start + 1 + len(n.tag), f' data-sec="{sid}"')); n.attrs["data-sec"] = sid
            h = next((d for d in iter_nodes(n) if d.tag in ("h1", "h2")), None)
            nice = {"top": "Top slider", "marquee": "Scrolling banner", "highlights": "Highlights strip (food, popcorn, games)"}.get(sid)
            sections.append({"id": sid, "label": nice or (sid.capitalize() + (" · " + re.sub(r"[{}*_]|\n", " ", to_markup(raw(h))).replace("  ", " ").strip()[:50] if h else ""))})
        if n.tag == "img":
            k = key_for(n)
            items.append({"k": k, "sec": sec_of(n), "type": "img", "label": "Photo", "src": n.attrs.get("src", ""),
                          "alt": n.attrs.get("alt", ""), "w": n.attrs.get("width"), "h": n.attrs.get("height")})
            return
        if n.tag in TEXT_TAGS and has_text(n) and all(inline_ok(c) for c in n.children):
            if marquee_keys is not None:
                forced = marquee_keys["list"][marquee_keys["i"] % marquee_keys["half"]] if marquee_keys["i"] >= marquee_keys["half"] else None
                marquee_keys["i"] += 1
                k = key_for(n, forced)
                if forced is None: marquee_keys["list"].append(k)
                else: return
            else:
                k = key_for(n)
            it = {"k": k, "sec": sec_of(n), "type": "text", "label": label(n), "tag": n.tag, "default": to_markup(raw(n))}
            if "data-count" in n.attrs: it["count"] = True
            items.append(it)
            return
        if "track" in n.cls() and n.parent is not None and "marquee" in n.parent.cls():
            spans = [c for c in n.children if c.tag == "span"]
            mk = {"list": [], "i": 0, "half": len(spans) // 2}
            for c in n.children: walk(c, mk)
            return
        for c in n.children: walk(c, marquee_keys)

    def raw(n): return src[n.start_end:n.end]
    def iter_nodes(n):
        for c in n.children:
            yield c; yield from iter_nodes(c)

    body = next(d for d in iter_nodes(p.root) if d.tag == "body")
    walk(body)
    for off, txt in sorted(inserts, reverse=True):
        src = src[:off] + txt + src[off:]
    SRC.write_text(src, encoding="utf-8")
    title = re.search(r"<title>(.*?)</title>", src).group(1)
    desc = re.search(r'<meta name="description" content="([^"]*)"', src).group(1)
    head = [{"k": "head.title", "sec": "head", "type": "text", "label": "Browser tab title", "tag": "title", "default": html.unescape(title)},
            {"k": "head.desc", "sec": "head", "type": "text", "label": "Search description", "tag": "meta", "default": html.unescape(desc)}]
    seen, uniq = set(), []
    for it in head + items:
        if it["k"] in seen: continue
        seen.add(it["k"]); uniq.append(it)
    man = {"version": 1, "sections": [{"id": "head", "label": "Search & browser tab"}] + [{"id": "page", "label": "Header, footer & other"}] + sections, "items": uniq}
    OUT.write_text(json.dumps(man, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(inserts)} attributes added; {len(uniq)} items; {len(sections)} sections")

if __name__ == "__main__": main()
