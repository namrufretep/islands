# Automated security triage — 2026-12-01

Status: INTERNAL PRE-REVIEW ONLY. No deployment approval or independent audit.

## Slither run 46597668646

Source: 57577e6108a786d1e6f58dfd1238e5c0f0d9850a.
[Original report and logs](https://github.com/namrufretep/islands/actions/runs/46597668646).
43 contracts / 102 detectors: 1 high, 2 medium, 10 low, 9 informational. Extended Foundry fuzz tests passed (4096 cases per property). Regular contract tests passed at the same commit.

- High / arbitrary-send-erc20: IslandsMarket.acceptSwap, maker pays a fixed fee via transferFrom. The maker creates the stored offer personally, binds the taker and tokens, can cancel, and must grant ERC20 and NFT allowances. Acceptance verifies both current owners and the taker; deletion precedes transfers; transaction failure rolls back fees and NFTs. This is a plausible consent-based false positive, NOT an independent clearance. Added regression tests for unrelated callers, cancellation, and revoked allowance. Stale offers could revive on reacquisition of both NFTs before the deadline, so review offer lifecycle before using this separate draft marketplace. Do not include marketplace deployment or approvals in the initial collection launch; no production marketplace approval was granted.
- Medium / incorrect-equality (two): IslandsCore._payExact intentionally requires the exact before/after balance delta for both payer and payee. This rejects fee-on-transfer, unexpected debits, and incomplete payout. It does not compare the absolute balance to a fixed target; a prior unsolicited transfer alone cannot bypass the delta check. Existing tests cover taxed tokens; live KEY behavior and external token control still require review. Do not relax these assertions to obtain a green scan.
- Low / missing-zero-check: zero discountVerifier is intentional emergency discount disable; verifier version increments, invalidating prior quotes. Existing regression test covers this.
- Low / reentrancy-benign: sequence mapping is necessarily stored after the oracle returns a sequence. Request path is nonReentrant; callback authenticates the configured provider and source. A synchronous callback before the sequence mapping is set would be ignored; actual asynchronous Pyth behavior and recovery must be verified with a genuine callback. Do not dismiss the liveness risk.
- Low / timestamp: expiry checks for quotes, offers and draw queue use block.timestamp. Review boundary/ordering assumptions and provider behavior. The timestamp is not the random source.
- Informational: naming and numeric literals. No security approval based on severity alone.

## New coverage

- Stateful Foundry harness, two funded users, four editions (three random-eligible and one direct-only), mock entropy: requests, fulfillment, FIFO allocation, timeout, refund, claim, direct mint. Independently checks escrow liabilities and conserved KEY, delivery count, pool uniqueness and cross-region membership. Configured 256 sequences of 64 steps per invariant. Mock scope excludes real token/provider, live signer and external transfers; reverts in handler actions are tolerated as expected on unavailable operations. Review actual successful action counts and CI logs before drawing conclusions.
- Halmos 0.3.3 and Echidna v2.4.0: independent engines for actual fee-library assertions (all tier thresholds, monotonicity and royalty rounding/conservation). Not whole-contract symbolic verification. Both new workflows need successful reports; missing/failed runs are not passes. Mythril was not installed; Halmos selected as symbolic alternative. Aderyn was not installed (retired/unsupported per earlier review). No paid service.
- Production Solidity sources, compiler settings, candidate bytecode, artwork and release gates are unchanged.

## Release decision

NO-GO for paid mint while independent review, genuine Pyth callback/recovery, owner approval, deployment/runtime verification and production configuration remain outstanding. Automated results and this internal triage do not substitute for independent review. Keep collection deployment gated; no transactions are signed or broadcast here. See launch-plan.md, audit-handoff.md and audit-candidate.json.
