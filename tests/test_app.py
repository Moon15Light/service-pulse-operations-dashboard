import http.client
import json
import sys
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import filter_rows, make_handler, prepare_rows


def row(**updates):
    base = dict(date="2026-10-01", service="search", region="eu-west-1",
                requests=100, errors=2, p95_ms=50, cost_usd=3.5)
    return dict(base, **updates)


class PreparationTests(unittest.TestCase):
    def test_normalizes_and_distinguishes_duplicates_from_conflicts(self):
        rows, quality = prepare_rows([
            row(service=" Search "), row(), row(errors=4),
            row(date="2026-10-02", p95_ms=None, cost_usd=-1),
            row(date="2026-10-03", errors=101),
        ])
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0]["service"], "search")
        self.assertIsNone(rows[1]["cost_usd"])
        self.assertIsNone(rows[1]["p95_ms"])
        self.assertEqual(quality["normalized_rows"], 1)
        self.assertEqual(quality["duplicate_rows"], 1)
        self.assertEqual(quality["conflicting_rows"], 1)
        self.assertEqual(quality["invalid_cost"], 1)
        self.assertEqual(quality["missing_latency"], 1)
        self.assertEqual(quality["invalid_rows"], 1)

    def test_missing_days_and_inclusive_filters(self):
        rows, quality = prepare_rows([row(), row(date="2026-10-03", service="ledger")])
        self.assertEqual(quality["missing_service_days"], 4)
        self.assertEqual(len(filter_rows(rows, parse_qs("service=SEARCH&start=2026-10-01&end=2026-10-01"))), 1)
        for query in ("start=bad", "start=2026-10-03&end=2026-10-01"):
            with self.assertRaises(ValueError):
                filter_rows(rows, parse_qs(query))

    def test_http_api(self):
        rows, quality = prepare_rows([row()])
        server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(rows, quality))
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            connection = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=5)
            connection.request("GET", "/api/usage?service=search")
            response = connection.getresponse()
            self.assertEqual(response.status, 200)
            self.assertEqual(json.loads(response.read())["rows"], rows)
            connection.request("GET", "/api/usage?start=not-a-date")
            response = connection.getresponse()
            self.assertEqual(response.status, 400)
            response.read()
            connection.request("GET", "/")
            response = connection.getresponse()
            self.assertEqual(response.status, 200)
            self.assertIn(b"Operations overview", response.read())
            connection.close()
        finally:
            server.shutdown()
            server.server_close()
            thread.join()


if __name__ == "__main__":
    unittest.main()
