# ISLANDS random mint inventory / Pyth Entropy v2 candidate

Each geographic ID has two canonical ERC-721 slots: North = 2*ID-1, South = 2*ID. Registration binds metadata URI and image hash. Assign the region before releasing an offer; release adds the slot to the global and regional pools. Direct settlement, owner issuance and random allocation remove the slot from both pools. Allocated slots are reserved until delivery. Already minted slots cannot be relisted. Existing artworks and royalties are unchanged.

Pyth supplies randomness only. Official Base Entropy address: https://docs.pyth.network/entropy/chainlist. Verify deployed ABI, provider and current fee on Base. The buyer pays the live native fee separately from KEY escrow. No subscription.

## Candidate protections
- Up to 16 simultaneous paid requests, one unresolved draw per payer; 60-second admission window per queue batch. Conservative capacity check reserves enough slots even if earlier draws overlap.
- Authenticate source, provider and sequence. Callback records exactly one timely random word; it performs no transfers or allocation. Out-of-order callbacks are stored, but allocation is FIFO and permissionless.
- Fixed 1-hour expiration measured from each request. At the deadline a draw without a recorded word can be expired by anyone; late callbacks are ignored. A timely word is never cancellable. Refund credit is separate from queue progress and can only be withdrawn by the original payer. Escrow accounting includes pending draws, claims and refund credits. ETH oracle fee and gas are not refunded.
- Pool membership is protected while relevant draws are pending. A regional-only queue allows direct mints and releases outside the affected region. A global pending draw freezes shared inventory mutation until the queue resolves or expires. Other requests can be accepted during the bounded admission window. Claims and refunds remain usable while minting is paused.
- Retry the SAME request via Pyth's revealWithCallback if the callback fails; do not generate a replacement request. https://docs.pyth.network/entropy/debug-callback-failures
- No discretionary buyer/admin cancellation, no reroll after a recorded result, no administrator escrow sweep.

## Remaining launch blockers
A stuck FIFO head can delay later allocations until its deadline; a pending global draw temporarily blocks direct purchases and pool releases. Capacity checks are intentionally conservative. This is bounded concurrency, not fully independent inventory. Pyth/provider or sequencer withholding and a revealed-but-not-recorded result near the deadline still create selective-abort risk. The timeout policy does not prove a provider failed to reveal; review independently before production. A permissionless keeper/UI for allocate/expire/claim and same-request recovery is still required. Test actual Base Pyth calls, staking verifier, bytecode size and adversarial behavior before enabling production. The Chainlink candidate remains available in commit 2311c7e437ad90357f48bb007b3ce61c090b7baf.
