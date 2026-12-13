# USDC reopening review — 2026-12-13
Production commit d1d19b373133524b876fd3f978386ba2d5b58d30. No production changes in this diagnostic branch.
Existing Slither full/reward candidate gate remains failed; no external audit or deployment approval.
Source review of the deployed flexible contracts:
- Math.mulDiv: OpenZeppelin 5.2.0 uses bitwise XOR in the modular inverse seed (3*denominator)^2 intentionally, and divides out powers of two before Newton inverse multiplication. Do not replace with exponentiation or reorder operations. The detector flags the shared dependency, not a newly introduced USDC code change.
- IslandsFlexibleCore._payExact and IslandsFlexibleRewardPool.claim: exact before/after balance deltas are deliberate; inexact/fee-on-transfer tokens revert atomically. USDC pause/blacklist/upgrade risks remain; the browser pins proxy and implementation for new purchases. The onchain contract does not enforce that implementation pin.
- setDiscountVerifier zero is intentional; owner-only switch invalidates old quotes. Zero was verified in shared block 69800641.
- Previous reward-candidate scope was not the actual flexible deployment. New diagnostics retain all findings in the actual collection and reward-pool transitive scopes including unattributed findings. Results still require review.
- Historical fork passed USDC payments/refunds/legacy claim; new post-cutover fork uses actual configured block 69800641 and checks closed gate, local reopening, USDC settlement, refund and synthetic callback claim. No real transactions or real oracle callback.
- Do not reopen on the basis of pending jobs or a successful build alone. Confirm current live state and gallery, review scoped results, and obtain owner approval for real mint test.
