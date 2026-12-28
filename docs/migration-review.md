# Migration review — 2026-12-27

## Design and implementation decisions

Goal: remove dependence on the hosted Strikingly site while retaining Re-Tree's mission, brand, application flow, donation options, contact and organization page. Proposed design uses the existing logo and authentic Re-Tree planting photo, with a readable forest-green/cream palette, clear request-tree action, native forms, and a responsive layout; no production cutover.

Alternatives considered:
- Static Pages plus a separate Worker or Pages Functions: workable, but two deployment surfaces or Pages-specific configuration.
- Workers Static Assets: chosen. Static files served directly; API route invokes Worker; one Wrangler config and deployment.
- Keep Strikingly and embed another form: does not remove hosting dependency.

Content is adapted as draft from the existing public pages. No invented results, event dates, partner logos, or financial promises. The organization's own public claim of nonprofit status is carried forward. The proposed privacy page and board roster need owner review.

## Source inventory

Verified in the live browser:
- https://www.retreebg.org/ — home, spring/fall free saplings, consultation, mission after December 2021 tornado, city limits, volunteer and donation options, contact.
- https://www.retreebg.org/organization — organization and current **published** board list; publication is not independent evidence of current office holders.
- https://www.retreebg.org/pages/cookie-policy — Strikingly-generated platform notice linked in the old footer; replaced with proposed site-specific privacy disclosure. A temporary redirect from this URL to privacy is included in the candidate; approve the wording before production.
- Existing Google request form: https://docs.google.com/forms/d/e/1FAIpQLSc3QIUaPT0Nlcw6y_Bkc7wOlPMTreTgbYML5L_2wWvhwQfzVQ/viewform — first/last/email/address/city limits/phone/benefit/planting conditions/contact method/referral plus optional response copy. The new form preserves the required questions and optional benefit/referral plus free-text "Other." Response-copy checkbox is not reproduced: sending responses to an unverified visitor address could expose PII and make a spam relay. A verified-address receipt or approved follow-up can be added later. No real Form response data was read, copied, or submitted.
- PayPal https://www.paypal.com/donate/?hosted_button_id=4KVA2TW6E6P9S — same destination from existing site; no payment test.
- GoFundMe https://www.gofundme.com/f/support-retree-bg-incs-green-mission — same path; dropped query tracking. The search reader could not verify the campaign; confirm availability/recipient before launch.
- Email retreebg@gmail.com and Facebook https://www.facebook.com/ReTreeBG/ retained. Confirm inbox ownership and monitoring.
- Donation image on prior site is not required for online/check donation flow; omitted rather than reproducing potentially stale payment instructions.

**Mailing address conflict:** the existing homepage and linked Google Form list different mailing addresses. New draft tells donors to contact Re-Tree for current mailing instructions and preserves the payee Re-Tree BG, Inc. Confirm correct mailing address before launch.

## Assets

Local copies taken from the existing website and Re-Tree BG’s public social page. No dependency on Strikingly or Facebook CDN at runtime:
- logo.webp: 300 × 300 original logo, source https://custom-images.strikinglycdn.com/res/hrscywv4p/image/upload/c_limit,fl_lossy,h_300,w_300,f_auto,q_auto/13817875/288640_912378.png
- retree-planting.webp: original 2048 × 1561 photo from Re-Tree BG’s own [public Facebook post, June 26](https://www.facebook.com/photo/?fbid=1034984659280978&set=a.235625935883525). Seven volunteers stand around a newly planted tree. Downloaded the full-size original and converted locally to WebP, with no alteration of subjects. The photo is also the basis for their existing Facebook cover. Isaac requested a real event or planting photograph in place of the old generic canopy photo. Confirm reuse permission/credit and applicable participant consent with the board before public launch.
- No third-party embedded fonts, trackers, external image hotlinks or payment form. Turnstile loads only in the configured form pages.

## Cutover checklist

1. Review the copy/board roster, confirm both donation destinations, address and contact routing, and ensure the old form's response archive belongs to Re-Tree.
2. Deploy preview with the board's Cloudflare account. Review desktop/mobile and perform synthetic real-email delivery tests. If replacing Google Forms, confirm the organization can manage and export new requests from the mailbox; verify legacy fallback continues working. Review Postmark retention and governance, consent and provider terms.
3. Save current zone records, hostname routes and Strikingly paid-through date. Preserve the original DNS and an independent site copy; confirm current domain ownership and mail routes. Change only approved website routing, not MX or existing mail authentication.
4. At approved launch remove preview noindex meta and robots disallow, set canonical URLs and sitemap, retain the staged cookie-policy URL redirect if approved, and set production hostnames/HTTPS on the reviewed Worker. Confirm both apex and www (choose one canonical), /organization, request/contact forms, donation links and real delivery.
5. Keep Strikingly accessible during the rollback window. Roll back website DNS/routes to the saved configuration if necessary; confirm that provider subscription has not been canceled. Only cancel old hosting after board acceptance and confirmed independent archive.
