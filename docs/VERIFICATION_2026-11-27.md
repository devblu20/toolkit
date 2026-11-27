# Fresh verification — 27 November 2026

D-04 review: typecheck exited 0; production build exited 0 and generated 27 pages. The local server reported LibreOffice unavailable. Word conversion has no directory/search entry (its manifest is unlisted), no PDF navigation link when unavailable, no saved-tool/history link, and no entry in Send to another tool (which contains only Chat and Spreadsheet).

Actual output from fresh checks:

```text
$ apps/api/.venv/Scripts/python.exe -m pytest apps/api/tests -q
68 passed in 29.48s

$env:TOOLKIT_TEST_WEB_ORIGIN='http://localhost:3000'
$ node --test scripts/upload-boundary.test.mjs scripts/word-readiness-web.test.mjs
✔ web origin accepts exactly 10 MiB and returns JSON 413 above the limit (2305.9914ms)
✔ local web hides unavailable Word to PDF links and shows a clear direct-page state (1741.7428ms)
ℹ tests 2
ℹ suites 0
ℹ pass 2
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 2772.7633
```

These HTTP checks do not establish the browser file-picker interaction. That UI check remains unverified after the prior browser-control interruption. Hosted S3 behavior is covered with mocks, not a real bucket.
