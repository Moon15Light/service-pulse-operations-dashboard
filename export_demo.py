"""Regenerate the static GitHub Pages demo from the app and prepared data."""
import json
import shutil

from app import ROOT, prepare_rows

destination = ROOT / "docs"
destination.mkdir(exist_ok=True)
html = (ROOT / "static/index.html").read_text(encoding="utf-8")
html = html.replace('href="/style.css"', 'href="./style.css"')
html = html.replace('src="/app.js"', 'src="./app.js"')
(destination / "index.html").write_text(html, encoding="utf-8")
javascript = (ROOT / "static/app.js").read_text(encoding="utf-8")
javascript = javascript.replace('fetch("/api/usage")', 'fetch("./usage.json")')
(destination / "app.js").write_text(javascript, encoding="utf-8")
shutil.copyfile(ROOT / "static/style.css", destination / "style.css")
raw = json.loads((ROOT / "service-usage.json").read_text(encoding="utf-8"))
rows, quality = prepare_rows(raw)
(destination / "usage.json").write_text(
    json.dumps({"rows": rows, "quality": quality}, separators=(",", ":")),
    encoding="utf-8")
print("Static demo generated in docs/")
