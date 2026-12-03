# Reward launch candidate — review only

The old closed-deployment approval does not authorize this candidate. Do not send a creation transaction, configure inventory, approve KEY or enable public mint on the basis of this document.

## Reproduce
Run the Reward candidate review artifacts GitHub workflow. It compiles Solidity 0.8.24 with optimizer runs 1 and via IR, records actual dependency Git commits, source hashes and both contracts' ABI, bytecode templates, immutable references and sizes. A clean rebuild must match. Artifacts stay in CI; the public legacy deployment pages are untouched. The current constructor requires the creator as ranking verifier (see superseding decision below); unsigned templates are not final creation data, and runtime template hashes are not deployed runtime hashes.

## Verified baseline 0fb79c986d6052fb486e0f493d0fe1952b33b143
- 136 unit/integration tests passed, 4 fork tests skipped in the regular job.
- Separate reward local Base fork: 2 passed, 0 skipped (actual KEY 85/15 mint transfer and actual Pyth request/refund); no broadcast.
- 145 app tests and build passed; wishlist SQL tests passed.
- Seven fuzz properties at 4096 runs each passed; Echidna passed.
- Slither remains red: 1 High in old draft marketplace, 7 Medium exact balance comparisons across old/new contracts. Halmos royalty symbolic test timed out. Independent security review is still absent.

## Required before closed creation
1. Establish whether the old creation was ever signed; reconcile any ambiguous submission using wallet history and receipt. Do not duplicate deployment.
2. Confirm the creator-only ranking verifier and creator exclusions, operational recovery, published evidence process and key custody. This is a centralized approval model, not an independent ranking authority. Do not share private keys in chat.
3. Review both reward contracts and all relevant source/build inputs; resolve or explicitly independently assess findings. Trading and swapping remain disabled, neither market is part of the deployment.
4. Bind the actual constructor verifier to the exact reviewed creation template; compute final creation data hash, verify reproducibility and explicit owner approval for this specific candidate. Do not reuse the previous approval.
5. On explicit approval only: one Base 8453 zero-value creation transaction (gas only). No KEY approval. Confirm receipt and reconcile any uncertain submission before retrying.

## After creation, before payment
Verify collection and pool actual runtime bytecode including immutables through independent RPCs; verify owner, creator, KEY, royalty recipient, pool linkage, ranking verifier, 100-purchase round and 15% contribution, both mint flags false, unset discount verifier and entropy, zero issuedCount, paidPurchases, liabilities and escrow. Publish exact verified addresses/hashes. Configure only reviewed inventory, oracle and discount signer. Validate shared wishlist in staging, then conduct separately authorized limited paid test and independent activation review. No public checkout before the release gate and verified configuration. Trading and swapping stay disabled.

## Reproducible review build result
GitHub run 46726933678 passed; the checked-out PR merge source commit recorded by the build was a32392e11c9e9c421ffd1835bc1437f6074d59e6 (not the branch head). Two clean builds produced identical manifests. Collection runtime 23,221 bytes, initcode including constructor 30,461 bytes, creation template SHA-256 2fa0acfded457af89acee23c86c37942103fc92e08cdd7639d640e0efd6ec581; pool runtime 3,937 bytes, standalone initcode including constructor 4,542 bytes, creation template SHA-256 654a28c765cb14f4d2a301f04226aa335a8eaacd2aefea8b2dbc983e577af8a3. These hashes are unsigned templates, not deployable final calldata. Artifact: https://github.com/namrufretep/islands/actions/runs/46726933678/artifacts/15533100083 .

Read-only post-creation verification is now implemented in server/reward-deployment-verification.js and scripts/verify-reward-deployment.mjs. It requires the independently pinned exact manifest file digest, explicit verifier address and actual creation transaction hash; uses two independent Base RPCs at a common finalized block; checks creation calldata, sender, zero value, receipt canonicality, both runtime templates outside compiler-declared immutable ranges, repeated immutable consistency, actual runtime hashes, closed flags, all identities, fees and zero balances/liabilities. This is supplementary evidence, not independent review or release approval. Immutable identity getter checks and exact creation data bind the reviewed constructor; the script does not prove all arbitrary immutable semantics or prevent historical configuration that was reset before the snapshot. No live contract or verifier address has been supplied and the script has not run against live deployment. New regression tests require CI. No public checkout activation or transaction is performed.

## Superseding owner decision: creator-only round approval
The owner has chosen single Creator-Wallet approval of each ranking round, followed by self-service claims. The reward constructor, checkout and verification tooling now require the ranking verifier to equal CREATOR_ADDRESS, while the creator remains ineligible for prizes. No multisig or separate verifier wallet is needed. This is a centralized approval model, not an independent ranking authority. The earlier compiled reward template is superseded and must be rebuilt and reviewed. Existing old pinned launch approval remains unchanged. No deployment or financial action performed.

## Current pinned review evidence — 3 December 2026
The older direct creation attempt was reconciled in two successful read-only runs (https://github.com/namrufretep/islands/actions/runs/47003193891 and https://github.com/namrufretep/islands/actions/runs/47002942489): all 61 outgoing nonces of the specified creator wallet in Base blocks 64032122–65328121 checked; no direct contract creation. This does not cover other wallets, internal factory deployments, pending transactions or other periods. The obsolete creation page is now static and blocked on the launch branch; historical owner approval remains archived only.

Latest reproducible review: https://github.com/namrufretep/islands/actions/runs/47003996902 ; PR merge source ad5fd70c84ba8e059e05b641d982b7d65cc79be7. Final creation data SHA-256 `8263e38a1d27ec99a0a365cfdaab7f8b0ab517770aa2d8e071093aa8b203fceb` (unchanged); manifest SHA-256 `b241ee4e74f61fae935ea621a4c1e8d931e0855bc01d6f77607a6ac372e273fb`. Base chain 8453, creator as verifier, zero ETH transaction value, no KEY approval; gas estimate 6263089 units. Both RPCs agreed on simulated runtime at block 65330873. This is not a fee quote or deployment approval. Latest contract and fork checks passed; Slither and independent engine workflows remain red. Independent review, exact owner approval, current wallet/pending-state check and verification of any actual creation remain required. No financial operation or payment release performed.
