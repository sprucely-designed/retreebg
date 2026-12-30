# Re-Tree BG website

[Review the public preview](https://retreebg-preview.re-tree-bg.workers.dev/) · [Design and cutover plan](docs/migration-review.md) · [Test evidence](docs/verification.md)

The preview runs on a separate Cloudflare Worker. It asks search engines to skip it. Anyone with the address can open it. The existing Google application and contact email are real. **Do not submit test entries through either link.**

The new website forms stay off. Visitors see the Google application or email immediately, even without JavaScript. The project has no database, CMS, client framework, or build step for the HTML.

## Make a content change

| Edit | File |
| --- | --- |
| Homepage, free trees, questions, donations, contact links | `public/index.html` |
| Mission and roster | `public/organization/index.html` |
| Application and contact | `public/request-tree/index.html` and `public/contact/index.html` |
| Privacy and missing pages | `public/privacy/index.html` and `public/404.html` |
| Shared styling, original images, and form behavior | `public/assets/` |

Keep navigation and footers consistent across all six files. Keep the home and organization section IDs for old bookmarks. Check any change to form fields against `src/worker.js`. Use the issue and draft pull request for review.

## Check a local copy

Use Node.js 22.19.0 or newer and npm. Run each command from the repository root.

```sh
npm ci
npm test
npm run check:deploy
npm run dev -- --local --ip 127.0.0.1 --port 8787
```

Open [the local homepage](http://127.0.0.1:8787/). In a second terminal, run `npm run check:preview -- http://127.0.0.1:8787`. The local check expects disabled forms. See [browser tests](docs/verification.md#repeat-the-browser-tests) for the isolated Playwright setup.

Cloudflare serves static files directly and runs the Worker first for `/api/*`. `GET /api/form-config` exposes only readiness and a public widget key. The Worker accepts JSON at `POST /api/tree-request` and `POST /api/contact`. It rejects both when delivery is disabled.

## Update the preview only

1. Check the approved commit, the clean working tree, and the files under `public/`. Check the registered Cloudflare account against the private handoff.
2. Use a temporary, account-scoped Wrangler session. Check `npx wrangler whoami` privately. Set `CLOUDFLARE_ACCOUNT_ID` in that session to the verified account ID.
3. Check `wrangler.jsonc`. Keep `retreebg-preview`, `workers_dev: true`, `preview_urls: false`, and `FORMS_ENABLED: "false"`. Check that no custom domains or zone routes attach to the Worker.
4. After explicit deployment approval, run `npm run deploy:preview`. This updates the named Worker at its public address. It does not create a branch preview. Sign out with `npx wrangler logout` after temporary access.
5. Run `npm run check:preview -- https://retreebg-preview.re-tree-bg.workers.dev`. Confirm the deployed version and absence of custom domains and routes. Check the live fallback links without submitting.

Keep the robots meta tags, `public/robots.txt` disallow, and `X-Robots-Tag` headers on this Worker. Restrict access before testing native delivery. Never put secrets, recipient lists, form responses, or exports under `public/` or in Git.

## Native forms require a separate decision

1. Confirm ownership, retention, privacy wording, and a monitored inbox. Keep the original Google Form and response history accessible to Re-Tree. Obtain approval for the exact test sender, recipient, and sends.
2. Restrict the test Worker to authorized reviewers, including its API. Confirm the dedicated Postmark server and transactional stream. Check the sender against current DNS. Create a managed Turnstile widget for the exact test host. Use separate production credentials and rate-limit namespace.
3. Use a private Wrangler configuration with paths resolved to the reviewed files. Set the public `TURNSTILE_SITE_KEY`, exact `ALLOWED_HOSTNAMES`, and `POSTMARK_STREAM`. Set plain, fixed `POSTMARK_FROM` and `POSTMARK_TO` addresses privately. Leave `FORMS_ENABLED` off. Preserve the `FORM_RATE_LIMITER` binding. Never check in the private configuration.
4. Set `POSTMARK_SERVER_TOKEN` and `TURNSTILE_SECRET_KEY` at Wrangler’s prompts. Confirm the selected Worker first. [Secret changes can deploy a version](https://developers.cloudflare.com/workers/configuration/secrets/). Never put values on the command line or in logs.
5. Only after approval, set `FORMS_ENABLED` to `"true"` in that private configuration. Deploy it explicitly to the restricted Worker. Run the [delivery checks](docs/verification.md#before-accepting-native-delivery). Restore the disabled build before reopening public access.

```sh
npx wrangler secret put POSTMARK_SERVER_TOKEN --config wrangler.jsonc --name retreebg-preview
npx wrangler secret put TURNSTILE_SECRET_KEY --config wrangler.jsonc --name retreebg-preview
```

The Worker sends one plain-text email to a fixed recipient. It puts the validated visitor address in Reply-To. It sends no visitor copy. An acceptance message means Postmark acknowledged the request. Verify the inbox separately. If delivery is uncertain, check the provider and mailbox before trying again.

## Costs and boundaries

[Workers Free](https://developers.cloudflare.com/workers/platform/pricing/) includes 100,000 Worker requests per day across the account. [Static asset requests](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) are free and unlimited. API requests, including form configuration, use the Worker allowance.

[Turnstile Free](https://developers.cloudflare.com/turnstile/plans/) supports the proposed widget. [Postmark’s Developer plan](https://postmarkapp.com/pricing) includes 100 emails per month. Confirm the actual account plan and usage before enabling delivery. Domain renewal, existing subscriptions, and paid service upgrades remain separate.

A merge does not switch the website. Follow the [production approval and rollback steps](docs/migration-review.md#controlled-cutover) separately.
