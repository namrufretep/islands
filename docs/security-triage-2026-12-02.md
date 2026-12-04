# Security triage — 2026-12-02

Reviewed source c9db6614badcb421b43e082824cc0162846b2477 and Actions jobs 143106876674 (Slither), 143106875589 (Halmos), 143106876421 (Foundry fuzz), 143106876045 (Echidna). This is preliminary internal triage, NOT an independent audit or approval.

| Finding | Preliminary disposition |
|---|---|
| High: IslandsMarket.acceptSwap arbitrary-send-erc20 | Legacy draft pulls a maker fee at acceptance. Do not deploy or enable this contract. The separate IslandsMarketEscrow candidate pulls the maker fee only on maker-initiated offer creation and pays from escrow on acceptance. That candidate is also excluded from launch and needs separate review. |
| Medium: IslandsCore._payExact (recipient and payer, 2) | Legacy code deliberately compares before/after balances to reject short receipts and extra debits. Not a fixed absolute balance equality; unsolicited transfers before a transaction do not prevent an otherwise valid exact payment. Keep the checks; nonstandard/reentrant/upgradeable token behavior can still cause reverts. |
| Medium: IslandsRewardCore._payExact (recipient and payer, 2) | Same policy for new reward candidate, used for mint settlement, pool contribution and escrow flows. Require pinned KEY identity and independent review of token behavior and all call sites; do not loosen these checks to silence Slither. |
| Medium: IslandsMarketEscrow._pull and _push (2) | Exact delta checks intentionally reject unexpected transfer amounts. Marketplace excluded from launch. Separate review must cover liabilities, cancellations, unsolicited transfers and unusual token behavior. |
| Medium: IslandsRewardPool.claim (1) | Exact debit from pool and exact credit to winner intentionally reject incomplete reward delivery. Review the fixed KEY token behavior, claim ordering and liabilities; keep the exact delta checks. |
| Low: missing-zero-check | Both legacy and reward launch setDiscountVerifier intentionally allow zero to disable discounts and increment verifierVersion to invalidate existing quotes; retain ability to disable. Reviewer must verify authorization and quote rejection when disabled. |

The combined scan reports seven medium findings, all from incorrect-equality, and the zero-check findings are low severity. No findings are suppressed and no gate is bypassed. Low/informational findings, especially callback sequencing, require separate review. Existing archived candidate bytecode is unchanged.

Halmos: discount tiers and monotonicity passed, full uint256 royalty assertion timed out at 180 seconds. Increase assertion timeout to 600 seconds without changing the property, contract or pass criteria. A timeout is not a proof or a counterexample. Echidna and extended Foundry fuzz passed; they do not substitute for the missing symbolic result.

Release remains blocked for payments, reward approval, and marketplace until the candidate identity, live dependencies, and review are complete. MetaMask risk warning is independently unresolved; do not advise users to override it.

## Follow-up
The 600-second Halmos run (46781804162) again timed out on checkRoyalty. Both discount properties passed; Echidna and extended Foundry fuzz passed. Do not claim symbolic proof or remove the check. Slither remains blocked. No contract or payment gate change.

## Supplemental arithmetic verification
Added an independent Z3 integer-model job for royalty rounding, the 15% contribution, all six possible eligible-winner counts, and full-ranking rounding residue. The model assumes the mathematical division formulas; it is not EVM execution verification or proof of the OpenZeppelin Math.mulDiv implementation. Added full uint256 fuzz and explicit boundary tests against the actual fee library and reward pool contribution. Original Halmos property, required pass checks, timeout, Slither gate and contract sources remain unchanged. No deployment approval.

Z3 supplemental job 143135296021 passed all nine integer-model checks. Added a 100-paid-edition local Base-fork test using real KEY runtime and synthetic balances, with both orientations of 50 islands, a free creator edition, round closure, finality delay, all five claims and zero residual liabilities. The ranking is supplied by the test creator, not independently reconstructed in this test. Requires three passing fork tests and no skips. No network transactions broadcast; no production deployment authorized.

Local Base fork run 46786275196 passed 3/3 tests, including the complete 100-mint round and five claims. Added historical RPC fixture for the ranking pipeline: same-block post-mint transfers, later-block rejection, gifts, creator exclusion, deterministic ties and mismatched snapshot hashes/owners. Server rejects closing-block logs with mismatched block hash; browser rejects logs outside the deployment-to-close range. Fixture uses mocked RPCs, not an actual deployed collection; independent review and live archival RPC verification are still required.

Ranking and snapshot regression tests passed in web run 46786783443; local Base fork remained green (46786783499). Added end-to-end mocked historical RPC evidence -> pinned test policy -> independent recomputation -> unsigned finalize calldata -> browser validation, including tampered allocation and RPC disagreement rejection. The synthetic policy is not a real approval. Browser invalidates a reviewed approval on any wallet-change event, even switching away and back. No live wallet signing or deployed collection verification in this test. Slither remains red; production payment gates remain closed.

## 3 December — alternate full-width Halmos solver strategy
Added a separate cvc5 int-blasting job (sum encoding, exact bit-vector-to-integer translation by cvc5 itself). The original checkRoyalty assertion, all 256-bit inputs, Solidity source and existing Halmos/Slither gates are unchanged. Before executing the original Halmos property, the new job requires an UNSAT and a SAT control query over 256-bit unsigned division; the latter ensures a real rounding-residue counterexample remains detectable. Solver version is recorded; no custom axiom, narrowed range or assumed desired result. A failure, unsupported option or timeout is not a pass. At commit time results are pending. Even a successful check is evidence for royalty arithmetic only, not a whole-contract audit or release approval.
