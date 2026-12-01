# ISLANDS — independent security review request

**Status: not deployed; no independent review completed.** This package is a request for a review, not a certificate or approval.

## Exact review target

- Repository: https://github.com/namrufretep/islands
- Immutable contract source: https://github.com/namrufretep/islands/tree/d3f14ca471553aeb29facad807a073b58b3cce29/contracts
- Successful original candidate build: https://github.com/namrufretep/islands/actions/runs/46588551363
- CI artifact: islands-mainnet-preparation (ABI, creation bytecode, runtime template, compiler immutable references, source hashes and unsigned simulation).
- Candidate identity and build settings: [audit-candidate.json](audit-candidate.json).
- Current backend/checkout fixes at 0ebe09c1bbfc1424e71ce9ef9c6e45f7b09702f5: https://github.com/namrufretep/islands/tree/0ebe09c1bbfc1424e71ce9ef9c6e45f7b09702f5
- Internal findings: [security-pre-review.md](security-pre-review.md).

The review should distinguish the exact immutable Solidity deployment candidate from the off-chain components, which may change independently. Require a reproducible build matching both the pinned SHA-256 and Keccak-256 of the creation bytecode; report any divergence before deployment.

## Scope

Base Mainnet ERC-721 collection, canonical North/South IDs with no fixed supply cap. Initial state: no minted NFTs, no inventory, paid modes disabled, no staking verifier or entropy configuration. Primary KEY proceeds go to the creator; separate ERC-2981 secondary recipient gets declared 10% royalty. Three mint modes: 250,000/500,000/750,000 KEY. Stake discounts apply to all eligible staked Creator and Club keys.

Review constructor and owner authority (free registered-edition issuance, transfer and renounce ownership), ERC-721 safety, reentrancy, exact ERC-20 settlement, quote domain/nonce/deadline/signature binding, oracle trust and recovery, FIFO allocation and overlapping pools, refund and claim liveness, integer/capacity bounds, privilege abuse, metadata availability and mutability, KEY token external control, BaseFriend source completeness/proxy changes, signer custody and API abuse, checkout and deployment replay/duplicate-submission risks. Include the real Pyth ABI and callback lifecycle. Report which findings affect closed creation versus paid activation.

## Reproduction

Check out the immutable source commit; install OpenZeppelin v5.2.0 and forge-std v1.9.6 as in the pinned workflow. Build with solc 0.8.24, optimizer runs 1, via IR. Run forge test and the Base local fork suite using ISLANDS_BASE_FORK_URL. Run scripts/export-launch-artifacts.py and scripts/check-mainnet-release.mjs with the source commit set in GITHUB_SHA. All RPC checks are read-only; no production transaction or private key is needed. Verify bytecode hashes and compare the artifact source hashes. Original CI is evidence of automated tests, not independent review.

## Requested deliverable

Written findings, severity and reproduction, exact reviewed commit and bytecode hash, explicit limitations, fixes and retest outcomes, and a conclusion on whether closed deployment is acceptable. Any change to Solidity, dependency version, compiler settings or creation code requires a new candidate and review. Public paid mint remains separately blocked until inventory, real oracle callbacks, staking and checkout configuration, live tests and ownership indexing are approved. Do not send funds or request private keys.

## Release gate

Independent reviewer identity and report reference must be recorded before release; unresolved critical/high findings must be addressed before deployment, and material residual risks must be explicitly accepted by the owner. The owner personally confirms one Base creation transaction in MetaMask. Verify receipt, initial state and runtime against two RPCs before any mint configuration. No report or owner approval is supplied by this handoff.
