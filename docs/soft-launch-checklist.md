# ISLANDS pre-launch / soft-launch checklist
Draft, not a production or contract deployment approval.

## Default main app policy
Missing or invalid VITE_ISLANDS_RELEASE_MODE means pre-launch. Atlas, index, gallery with existing visibility rules, public key lookups and informational leaderboards remain available. No mock NFT ownership or rewards. Wishlist has its own existing server feature switch and must not be enabled on Production until native-wallet testing and permission checks pass.

Main app checkout and reward interfaces additionally require VITE_ISLANDS_RELEASE_MODE=live; all existing identity and feature checks remain. Owner tipping (including external CHEERS link in the tip menu) requires live mode and VITE_ISLANDS_OWNER_TIPS_ENABLED=true. Main app random mint recovery is separately opt-in via live mode and VITE_ISLANDS_RECOVERY_ENABLED=true; do not disable real users' recovery after a funded launch. No existing funded deployment has been verified. Recovery identity review remains required before enabling it. Trading and swapping remain disabled. Separate testnet and administrative deployment review pages are not production mint routes and are not covered by this main-app UI gate. UI configuration is not an onchain security boundary.

## Before publishing the free app
- [x] Verify latest Preview build and automated web checks (163b41556e76199e2cf498fb992acc443932cd89; successful Vercel and web checks).
- [ ] Test disconnect, refresh, account change and session logout on a real device.
- [x] Owner device test of native Farcaster sign-in, request, moderation, vote, withdrawal, zero-vote visibility and logout UI; second MetaMask wallet connected, creator UI absent, vote and withdrawal successful. Production enablement still requires environment review and session-revocation checks.
- [ ] Resolve or clearly account for MetaMask domain warning (issue 318721); no warning overrides.
- [ ] Review Production env scopes; no secrets in VITE_ variables; keep paid release mode unset.
- [ ] Confirm actual deployed contract state and all mainnet payment gates; reconcile any earlier wallet deployment.
- [ ] Verify public gallery/atlas/index on mobile and confirm intended public artwork visibility; gallery currently only displays confirmed mints.
- [ ] Obtain explicit publication decision; do not automatically merge or promote.

## Before any paid launch
Independent review of exact candidate, KEY token dependencies, Slither findings and unresolved Halmos proof; verify deployed bytecode, parameters, recovery and reward evidence. No blanket safety approval from automated tests. Only then consider separately activating release flags and onchain mint. Keep reward approval and other feature gates separate.

## Current staging handoff
Run the updated `server/supabase-preflight.sql` in the existing dedicated project. It checks all four RLS tables, five RPCs, server privileges, client column privileges, and reward storage policy. This is read-only and does not apply or change schemas. A successful local PostgreSQL test is not a successful live Supabase preflight. Next real-device action: test wallet disconnect and reload without overriding MetaMask warnings; if native Farcaster staging is inaccessible, keep Wishlist disabled in production. No new environment variables are needed for this preflight.

Owner screenshot confirms live Supabase configuration preflight passed and Preview GET /api/wishlist returned {items:[]}. User reports submitting Blockaid false-positive report after MetaMask support referral. Added preview-only /staging-check/ to test anonymous HTTP routes with cookies omitted, no real wallet or transaction. This is not a direct Supabase REST/storage permission test or authenticated write test; those remain pending. Slither remains red; no production payment or deployment approval.

Device screenshot: first diagnostic read returned no HTTP status despite a previously successful direct GET. Likely cause is omitted Vercel deployment-protection cookies combined with redirect rejection; not confirmed. Preserve same-origin cookies and stop before probes if a valid wishlist session exists. Use malformed signature (no challenge mutation), nonexistent vote and unsigned moderation list; distinguish redirects, invalid JSON and network failures. No changes to authentication requirements, deployment protection or production settings. Retest on device required.

## Owner device evidence — 2 December 2026
Corrected preview ac236a39b9ed787331608709f90ab80134b130af manually built. Owner screenshot shows 5/5 live wishlist route checks passed (public read, no wallet session, malformed signature, anonymous vote, unsigned moderation). Live SQL preflight passed. Direct database HTTP permissions, authenticated writes, wallet switch/disconnect and native Farcaster staging still unverified. Blockaid report submitted according to owner; no clearance. Public gallery remains minted-only; source contains 504 prepared islands and 1,008 editions. Improved count labels, empty-gallery navigation, accent-insensitive search and index filter reset; no new art exposure or payment changes. Mobile visual review of new build pending.

## Owner device evidence — 3 December 2026
Owner confirmed separately signed Preview domain verified in Farcaster; Vercel exception enables public access to the exact Preview alias. Screenshots show native Farcaster launch, authenticated request, Creator approval, visible approved wish with one vote, successful withdrawal and logout. The old inner join hid approved wishes with zero votes, despite preserving the approved record. Replace the read RPC with `server/wishlist-schema-zero-votes.sql` after staging database checks; retest zero and re-vote. Logout UI confirmation does not by itself prove session revocation or account-switch behavior. Second-wallet test, production environment review, Blockaid clearance and paid-launch review remain pending. Remove the Preview exception when no longer needed.

## Follow-up owner confirmation — 3 December 2026
Owner reports SQL zero-vote migration executed successfully, approved island remains visible with zero votes, second MetaMask wallet connects without a warning, creator controls absent and voting/withdrawal successful. This is owner-reported UI evidence, not independent penetration testing, proof of direct endpoint authorization, or formal Blockaid clearance. Existing automated database moderation and authentication tests remain green. Session revocation across refresh/account switch and direct database permission checks remain to be verified. No production config or payment flags changed.

## Publication scope update — 3 December 2026
Owner wants a single complete launch including minting, not a separate public free-only release. The free-app readiness checks above remain required as part of the full release; keep the preview available for testing only. Follow the ordered gates in docs/launch-plan.md. This decision does not authorize closed creation, payments, production promotion or bypass of security gates.
