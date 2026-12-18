# Service Pulse

An operations overview for the supplied 30-day service usage dataset. The page opens on the latest seven days, with traffic, error rate, spend, a daily error trend and a watch list. Select a watched service to investigate it. The service table is sorted by error rate and supports search.

[Open the live dashboard](https://moon15light.github.io/service-pulse-operations-dashboard/)

## Run

Requires Python 3.10 or newer. No packages or build step are needed.

~~~sh
python app.py
~~~

Open [http://127.0.0.1:8000](http://127.0.0.1:8000). Use `python app.py --port 8080` for another port. The server binds to the local machine.

## Verify

~~~sh
python -m unittest discover -s tests -v
~~~

Tests cover normalization, duplicate and conflict handling, missing values, date filtering and HTTP responses.

## How to read the numbers

- Requests and spend are sums over the selected inclusive date range. Error rate is total errors divided by total requests, so high-traffic days carry more weight.
- Changes compare the selection with the immediately preceding interval of equal length. The page shows no comparison if the preceding interval starts before the dataset or has no observations. Missing days are not imputed, so comparisons can be affected by incomplete coverage.
- The watch list highlights increases of at least 0.05 percentage points. This is a triage heuristic, not an alert threshold or an SLO.
- Daily p95 median is the median of available daily p95 values. It is not the p95 of all requests. Missing latency values are excluded.
- Spend excludes invalid cost values. An asterisk in the table marks a partial total. Spend comparisons are suppressed when either interval contains an invalid cost.

## Data handling

The original download is included as `service-usage.json` from [the supplied dataset](https://hiring.id8devhub.com/datasets/service-usage.json). `app.py` prepares it in memory at startup.

- Names are trimmed and lowercased. Rows are keyed by date, service and region.
- An identical duplicate is removed. A conflicting record for an existing key is excluded, keeping the first record. The mixed-case record on October 19 conflicts with an existing payment record. Its values resemble gateway traffic, but the source does not establish the intended service, so it is not relabeled.
- The negative search cost on October 9 is treated as unknown. Its requests and errors remain in the totals.
- Two missing p95 values remain unknown. Missing service-days are shown in the data checks footer and are never filled with zero.
- Invalid request or error counts and invalid dates are rejected. Quality counts describe the entire input, including rows excluded during preparation.

## API and structure

`GET /api/usage` returns normalized `rows` and dataset-wide `quality` counts. Optional query parameters are `service`, `start` and `end`, with dates in YYYY-MM-DD format. Invalid or reversed dates return HTTP 400.

~~~sh
curl "http://127.0.0.1:8000/api/usage?service=search&start=2026-10-24&end=2026-10-30"
~~~

- `app.py` serves the API and static page using the Python standard library.
- `static/` contains the HTML, styles and browser-side aggregation.
- `tests/` contains the unit and HTTP tests.

The hosted demo in `docs/` uses a static snapshot of the prepared API response. After changing the app or data, run `python export_demo.py` to regenerate it.

## What I would change next

Add a coverage-aware ingestion report that identifies conflicting source records and requires a source-owner correction. That would let the dashboard distinguish a genuine service change from a gap in reporting before comparing periods.
