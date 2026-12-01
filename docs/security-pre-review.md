# ISLANDS security pre-review — 2026-12-01

## Scope and status

Internal code review by the implementation assistant, NOT an independent audit. Reviewed source at dee6855a00580335dcc763a22732a1c697bd9cb0: IslandsLaunch.sol, IslandsCore.sol, IslandsFees.sol, checkout, staking verifier, deployment verification and existing Solidity tests. Pinned contract creation source d3f14ca471553aeb29facad807a073b58b3cce29; creation Keccak-256 0x818ef0022f35bbbd10b570f98b0c1e6139a1b1894fd88e612ee3122c4d76d65a. No Solidity source or artwork changes in this patch. No production transaction or owner release.

## Reviewed properties

- Constructor checks Base chain ID, fixes creator as owner and primary proceeds recipient and separate 10% ERC-2981 royalty receiver. No paid mint mode enabled initially. Owner can nevertheless register/issue NFTs and change collection URI; owner is trusted, not permissionless. ERC-2981 does not enforce marketplace royalties.
- Canonical north/south IDs and registration validation; no hardcoded launch cap. Atomic direct mint settlement validates exact debit and credit before safe mint; failed NFT delivery reverts transaction. Both signed and full-price paths use the same settlement. EIP-712 domain, payer, nonce, version, expiry and metadata/region constraints inspected.
- Random draw escrow, one pending draw per payer, global/regional inventory locking, FIFO allocation, no duplicate allocation, authenticated Pyth callback and bound claim/refund paths inspected. Tests cover reversed callback order, timeout, failed recipient, replay/recovery and two-draw escrow fuzzing. Actual asynchronous provider callback still untested on live network.
- Checkout verifies deployed runtime hash, creator, KEY and proceeds address. Public deployment review is read-only. Closed deployment page is locked pending independent review and owner release. Browser lock is not a cross-device or on-chain guarantee.

## Findings and changes

1. Checkout duplicate submission risk (medium, user funds/UX): previous transaction hash was persisted only after wallet returned. Transport failure can occur after broadcast. Persist an unresolved marker BEFORE wallet call; preserve it on ambiguous error; clear on explicit user rejection or confirmed receipt only. Regression test added. Unknown submissions need manual reconciliation before clearing storage; do not retry blindly. Browser-local protection only.
2. Quote target identity (medium, defense in depth): server previously checked creator/KEY/verifier but did not check runtime bytecode. Require actual verified collection runtime keccak hash in server config, compare on both RPCs at stake snapshot before signing. Fail closed on missing/mismatch. Regression test added. Signing remains disabled absent full production config.

## Residual risks / release requirements

- Independent reviewer must examine exact source, dependencies, deployed bytecode, privileged owner issuance, transfer and renounce ownership, signer custody and compromise, KEY token external control/upgrade/transfer semantics, and Pyth provider trust. No independent review is represented as completed.
- Owner is a single privileged account with unrestricted registered-edition issuance; owner transfer is one-step and renunciation can permanently remove administrative access. Consider separately approved multisig/two-step ownership or document acceptance. Do not silently change agreed ownership.
- Artwork image SHA-256 is recorded, but HTTPS metadata and images remain externally mutable and availability depends on hosting. Verify and preserve content; do not represent them as immutable on-chain images.
- Pyth outage, failed recovery, provider withholding and FIFO blockage can delay/refund/lock draws. Native oracle fee not refunded by ISLANDS. KEY transfer restrictions may freeze escrow. No live asynchronous callback or operational recovery drill yet.
- BaseFriend market index completeness unproven; pinned market/proxy and two RPC consensus reduce but do not remove trust in off-chain enumeration and signer. Signer endpoint rate limiting and restricted custody required.
- Before enabling paid mint: verify creation receipt/runtime/initial state against two RPCs, publish explorer verification, approve inventory and regions, configure and test staking/Pyth, run genuine test mints, reconcile ownership and marketplace listing. No public release authorized.

## Decision

Keep deployment gate blocked until external independent review of the exact candidate and explicit owner release. Automated tests and this internal review do not replace independent audit. All artwork remains frozen.
