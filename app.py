"""Local service usage dashboard. Run with python app.py."""
import argparse
import json
from collections import Counter
from datetime import date, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parent


def prepare_rows(raw):
    """Normalize names, discard invalid rows and keep the first daily key."""
    rows, seen, quality = [], {}, Counter()
    for item in raw:
        try:
            day = date.fromisoformat(item["date"]).isoformat()
            service = item["service"].strip().lower()
            region = item["region"].strip().lower()
            requests, errors = item["requests"], item["errors"]
            cost, latency = item["cost_usd"], item.get("p95_ms")
            if (not service or not region or type(requests) is not int
                    or type(errors) is not int or not 0 <= errors <= requests
                    or (latency is not None and
                        (type(latency) not in (int, float) or not 0 <= latency < float("inf")))):
                raise ValueError("invalid values")
        except (KeyError, TypeError, ValueError, AttributeError):
            quality["invalid_rows"] += 1
            continue
        key = (day, service, region)
        if type(cost) not in (int, float) or not 0 <= cost < float("inf"):
            cost = None
            quality["invalid_cost"] += 1
        if service != item["service"] or region != item["region"]:
            quality["normalized_rows"] += 1
        record = dict(date=day, service=service, region=region, requests=requests,
                      errors=errors, cost_usd=cost, p95_ms=latency)
        if key in seen:
            quality["duplicate_rows" if seen[key] == record else "conflicting_rows"] += 1
            continue
        seen[key] = record
        if latency is None:
            quality["missing_latency"] += 1
        rows.append(record)
    rows.sort(key=lambda r: (r["date"], r["service"], r["region"]))
    if rows:
        days = {r["date"] for r in rows}
        services = {r["service"] for r in rows}
        present = {(r["date"], r["service"]) for r in rows}
        start, end = date.fromisoformat(min(days)), date.fromisoformat(max(days))
        quality["missing_service_days"] = sum(
            ((start + timedelta(days=i)).isoformat(), s) not in present
            for i in range((end - start).days + 1) for s in services)
    return rows, dict(quality)


def filter_rows(rows, query):
    service = query.get("service", [""])[0].strip().lower()
    start, end = (query.get(k, [""])[0] for k in ("start", "end"))
    for value in (start, end):
        if value and date.fromisoformat(value).isoformat() != value:
            raise ValueError("Dates must use YYYY-MM-DD")
    if start and end and start > end:
        raise ValueError("Start must be on or before end")
    return [r for r in rows if (not service or r["service"] == service)
            and (not start or r["date"] >= start) and (not end or r["date"] <= end)]


def make_handler(rows, quality):
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            url = urlparse(self.path)
            if url.path == "/api/usage":
                try:
                    selected = filter_rows(rows, parse_qs(url.query))
                    body = json.dumps({"rows": selected, "quality": quality}).encode()
                    self.send_response(200)
                except ValueError:
                    body = json.dumps({"error": "Use valid YYYY-MM-DD dates in ascending order."}).encode()
                    self.send_response(400)
                self.send_header("Content-Type", "application/json; charset=utf-8")
            elif url.path in ("/", "/app.js", "/style.css"):
                filename, content_type = {
                    "/": ("index.html", "text/html"),
                    "/app.js": ("app.js", "text/javascript"),
                    "/style.css": ("style.css", "text/css"),
                }[url.path]
                body = (ROOT / "static" / filename).read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", content_type + "; charset=utf-8")
            else:
                self.send_error(404)
                return
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
    return Handler


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    rows, quality = prepare_rows(json.loads((ROOT / "service-usage.json").read_text(encoding="utf-8")))
    server = ThreadingHTTPServer(("127.0.0.1", args.port), make_handler(rows, quality))
    print(f"Service Pulse running at http://127.0.0.1:{args.port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()


if __name__ == "__main__":
    main()
