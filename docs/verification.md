# Re-Tree BG verification record

December 30, 2026 · [Preview](https://retreebg-preview.re-tree-bg.workers.dev/) · [Cutover and rollback](migration-review.md#controlled-cutover)

**Verified for visual review with native forms disabled.** The preview runs on Cloudflare. Local tests used synthetic data and simulated providers. No live Turnstile response, Postmark delivery, or inbox receipt forms part of this evidence.

## Changes since the initial review

| Area | Evidence before the fix | Result |
| --- | --- | --- |
| [Worker #2](https://github.com/sprucely-designed/retreebg/issues/2) | The 11 existing tests passed at `1e12339`. Additional tests found ambiguous configuration, rate-limit decisions, redirects, and provider responses. | The Worker checks HTTPS, host, origin, request format, input size, allowed fields, configuration, rate limits, challenges, and receipts. The expanded suite passes 25 tests. |
| [Form behavior #3](https://github.com/sprucely-designed/retreebg/issues/3) | Editable fields appeared while delivery was unavailable. Ambiguous responses could clear entries. Text enlargement caused horizontal overflow. | Static fallbacks appear first. Challenge failures pause submission. The client keeps entries until explicit acceptance. A second click during a request sends nothing. |
| [Content and URLs #4](https://github.com/sprucely-designed/retreebg/issues/4) | The original draft lost rental context and the residence question. Both home aliases and the policy slash variant returned 404 in earlier builds. | Restored the application details, section IDs, consultation and outreach text, and legacy redirects. Replaced unverified payment actions with an inquiry. |
| [Deployment #5](https://github.com/sprucely-designed/retreebg/issues/5) | The December 27 review had a dry run and browser mocks. Local Wrangler stopped at `uv_interface_addresses returned Unknown system error 1 (Unknown system error 1)`. | The Windows checkout ran local workerd and the named Cloudflare preview. Real HTTP checks now cover the routing configuration. |

## Hosted evidence

Cloudflare serves [`b34e229`](https://github.com/sprucely-designed/retreebg/commit/b34e2296c8bb048fa55cb1dc562c45e37205658a) on the separate `retreebg-preview` Worker. The dashboard showed 100% of preview traffic on the new version at 11:08 UTC. It showed no custom domains or zone routes. Worker logs, traces, and extra preview URLs stayed disabled. Wrangler confirmed that forms were off and no secrets were present. After logout, Wrangler reported no active session.

- `npm run check:preview -- https://retreebg-preview.re-tree-bg.workers.dev` passed all 22 anonymous GET checks. The script checks 200 pages, 404s, assets, redirects, robots rules, response types, API methods, and security headers. It never submits to the hosted Worker.
- A separate Node fetch comparison matched 11 served files byte for byte against the checkout. These included the custom 404, all five pages, CSS, JavaScript, both images, and robots file.
- `GET /api/form-config` returned `{"enabled":false,"siteKey":""}`. Both submission paths returned 405 to GET with `Allow: POST`. An unknown API path returned 404. API responses used `no-store` and did not grant cross-origin access.
- Early requests during deployment returned 404, including an older response for `/home`. Repeated checks later returned both 301s and the expected content. A separate Python urllib check received Cloudflare 403/1010. [Cloudflare checks workers.dev clients](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/#browser-integrity-check-on-workersdev). This is a limitation of that HTTP client check. Signed-out Node requests passed.
- The [Google application](https://docs.google.com/forms/d/e/1FAIpQLSc3QIUaPT0Nlcw6y_Bkc7wOlPMTreTgbYML5L_2wWvhwQfzVQ/viewform) returned 200 on an anonymous GET. We did not read response history, submit a form, make a payment, or send an email.

## Automated and local checks

| Command or method | Result and boundary |
| --- | --- |
| `npm ci`, `npm ls --depth=0`, `npm audit --audit-level=low` | Node 24.18.0, npm 11.16.0, Wrangler 4.177.0. The install warned about dependency scripts. The package and README now match Wrangler’s minimum of Node 22.19.0. `npm ci --dry-run --offline --no-audit --no-fund --engine-strict` passed on Node 24.18.0. The minimum version check compared declarations. Local workerd and bundling ran successfully. Audit reported zero known vulnerabilities. |
| `npm test` | 25 passed, zero failed. Includes malformed JSON and UTF-8, streaming and declared size limits, header injection, unexpected keys, honeypot, CSRF checks, test credentials, host/action mismatch, expired tokens, malformed upstream replies, timeout signals, limiter errors, field-specific guidance, and data exclusion from logs and responses. Providers were stubs. |
| `node --check` on the Worker, form module, and preview check, Python AST parse, `git diff --check` | Passed. Git reported Windows working-copy line ending warnings. HTML5 parsing checked six documents, unique IDs, labels, ARIA references, and 110 local and external link or asset references. A reference check cannot verify a third-party recipient. |
| `npm run check:deploy` | Dry run passed. Confirmed static assets, disabled variables, and `FORM_RATE_LIMITER` at five requests per 60 seconds. |
| `npm run dev -- --local --ip 127.0.0.1 --port 8791 --inspector-port 9791 --show-interactive-dev-session=false` and `npm run check:preview -- http://127.0.0.1:8791` | The same 22 GET checks passed locally. Two additional empty local POSTs returned 503. The HTTP check never posts to an external host. |

A separate local Miniflare run used the actual Worker module, a test adapter for the loopback Host header, and intercepted outbound traffic. Five invalid inputs returned 400 with field guidance and zero provider calls. Both valid synthetic forms returned 200 with stub receipts. An expired token returned 400. An upstream redirect and a blank message ID returned 502. The sixth call returned 429 before either provider. The unmodified loopback Host mismatch returned 403. A separate Node run held both simulated providers open. The Worker aborted verification after 8 seconds with 503 and mail after 10 seconds with 502. Neither operation retried. Production rate limits are [approximate and local to each Cloudflare location](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/).

### Independent test evidence

A separate tester designed cases before the changes. At `1e12339`, 170 assertions passed and 39 failed across 209 independent checks. Several assertions exposed the same underlying fault. The tester used private scripts outside this checkout.

1. At `dee2724`, 376 of 384 assertions passed. Eight cases found that a previously typed Other answer could survive a skipped or changed option.
2. The new browser and Worker regression tests failed before the correction. At `05e8e3e`, the independent tester confirmed all 384 original assertions plus 23 recovery checks. The browser omitted skipped text and the Worker omitted it from the simulated email. Selecting Other again restored the draft. Acceptance cleared it.
3. The tester updated the VM fixtures to model browser events, named controls, and disabled fields. The original eight browser and Worker failures passed without changing their assertions. Simulated history events do not prove real back-forward cache behavior.
4. At `e0c26e5`, the tester checked unchanged implementation hashes and ran 42 further loopback checks. GET and HEAD redirects preserved repeated, blank, and encoded query parameters. Nearby unmatched paths returned the custom 404. The 407 earlier checks covered the rest of that revision.

### Findings from independent review

Two independent reviewers checked all 26 files in the draft against `main` at `1fbca31`. They repeated their review after each material correction. The standards review caught the Node minimum mismatch. The requirements review found a generic spam message for incomplete fields. Both identified a combined field and challenge failure.

1. At `a877199`, 51 of 121 Worker assertions and 22 of 70 browser integration assertions failed. Blank names, whitespace-only messages, and incomplete email addresses led to the same spam instructions. At `34fb435`, browser checks confirmed field focus, retained entries, and accessible instructions. A separate test still found inaccurate guidance for dots before the @ sign.
2. At `37e7712`, all 838 assertions passed, including the corrected email guidance. A further 232 checks explored what happens if verification fails while someone edits a rejected field. The previous script failed 24 of those checks. Editing the field could leave Send disabled without an explanation.
3. At `b34e229`, the independent tester reran all **1,070 assertions** successfully. These include the earlier 407 checks, 42 redirect checks, 389 field and recovery checks, and 232 combined failure checks. Several assertions can cover one interaction. Tests used synthetic entries and intercepted challenge and mail services. Launch still requires approval.

The independent scripts stayed outside Git. The repository includes 25 Node tests and the browser smoke script. The static-file simulation also passed in Chromium. See [draft PR #1](https://github.com/sprucely-designed/retreebg/pull/1) for review status.

### Browser and accessibility checks

Local Playwright 1.66.1 ran Chromium 161.0.8219.4, Firefox 162.0.1, and WebKit 27.2. Each passed at 320 × 760, 375 × 812, and 1440 × 1000. All three passed with JavaScript off at 320 px. Only loopback GET traffic and intercepted test responses were allowed. The tests did not drive a signed-in or remote browser.

- Verified the skip link, main focus, one H1, keyboard disclosures, loaded images, old section IDs, fallback destinations, required fields, and optional answer clearing. Windows WebKit skipped ordinary links by default, so that test focused the skip link explicitly before Enter. Chromium and Firefox reached it with Tab. A separate Chromium run checked every visible tab stop and 14 bookmarks at 320 and 1280 px with extra text spacing. The narrow run used forced colors.
- Both forms used a simulated widget. Tests covered unavailable configuration, script failure, challenge expiration, missing tokens, duplicate clicks, malformed responses, rate limiting, and recovery. A separate keyboard check aborted a submission, verified retained inputs, and confirmed the next simulated acceptance cleared them.
- Chromium’s accessibility tree exposed the named forms, groups, field requirements, and focused status messages. Inline corrections appeared beside the focused field, preserved existing descriptions, and stayed in view on both forms. The hidden spam field stayed out of the tree. axe-core 4.14.1 reported no violations in the selected WCAG A/AA and best-practice checks on the six pages and both simulated active forms, including email errors. Screen-reader audio and physical devices remain untested.
- No horizontal overflow appeared at 320, 375, 768, 1001, 1440, or 1920 px with 100% and 200% root text. Visual review covered the planting photo, navigation, labels, and phone layout. Impeccable flagged the existing palette, small heading labels, and section padding. We kept the reviewed design and checked the rendered spacing.
- A pattern scan and manual review covered available Git history, working files, and local diagnostic logs. The flagged credential examples and malformed email addresses were synthetic. No real credential or applicant record surfaced. GitHub reported no workflow runs or commit statuses for the inspected revisions. There were no Actions logs to inspect.

### Repeat the browser tests

Install Playwright and browsers in a separate test environment. Start the local server first. These PowerShell commands use the default local port from the [README](../README.md).

```powershell
python -m pip install playwright==1.66.1
python -m playwright install chromium firefox webkit
$env:PREVIEW_ORIGIN = 'http://127.0.0.1:8787'
foreach ($engine in 'chromium', 'firefox', 'webkit') {
    $env:ENGINE = $engine
    python test/browser-smoke.py
    if ($LASTEXITCODE) { throw "Failed browser test for $engine" }
}
```

Omit `PREVIEW_ORIGIN` for the static-file simulation. `PREVIEW_OUTPUT` selects the screenshot directory. Choose different directories per engine to retain every set. If set, `CHROMIUM_EXECUTABLE` must match the browser being tested. The harness rejects hosted origins.

## Before accepting native delivery

1. Obtain explicit approval for the isolated test, exact sender, and controlled recipient. Restrict reviewer access first. Confirm [Postmark retention](https://postmarkapp.com/support/article/how-does-the-retention-add-on-work) and the mailbox archive policy. The provider lists 45 days by default. Check the actual account.
2. Confirm the verified sending identity, current DNS authentication, transactional stream, both Worker secrets, exact widget hostname, and dedicated rate limiter. Review logs and tracking settings. Never include secrets or applicant details in GitHub evidence.
3. Check the real challenge under the deployed CSP on a phone and desktop. Check keyboard and screen-reader interaction, expiry, rejection, and recovery. Verify the exact hostname and action for each endpoint. [Turnstile tokens expire after five minutes](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/).
4. Submit one authorized synthetic message per form. Check the [Postmark response](https://postmarkapp.com/developer/api/email-api), provider event, inbox receipt, fixed From and To, Reply-To, subject, plain-text body, and absence of visitor copies. Confirm the responsible volunteer can recover the request.
5. Test refusal, timeout, and rate limiting without sending repeated mail. Confirm uncertain results preserve input. Reconcile with the recipient before any retry. Disable native forms again if evidence is incomplete. Production needs its own approval and receipt checks.
