# Re-Tree BG website replacement

Review candidate for **retreebg.org**, not production. Static HTML/CSS and local images; a small JavaScript module handles forms. A Cloudflare Worker handles only API requests. Cloudflare Workers Static Assets serves the public files directly. No CMS, database, server process, or client-side framework. Existing Strikingly and DNS were left unchanged.

## Run locally

Use Node.js 22 or newer.

```sh
npm ci
npm test
npm run dev
```

By default the site is browseable and both forms show a clear fallback message because sending is disabled. The old Google application remains an alternate path and contact has a mailto link. This is intentional: no submissions go anywhere until the new mail configuration is explicitly enabled. For a completely static review, serve `public/` with any static HTTP server; the site still works except native email submissions.

## Cloudflare preview

The included `wrangler.jsonc` is a single Worker with static assets and a rate-limit binding. It has no custom-domain routes. Use a separate preview Worker in Re-Tree's own Cloudflare account; make sure the account is selected before deploying. Preview is `noindex,nofollow` and disallowed in robots.txt. Review the name and rate-limit namespace (unique in the account). Deploying a workers.dev URL is still publicly accessible, so protect it with Cloudflare Access or otherwise restrict it if board review needs privacy. Do not attach production hostnames yet.

```sh
npm run check:deploy   # dry run, no publish
npm run deploy:preview # only after review and Cloudflare account selection
```

## Turn on the forms for an isolated preview

1. Create a dedicated Postmark server/transactional stream. Verify the actual sending mailbox or retreebg.org domain in Postmark. Add only the required authentication records after checking existing mail records; do not replace MX or unrelated SPF/DKIM entries. Use a test recipient you control for preview; confirm the actual monitored recipient with the board before production.
2. Create a managed Turnstile widget, allowing the exact preview hostname and eventually the live hostname(s). Set `TURNSTILE_SITE_KEY` (public), `ALLOWED_HOSTNAMES` (comma-separated exact hostnames), `POSTMARK_FROM` (verified plain mailbox address), `POSTMARK_TO` (monitored plain mailbox address), and `POSTMARK_STREAM` in Wrangler configuration. Do not add secrets to the repo or public assets.
3. Set secrets in the preview Worker (use local `.dev.vars` for an isolated local test; it is ignored):
   ```sh
   npx wrangler secret put POSTMARK_SERVER_TOKEN
   npx wrangler secret put TURNSTILE_SECRET_KEY
   ```
   The example intentionally fails closed: the Postmark test token is rejected to prevent a false “submitted” confirmation when no mail can arrive. For a real delivery test use a restricted, authorized preview server/recipient.
4. Set `FORMS_ENABLED` to `"true"` only after the preview config is complete. Redeploy preview and submit a clearly synthetic tree request and contact message. Verify actual inbox receipt, sender, Reply-To, body, and Postmark activity. Test an invalid/expired challenge, incorrect host, provider failure, and repeated requests. Never use real applicant information in testing.
5. Confirm the board's application retention/workflow and privacy copy. The Worker emails submissions to one configured recipient, does not store messages in a database, and does not send automatic copies to unverified public addresses. Workers observability is disabled by default; provider/account log policy must be reviewed. Maintain a monitored mailbox, export/archive requests as needed, and keep the legacy Form + responses available until staff approve the replacement workflow.

## Routes and maintenance

- `/`: mission, consultation application, information, donations and outreach
- `/organization/`: board/officer listing, retained from existing website; confirm current roster
- `/request-tree/`: equivalent request questions from the existing linked Google Form
- `/contact/`: contact/volunteer inquiry
- `/privacy/`: proposed disclosure specific to this candidate, pending board review
- `/404.html`: real not-found page
- `GET /api/form-config`, `POST /api/tree-request`, `POST /api/contact`: Worker endpoints

Edit the HTML pages directly under `public/`; shared CSS and form behavior are under `public/assets/`. No build step for static content. Keep the shared header/footer consistent. New static content requires a normal Worker deploy to update asset manifests. The old `/organization` path is supported by Cloudflare's automatic trailing-slash HTML handling.

## Before production

See [migration review](docs/migration-review.md) for source inventory, differences, and cutover steps. No approval to publish or switch DNS has been presumed.

References: [Cloudflare Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/), [Turnstile server validation](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/), [Worker rate limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/), [Postmark email API](https://postmarkapp.com/developer/api/email-api).

## Repository handoff

This is the initial review branch for the Re-Tree BG website. It contains no production secrets or applicant records. Forms remain disabled until approved deployment and end-to-end testing. See [verification](docs/verification.md) for test evidence and outstanding acceptance tests.
