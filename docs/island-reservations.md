# Island reservations

Agreed: 1,000,000 KEY initial bid; exactly 50,000 KEY increments; one active holder per island/orientation; displaced holder gets full refund; winning bid is full mint price, no additional mint fee. CHEERS later, conversion policy pending. Existing collected editions support owner offers after marketplace integration.

Implementation pending: stable geographic source IDs and scalable global registry (including river/lake islands), verified NFT ownership, escrow contract with pull refunds, production/settlement authorization, cancellation deadline, token decimals and address verification, concurrency tests, audit, deployment. No real reservations or offers until these are complete. Draft artwork is not a minted NFT. No fake owners or bids. Current index is a curated seed, not exhaustive. Staking discount policy for reservations remains unresolved.


## Compatibility review (2026-12-07)

The existing pinned Base collection and reward pool must remain unchanged. The collection's internal reservedEdition flag is only set by random mint allocation and cleared on claim; it is not a public reservation API. The owner-only registerEdition / registerIslandBatch, issue, setMintOffer and cancelMintOffer paths cannot be called by an independent escrow as if it were the owner. Do not transfer collection ownership to escrow.

A separate escrow is technically feasible as a proposed delivery-versus-payment mechanism:
- Use a canonical geographic source identifier plus orientation for each reservation before artwork/token ID exists; permanently bind it to a unique registered token ID and metadata commitment at fulfillment. Never accept names alone or arbitrary NFT contracts as identity.
- Hold exact KEY amounts in the escrow, not the creator wallet. One active highest bid; displaced bids become fully withdrawable credits, with separate accounting for active bids and refunds. Never require the old bidder to accept a transfer for a new bid to succeed.
- Once artwork exists and its canonical edition has been registered, the collection owner could issue the edition directly to the escrow without placing it in the public direct/random pool. The escrow must verify custody, collection, token ID, canonical binding and metadata before settlement.
- Transfer the NFT to the verified winning recipient and settle the winning bid atomically; a failed delivery or payment must revert the whole settlement. Do not release proceeds solely on a creator attestation. Cancellation and a bounded fulfillment deadline must provide a full KEY refund when delivery fails. Specific deadlines, recipient rules and cancellation terms remain to be agreed.
- This proposed owner-issued delivery path is not a paid mint in the existing collection: issue does not emit PaidMint or call rewardPool.recordPurchase, which is restricted to the collection. A direct mint at the current configured price is not equivalent to a variable winning bid. Do not silently classify escrow settlement as a paid mint, alter global prices per reservation, or promise its inclusion in the existing 100-artwork reward round. A separate reward policy/settlement design must be explicitly agreed and verified before enabling paid reservations.
- Verify registry identity, concurrent bids, refunds, reentrancy, duplicate settlement, wrong NFT/custody, timeouts, accounting solvency, token behavior and delivery failure, with independent review before mainnet deployment.

This is a feasibility assessment, not an implemented contract or security audit. No funds may be accepted yet.
