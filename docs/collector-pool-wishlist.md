# Launch addition: Collector reward pool and island wishlist

## Owner-requested requirements (2026-12-01)
- 85% of each paid primary sale to the creator; 15% to a segregated collector reward pool.
- At each milestone of 100 purchased islands, allocate the accumulated pool to the top five: 60%, 25%, 10%, 3%, 2%.
- Creator wallet must be visible but unranked and must not receive rewards from the pool.
- Add a list of requested islands.

## Proposed defaults, not yet approved
- Use the collector (most distinct islands owned) leaderboard for payouts, not the island CHEERS or trade rankings. Those rank artworks rather than persons; retain artworks independent of creator ownership.
- For counting milestones, count each successfully completed paid NFT edition mint once (North and South are separate editions), including direct, blind and regional; do not count gifts, admin issue, pending draws, refunds, secondary sales or swaps. Confirm whether owner instead wants one count per distinct geographic island.
- Calculate each contribution from actual net price paid after staking discount, using KEY atomic units, rounding down the pool contribution and assigning the remainder to creator.
- Rank at the milestone using finalized on-chain ownership; lifetime holdings, with distinct island count descending, edition count descending, then a deterministic address tie-break. Display shared visual ranks separately; payout order must have exactly one address per slot. Confirm lifetime vs round-only scoring and tie-break rules before enabling payments.
- If fewer than five eligible wallets exist, reserve unpaid slots and dust for the next round (not creator); this policy must be approved before paid activation. Exclude all verified creator-controlled wallets; currently only configured CREATOR_ADDRESS is known.
- Transparent claimable balances instead of external transfers to winners during a mint; each round can be finalized once, each allocation claimed once. No admin withdrawal of accrued obligations. Do not mix escrowed pending random mint amounts, refund liabilities or prize reserves. Independently validate finalized ownership and eligibility; avoid trusting an editable frontend or unrestricted admin input.
- Add visible round progress (paid editions / 100), exact KEY balance, rules, snapshot block, winner/claim history. No simulated amounts labeled real.
- Wishlist: public island requests, including not-yet-rendered islands; search canonical index first, deduplicate geographic identity/aliases, signed wallet-bound submissions, one active vote per wallet/island, vote withdrawal and moderation of free text. Sort by unique wallet votes, display artwork readiness; no obligation to reserve or mint. Separate paid reservations remain unchanged. Shared storage and server-side validation required; local-only wishes are not a public wishlist.

## Contract / security boundary
Current IslandsCore/IslandsLaunch pay 100% primary proceeds to the existing payout address. Random settlement also needs a separate review of escrow release. This is a material new financial feature: do not patch the pinned creation bytecode or silently change the already approved deployment. Verify whether the closed candidate was actually deployed, then design a new compatible deployment if necessary. A new candidate needs compile, bytecode/size check, unit/fuzz/invariant tests, Base fork tests, payment and refund liability reconciliation, deployment review and explicit paid activation. Previous security findings remain open. No rewards or wishlist are activated by this document.

## Acceptance tests
- Direct discounted and undiscounted settlement, random allocation/claim, failed and expired draws; 99/100/101 and 199/200/201 counts; no double counting or rounding loss.
- Creator never ranked or paid; ties and fewer than five eligible wallets; snapshot ownership changes; repeated claims and finalization; transfer failures and reentrancy; escrow and prize solvency.
- Wishlist authenticated submissions, duplicate votes/aliases, concurrent writes, rate limiting, vote withdrawal, persistence across wallets/devices and moderation.
