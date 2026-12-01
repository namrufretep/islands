# Reward launch candidate — review only

The old closed-deployment approval does not authorize this candidate. Do not send a creation transaction, configure inventory, approve KEY or enable public mint on the basis of this document.

## Reproduce
Run the Reward candidate review artifacts GitHub workflow. It compiles Solidity 0.8.24 with optimizer runs 1 and via IR, records actual dependency Git commits, source hashes and both contracts' ABI, bytecode templates, immutable references and sizes. A clean rebuild must match. Artifacts stay in CI; the public legacy deployment pages are untouched. The constructor requires an independent ranking verifier address; unsigned templates are not final creation data, and runtime template hashes are not deployed runtime hashes.

## Verified baseline 0fb79c986d6052fb486e0f493d0fe1952b33b143
- 136 unit/integration tests passed, 4 fork tests skipped in the regular job.
- Separate reward local Base fork: 2 passed, 0 skipped (actual KEY 85/15 mint transfer and actual Pyth request/refund); no broadcast.
- 145 app tests and build passed; wishlist SQL tests passed.
- Seven fuzz properties at 4096 runs each passed; Echidna passed.
- Slither remains red: 1 High in old draft marketplace, 7 Medium exact balance comparisons across old/new contracts. Halmos royalty symbolic test timed out. Independent security review is still absent.

## Required before closed creation
1. Establish whether the old creation was ever signed; reconcile any ambiguous submission using wallet history and receipt. Do not duplicate deployment.
2. Select an independently operated ranking verifier, with operational recovery and published evidence process. Confirm identity, creator exclusions and key custody; do not share private keys in chat.
3. Review both reward contracts and all relevant source/build inputs; resolve or explicitly independently assess findings. Trading and swapping remain disabled, neither market is part of the deployment.
4. Bind the actual constructor verifier to the exact reviewed creation template; compute final creation data hash, verify reproducibility and explicit owner approval for this specific candidate. Do not reuse the previous approval.
5. On explicit approval only: one Base 8453 zero-value creation transaction (gas only). No KEY approval. Confirm receipt and reconcile any uncertain submission before retrying.

## After creation, before payment
Verify collection and pool actual runtime bytecode including immutables through independent RPCs; verify owner, creator, KEY, royalty recipient, pool linkage, ranking verifier, 100-purchase round and 15% contribution, both mint flags false, unset discount verifier and entropy, zero issuedCount, paidPurchases, liabilities and escrow. Publish exact verified addresses/hashes. Configure only reviewed inventory, oracle and discount signer. Validate shared wishlist in staging, then conduct separately authorized limited paid test and independent activation review. No public checkout before the release gate and verified configuration. Trading and swapping stay disabled.
