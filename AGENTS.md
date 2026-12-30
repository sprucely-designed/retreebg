# Project guidance

Keep Re-Tree's website static, accessible and easy for volunteers to maintain. Use no frontend framework or runtime server unless a concrete requirement needs it. Preserve approved source content; mark uncertain copy and board details for review. Never commit secrets, real applicant details, or production response data. Use fixed mail recipients and verified From, validate request fields and Turnstile server-side, and fail closed if configuration or delivery cannot be confirmed.

Run npm test and a Wrangler dry-run before handoff. Inspect mobile and desktop layouts. Do not deploy, send real mail, or change DNS without explicit approval and a confirmed target. Document evidence and any untested integration.
