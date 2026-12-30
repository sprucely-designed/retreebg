# Re-Tree BG design and migration review

December 30, 2026 · [Open the preview](https://retreebg-preview.re-tree-bg.workers.dev/) · [Verification](verification.md)

**Recommendation.** For the first release, keep the existing Google application and direct email. Let donors ask for current instructions. Keep the new forms off until Re-Tree approves the workflow and verifies delivery. Production routing, a merge, email tests, and cancellation each need explicit approval.

## Design decisions

The homepage places the invitation to request a tree beside the original planting photo. The photo moves below the invitation on narrow screens. At large text sizes, the two columns wrap before the group becomes hard to see. A single navigation menu wraps without a script. Native disclosure controls keep eligibility and planting help available with the keyboard.

The forest green, light green, and cream palette comes from the review design. The site uses local images, system fonts, and plain HTML. Volunteers can edit copy directly. Workers Static Assets keeps the public files and the small API in one deployment. A separate CMS, database, and build pipeline would add maintenance without serving a current need.

### Brand and photo rights

- The local [logo](../public/assets/logo.webp) matches the [published 300 × 300 logo](https://custom-images.strikinglycdn.com/res/hrscywv4p/image/upload/c_limit,fl_lossy,h_300,w_300,f_auto,q_auto/13817875/288640_912378.png). The review kept the existing WebP.
- The [planting image](../public/assets/retree-planting.webp) shows seven volunteers with a newly planted tree. The initial branch records [Re-Tree BG’s June 26 photo](https://www.facebook.com/photo/?fbid=1034984659280978&set=a.235625935883525) as the source of the 2048 × 1561 WebP. Both image files match the original draft byte for byte.
- Public posting alone does not establish reuse rights. Confirm photographer credit, permission, and any required participant consent before launch. Keep the actual planting photo and logo unless Re-Tree directs a change.

## What the public sources establish

Early requests returned Cloudflare HTTP 520 from the test network. New anonymous requests succeeded at 10:30 UTC. The cause of the earlier errors remains unknown. The private copy includes current pages, public image files, redirect observations, robots rules, and the sitemap. It contains no application records. The offline copy preserves content. Rollback still needs a working origin.

| Public source | Finding and decision |
| --- | --- |
| [Homepage](https://www.retreebg.org/) | Keep the December 2021 tornado origin, canopy restoration, free consultations and saplings, city focus, spring and fall pickup, education, and possible planting help. Keep volunteering, partnerships, email, and [Facebook](https://www.facebook.com/ReTreeBG/). |
| [Organization](https://www.retreebg.org/organization) | The new roster matches all seven published names and four office assignments. The board must confirm current roles, legal name, and nonprofit wording. The new pages make no tax-deduction promise. |
| [Tree request](https://docs.google.com/forms/d/e/1FAIpQLSc3QIUaPT0Nlcw6y_Bkc7wOlPMTreTgbYML5L_2wWvhwQfzVQ/viewform) | The old link resolves to this blank application. Preserve homes, businesses, rental properties, the required consultation, and allocation by site and canopy need. Confirm eligibility for tenants. Avoid any guarantee. |
| [Policy](https://www.retreebg.org/pages/cookie-policy) | The old platform supplies a cookie notice. Review the replacement privacy text for Google Forms, Cloudflare, email, conditional Turnstile and Postmark processing, and retention. Recheck real cookies at launch. |
| [Public sitemap](https://www.retreebg.org/sitemap.xml) and [robots](https://www.retreebg.org/robots.txt) | The sitemap lists only the homepage and organization. Both use HTTPS and www. The current robots file separately blocks SemrushBot and BlackWidow. Ask before changing these restrictions. |

### Application and contact

The proposed form requires first and last names, email, phone, street address, city residence, planting conditions, and a preferred contact method. The city question asks where the applicant lives. The planting hints include sun, overhead lines, underground utilities, distance from structures, and lot size.

Tree benefit and referral stay optional. Visitors can select Other, switch answers, or skip either question. Only a selected Other answer reaches email. A failed attempt keeps entries. The new workflow omits the visitor-copy checkbox because control of the address is unverified.

The current homepage obscures its public email in raw HTML. The existing application confirms the contact address. Check the new contact link with JavaScript off on the actual domain. [Cloudflare email obfuscation](https://developers.cloudflare.com/waf/tools/scrape-shield/email-address-obfuscation/) can rewrite text and links. If that blocks access, hold launch and review a narrow exception for the public contact link.

### Donations

These are source references for verification only. Do not send money during review.

- The [existing PayPal button](https://www.paypal.com/donate/?hosted_button_id=4KVA2TW6E6P9S) returned 403 to the direct check. That result leaves the receiving organization unverified.
- The [existing GoFundMe campaign](https://www.gofundme.com/f/support-retree-bg-incs-green-mission) returned 404 with the title “Fundraiser not found” for both tracked and clean URLs. The donation image also differed between sources. Omit the image and any QR payment instructions.
- The homepage and application give different mailing addresses. Keep the published payee, Re-Tree BG, Inc., and ask donors to confirm the address. Ask the board to correct both sources. Until verification, the preview offers contact for all three methods.

## Route decisions

| Previous request | Review build | Decision |
| --- | --- | --- |
| `/`, `/home`, `/home/` | 200 at `/`. Both aliases return 301 to `/`. | The current site also redirects both aliases. Cloudflare preserves incoming queries on the new aliases. The old redirect dropped the test query. |
| `/organization`, `/organization/` | 307 to `/organization/`, then 200 | The old site serves both. Use the final slash URL for the proposed canonical and sitemap. |
| `/pages/cookie-policy` with or without final slash | 302 to `/privacy/` | Keep temporary until the board accepts the replacement disclosure. |
| `/request-tree/`, `/contact/`, `/privacy/` | 200 | These pages link from the new navigation, content, or footer. |
| Unknown paths | Custom 404 | `public/404.html` is the template. Test a missing URL, since direct HTML asset requests can redirect to a clean URL. |

The original section names and [Strikingly’s link conventions](https://support.strikingly.com/hc/en-us/articles/214364628-Link-to-Specific-Section) suggest possible bookmarks. The old navigation did not establish actual bookmark use. The new homepage supports `#home`, `#apply-for-a-tree`, `#information`, `#donate`, `#contact`, and `#1` through `#5`. Organization supports `#headline`, `#plain-text`, `#1`, and `#2`. HTML IDs handle fragments without JavaScript.

## Board decisions

1. Are the program rules, consultation process, nonprofit description, roster, and contact wording current?
2. May Re-Tree use both images? Confirm the credit line and the consent of participants where required.
3. Which PayPal recipient, GoFundMe campaign, and mailing address can Re-Tree verify? May the site use inquiries alone meanwhile?
4. Who owns the Google Form and its history? Who checks requests and email, covers absences, assigns follow-up, and archives outcomes?
5. What access, retention, deletion, and privacy terms apply to each channel? Does the board approve the fallback workflow at launch?

Keep the current Form and its response history under Re-Tree’s control. Test export and recovery using a blank form or synthetic records in a separate, restricted workspace. Do not move applicant records into this project. For native delivery, assign a mailbox owner and backup. Confirm how they reconcile provider results with received requests and prevent duplicate follow-up.

## Controlled cutover

**Hold production until Isaac approves a specific release.** The following plan keeps the existing proxied website records as the rollback path. The preview has no production route. It stays public, with indexing disabled and native forms off.

### Preflight

1. Record the approved commit, release window, operator, rollback owner, canonical hostname, and form mode. Confirm the board’s answers. Recheck the final diff, independent review, checks, and open threads. Obtain separate merge approval.
2. Check the Re-Tree BG zone in Cloudflare. Save a fresh private DNS export plus proxy states, TTLs, Worker routes, domain bindings, redirects, cache rules, and TLS settings. Compare these with the previous snapshot. Keep mail, authentication records, and unrelated settings unchanged.
3. Recheck both hostnames, apex redirects, organization, application, policy, and email contact. Keep the old service active. If 520 recurs or rollback cannot reach the original pages, stop and establish a working rollback first.
4. Confirm the private site copy and response ownership. Confirm the old service will remain available through board acceptance. No registrar transfer, nameserver change, or hosting cancellation belongs in this cutover.
5. Confirm any authorized test inbox and synthetic receipt checks. Without approval to send, keep native forms off and record delivery as untested. Confirm the owner accepts the existing Google and email workflow.

### Prepare a separate production build after approval

1. Start with the reviewed files. Use a separate production config, Worker name, and unused rate-limit namespace. Set `workers_dev` and `preview_urls` to false. Start with no production routes and no inherited preview credentials.
2. In the production copy only, remove the preview robots meta tags on the five successful pages and the blanket static `X-Robots-Tag`. Keep all other security headers. Keep `noindex` on the 404 template and API responses. Do not change preview indexing controls.
3. Create self-referencing absolute canonical URLs under `https://www.retreebg.org` for `/`, `/organization/`, `/request-tree/`, `/contact/`, and `/privacy/`. List exactly those five URLs in `/sitemap.xml`. Omit redirects, API paths, and error pages.
4. Replace the preview crawl block with the approved production rules and `Sitemap: https://www.retreebg.org/sitemap.xml`. Preserve the existing named bot restrictions unless Re-Tree approves a change.
5. Validate HTML, links, headers, sitemap XML, canonical tags, and both form paths locally. Dry-run the explicit production config. Review the resulting file list and routes. Save any prior production version privately. A first release needs the old site for rollback.

### Switch website traffic only

1. Publish the approved production Worker without public bindings. Confirm its account, version, controls, and form state. Never attach the preview Worker to the domain.
2. Verify the edge redirects before attaching the route. Preserve equivalent Cloudflare rules. For missing rules, obtain approval for the applicable [host-specific redirects](https://developers.cloudflare.com/rules/url-forwarding/examples/redirect-root-to-www/) below. Test as 302 with query preservation before approving 301.
   - `http*://retreebg.org/*` → `https://www.retreebg.org/${2}`
   - `http://www.retreebg.org/*` → `https://www.retreebg.org/${1}`
3. Verify that Cloudflare still proxies the existing www record. Add only the [Worker route](https://developers.cloudflare.com/workers/configuration/routing/routes/) `https://www.retreebg.org/*` for the production Worker. Preserve the existing origin targets and all mail records.
4. Check signed-out desktop and phone views, certificates, canonical tags, sitemap, robots, both home aliases, both policy paths, organization, bookmarks, and a real missing URL. Check the Google application without sending an entry. Check direct email with scripts off. Confirm the approved donation path without paying.
5. Compare DNS, routes, and mail authentication with the saved copy. Confirm approved inbox receipts and provider results if sending is authorized. Monitor HTTP errors and request intake with the named owner. Recheck after 5, 15, and 60 minutes. Record board acceptance separately.

### Roll back

1. Stop rollout for certificate errors, redirect loops, unexpected recipients, broken requests, wrong donation instructions, or lost content. Note the time and deployed version. Never log message bodies.
2. For a delivery fault, disable native forms immediately and restore the tested fallback. Reconcile uncertain submissions privately before retrying. Never send an automatic duplicate.
3. For site failure, remove only the new production Worker route. Restore any changed website redirect rules from the snapshot. Restore changed web records, TTLs, and proxy states only if they changed. Never import the whole zone over unrelated changes.
4. Recheck both hostnames, HTTPS, the old organization and policy pages, application access, and mail records. If the origin still fails, keep the verified fallback available and escalate to the release owner.
5. Preserve the old service and archive through board acceptance. Cancellation needs separate explicit approval. A code revert alone cannot reverse a deployed Worker or a route.
