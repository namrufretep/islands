# ISLANDS launch plan — 1 December 2026

405 islands / 810 original artwork editions prepared; artwork freeze. The previously agreed 500-island target is still recorded, not silently reduced. All three mint modes implemented as a candidate (Discovery 250,000 KEY; Expedition 500,000 KEY; Destination 750,000 KEY). Same six discounts across Creator and Club staked Keys. No production deployment or public mint yet.

## Deployment preparation
Compile Solidity 0.8.24 with optimizer runs 1 and via IR. Verify source hashes, EIP-170 and EIP-3860 size limits, automated tests, real KEY and Pyth request/timeout on a local Base fork. CI generates the fresh ABI and creation bytecode, runtime template and compiler immutable references, source commit, and read-only Base simulation. The tracked artifact in the repo is not necessarily current; use the checked workflow artifact for the exact release commit. The unsigned-deployment.json is review only; it contains the exact creation code and observed gas estimate, not a signed transaction. Explicit owner approval and wallet signing are required for an actual deployment. Do not deploy from stale or unreviewed output. No automatic broadcasting.

Initial deployment must be closed: owner/primary proceeds creator wallet, separate 10% ERC-2981 royalty wallet, KEY on Base, both mint flags false, no oracle or verifier, no inventory. After deployment, ISLANDS_DEPLOYED_ADDRESS and ISLANDS_DEPLOYMENT_TX allow scripts/verify-deployed-launch.mjs to verify the creation transaction, compiled runtime outside declared immutable offsets, initial configuration and exact observed runtime hash against two independent Base RPCs. That hash is the later checkout allowlist value, not a predeployment guess. This is not a substitute for explorer source verification or an audit.

## Release blockers
- Independent contract and backend security review (owner issuance/transfer privileges, signer compromise, metadata hosting mutability, KEY token upgrade/transfer behavior, Pyth provider withholding and FIFO recovery).
- Confirm direct-only/random inventory split and consistent region labels; register the approved editions without changing artwork. Current 500 target remains a separate decision.
- Review BaseFriend source and enumeration completeness; configure two RPCs and separate restricted signer, rate limiting, rotation, signed quote tests. Both mint modes remain disabled until configuration approved.
- Genuine Pyth callback and keeper/recovery test, real paid checkout test in each mode, wallet UX, ownership index/Gallery/Atlas/leaderboards, OpenSea verification and royalty enforcement review.
- No production payment or deployment in this preparation. No private key in chat or browser. CHEERS payment is deferred.

The actual deployment interface is now separated from read-only review at /deploy-review/deploy.html. The owner has authorized closed creation only following internal pre-review (see closed-deployment-decision-2026-12-01.md). Independent review is outstanding; public paid activation remains blocked. The wallet must explicitly confirm a single creation transaction; receipt and two-RPC verification precede all configuration.

Security pre-review findings and residual release blockers: see docs/security-pre-review.md. Server quote signing also requires ISLANDS_COLLECTION_CODE_HASH from actual two-RPC deployment verification. Unknown checkout submission results remain locked pending reconciliation. Neither change opens paid minting or authorizes deployment.
