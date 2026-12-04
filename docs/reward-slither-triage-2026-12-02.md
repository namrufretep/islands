# Reward launch Slither triage — 2026-12-02

Status: preliminary implementation-side assessment only. NOT independent approval, an audit, or authorization to deploy.

## Evidence
- [Scoped Slither run](https://github.com/namrufretep/islands/actions/runs/46852696961), job 143361215806, artifact 15589234824: 36 transitive Solidity files, 1 High and 13 Medium in candidate import closure, zero unattributed, 1 High and 4 Medium outside. Full repository gate and separate scope gate both remain failing. Scope is source-file import closure, not proof of runtime reachability.
- [Reproducible build and two-RPC simulation](https://github.com/namrufretep/islands/actions/runs/46852697216): source 4c1882ec4ed5ded21e95ded0f7d76507a0d9c042, creation SHA-256 8263e38a1d27ec99a0a365cfdaab7f8b0ab517770aa2d8e071093aa8b203fceb, manifest SHA-256 a73d3b3f9c4cb47f0f5754f919fa759c39df04633d82c715f6e38f85cd6f5a40. Review artifact is unsigned and not approved.
- [Contract tests](https://github.com/namrufretep/islands/actions/runs/46852697040), [local Base fork](https://github.com/namrufretep/islands/actions/runs/46852696964), [web app](https://github.com/namrufretep/islands/actions/runs/46852697504), [independent engine checks](https://github.com/namrufretep/islands/actions/runs/46852697203). The latter workflow is failing; no full symbolic proof asserted.

## Scoped findings

| Count / severity | Detector and location | Preliminary assessment and remaining work |
| --- | --- | --- |
| 1 High | incorrect-exp, OpenZeppelin Math.mulDiv line 205 | The XOR is deliberately the seed of the inverse modulo 16 of an odd denominator, NOT an intended exponent. Newton iteration doubles correct bits through 256. Likely detector false positive. Verify exact dependency revision and implementation independently; do not edit the XOR. |
| 8 Medium | divide-before-multiply, OpenZeppelin Math.mulDiv lines 190–220 | Exact factor-of-two reduction and modular inversion are deliberate in the full precision algorithm. Not ordinary truncating division. Verify full-width rounding, dependency identity and relevant call sites. |
| 1 Medium | divide-before-multiply, OpenZeppelin Math.invMod lines 265–274 | Euclidean quotient and remainder recurrence deliberately use floor division. Source-file scope includes the library even if a particular method is not called. Independent review to establish reachability; no claim of exclusion from compiled bytecode. |
| 1 Medium | unused-return, OpenZeppelin SignatureChecker line 24 | ECDSA.tryRecover returns recovered address, error enum and error argument. The first two are checked; the third carries diagnostic information. Likely intentional. Confirm malformed signature rejection and ERC1271 behavior; review configured signer trust. |
| 2 Medium | incorrect-equality, IslandsRewardCore._payExact lines 99–100 | Exact before/after recipient credit and payer debit prevent short payment and overcharge. They are NOT absolute target-balance checks. Preserve atomic revert; evaluate unusual token behavior, callbacks, upgrades/admin control, overlapping addresses and all payment routes. |
| 1 Medium | incorrect-equality, IslandsRewardPool.claim line 73 | Exact pool debit and claimant credit protect reward liabilities. Claim state changes precede transfer, nonReentrant is applied, mismatch reverts the entire claim. Review liveness for nonstandard token behavior and liabilities. |

Outside candidate: 1 High arbitrary-send-erc20 in old IslandsMarket; 4 Medium exact comparisons in old IslandsCore and IslandsMarketEscrow. Neither marketplace is part of deployment. Keep full gate and do not deploy either marketplace.

Dependency source reviewed: [Math.sol v5.2.0](https://github.com/OpenZeppelin/openzeppelin-contracts/blob/v5.2.0/contracts/utils/math/Math.sol), [SignatureChecker.sol v5.2.0](https://github.com/OpenZeppelin/openzeppelin-contracts/blob/v5.2.0/contracts/utils/cryptography/SignatureChecker.sol). Exact checked-out dependency Git identities remain in candidate artifact; this document does not assert independent verification of those identities.

## Existing regression coverage
- Direct: testPreexistingBalancesDoNotBlockExactMint, testSenderTaxCannotOverchargeSignedBuyer, testTaxedTokenCannotUnderpayCreator, testReceiverFailureRollsBackPaymentNonceAndOffer, testSignedDiscountPaysExactlyAndDeliversNFT, testSelfReportedStakeIsRejected, testVerifierRotationAndDisableInvalidateQuote, testQuoteCannotBeUsedOnDifferentContractOrChain.
- Pool: testTaxedRewardClaimRetainsEntireEntitlement, testSenderTaxRewardClaimCannotConsumeOthersPrizes, testFuzzContributionFullWidth, testContributionBoundaries, testExactRoundAndClaim, testEmptySlotsCarryForward, testInvalidPurchasesAndRankings.
- Local Base fork uses actual KEY runtime and synthetic balances for the 85/15 mint and complete 100-purchase round / five claims; no real payment or deployed collection verification. Oracle callback and production staking path remain unverified.

## Required decision
No findings waived, no code or release flags changed. Reviewer must assess every High/Medium and relevant Low/Informational finding, confirm scope and dependency identity, assess KEY and Pyth dependencies and operational risks, and distinguish closed creation from paid launch. Prior review of old contract does not authorize this candidate. Independent assessment, exact owner approval, wallet warning resolution, live deployment verification and paid activation gates remain open. See [review request](https://github.com/namrufretep/islands/issues/4).

## 3 December — targeted implementation-side verification
Re-read the exact first-party reward contracts and all three balance-delta sites. The receiver credit and sender debit equality checks are intentional atomic settlement invariants, not fixed-balance conditions. No production Solidity, dependency, detector setting or release gate changed. Added tests for second-leg failure rollback, unsolicited pool/winner balances, maximum-width round allocation versus independent quotient/remainder calculation, malformed signatures and ERC-1271 exact digest/signature binding, wrong magic and verifier revert. Test results are pending at commit time. The old marketplace high finding remains outside the launch scope and is not waived. The mathematical analysis is preliminary internal review, not independent disposition or audit. Existing Halmos timeout remains a limitation. Do not interpret these tests as resolving every warning or approving deployment.
