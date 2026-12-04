# Shared inventory release policy (2 December)

All 1,008 prepared editions are intended to be available in Discovery, their own Expedition region and Destination simultaneously. No direct-only reservations. Each edition has a distinct canonical token ID; both orientations of one island use the same exact region label. This is a review-only plan, not transaction authorization.

For each edition: registerEdition, setEditionRegion, setRandomEligibility(true), setMintOffer at 750000 KEY, in this order while both mint flags remain off. Each registration and configuration call is owner-only. The earlier 42-batch estimate covered registration alone, not these three additional calls per edition; actual gas and wallet capability remain unverified. No contract change is proposed.

Before activation, independently verify exact membership of every token in the global and correct regional pool, direct offer, image hash, metadata URI, unminted state, and pool counts at two pinned RPCs. Do not rely on counts alone. Reject any missing, duplicated, miscategorized or direct-only slot. During pending Discovery draws, all shared direct purchases are blocked; regional pending draws block their own region only. Allocated random editions are reserved until delivery. Once a mint succeeds, the slot is no longer available via any mode.

No mainnet execution, listing, enabling mint, or automatic wallet upgrade is authorized by this plan.
