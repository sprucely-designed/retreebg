# Verification record

2026-12-27, local review candidate only. No production, Cloudflare account, DNS, registrar, Strikingly account, or real email changes.

- `npm test`: 11 passing Worker tests. Both form schemas, fixed recipient/Reply-To, Turnstile hostname/action, missing configuration, invalid inputs and injection attempts, body limit, method/origin, rate limit, provider failure, and static passthrough. External calls mocked; no live tokens or recipients.
- `npm run check:deploy`: Wrangler 4.177.0 dry run succeeded with local configuration directory. Recognized static assets, API Worker, env variables and rate-limit binding. No deployment.
- Browser smoke test (isolated Chromium; local HTML and mocked route responses): home, organization, tree request, contact, privacy at 1440×1000 and 375×812. Checked one H1, image load, no horizontal overflow, disabled forms and fallback. Reviewed screenshots. Simulated enabled contact submission failure preserved input; success cleared it and displayed confirmation. No actual Turnstile or Postmark HTTP calls.
- HTML parse: headings, unique IDs, form labels and internal resource/fragment targets verified.
- Wrangler local server could not start in this restricted cloud environment: `uv_interface_addresses returned Unknown system error 1 (Unknown system error 1)`. This is an environment failure, not a deployment result. Full workerd routing and security headers, real Turnstile widget with CSP and phone layout, rate limiting in Cloudflare, actual email acceptance and delivery, provider donation recipient and campaign, and screen-reader QA remain preview acceptance checks.
- Source/logo and authentic Re-Tree planting photo are local. Proposed copy, board roster, conflicting address, and retention policy require board review.

Re-run browser smoke with Python Playwright and an installed Chromium:
```sh
python -m pip install playwright
python -m playwright install chromium
python test/browser-smoke.py
```
Optional CHROMIUM_EXECUTABLE and PREVIEW_OUTPUT variables choose an existing executable and screenshot folder. The script uses synthetic data and mocks network calls.
