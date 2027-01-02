# USDC reservation candidate

Payment controls default to off. The preview changes only local display state. Review the escrow, financial terms and publishing procedure before activation. This version has no independent audit.

## Opening inventory

- Only Base chain 8453, canonical USDC and the existing ISLANDS collection are supported. Verify current owner, deployed implementation, token decimals and runtime hashes. No collection ownership change or operator approval is needed.
- The creator selects an unillustrated GeoNames record and an unused canonical island number above 529. Check aliases, coordinates, artwork inventory and scheduled batches. Record that mapping in the release manifest. The escrow enforces a unique mapping within itself but cannot authenticate geographic data or stop the collection owner from listing an incorrect token.
- Simulate open(geoId,islandId) as creator, then sign only after verifying both IDs. This opens both variants for 30 days before publication. A missed deadline allows anyone to expire each unpublished lot and the payer to withdraw its entire bid. Mappings cannot be recycled. Bidding is in whole US cents with a minimum starting bid of 21 cents and a minimum raise of 5 cents.
- Deployment and opening require separate approvals. Verify source and deployed bytecode before setting VITE_ISLANDS_RESERVATIONS_ADDRESS and VITE_ISLANDS_RESERVATIONS_RUNTIME (keccak256 of deployed runtime) and rebuilding. Test on a private Base fork first. Keep both unset for the public preview.

## Publication checklist

1. Close paid and random mint and drain pending draws. Verify the collection, the GeoNames assignment, North token 2n−1 and South token 2n, both image digests, metadata and public image availability. Do not register close to expiry.
2. Use registerIslandBatch only for entirely unmapped pairs. For every auction-linked pair, even one without any current bids, call registerEdition separately for each side. Check both confirmed receipts and read the hashes back. Keep the switches closed. A first bid can arrive up to registration. After registration a funded lot can still receive higher bids.
3. Re-read both lots and the geographic mapping at a common block. Stop on any mismatch, expiry, closed lot or stale state. For a registered, unfunded side only, setEditionRegion, setRandomEligibility(true) and setMintOffer with its canonical URI, confirming and rechecking after each transaction. For each funded variant, publish its artwork and immediately use the collection owner's issue(escrow,tokenId,editionMetadataURI(n,south)) with the exact canonical URI. Never issue an unfunded variant to escrow. The receipt of the new NFT starts that variant's 3600 second clock. The contract cannot observe a web upload. Minimize the gap between public preview and issue. Each bid before expiry sets the end to block.timestamp + 3600. No bids at or after the deadline.
4. Before reopening either mint, independently confirm each reserved NFT is held by escrow, has an end time and is absent from both pools and mint offers. Confirm each unreserved variant is listed and eligible in both expected pools. Future release tooling must respect this procedure. The existing immutable collection cannot enforce this owner workflow.
5. After the clock ends, anyone can call settle(id,winner). Only the winner can substitute a compatible recipient. Settlement delivers the NFT and credits the creator without a second purchase. No automatic keeper is included. Displaced bids and proceeds are pull credits. Use withdraw() for the entire account balance. Each on-chain action costs gas. A USDC freeze may block withdrawal.

Run forge test --match-contract ReservationTest and node --test src/reservation-state.test.js. The Solidity tests use a local clone of the project collection and mock funds.

## Internal verification, 2 January 2027

This candidate remains disabled. No external audit, live USDC test or production release is implied.

- Review of commit 8a7d84a2014f11c4f10630681b6e57e01981b99f. See [static analysis](https://github.com/namrufretep/islands/actions/runs/53146022457) and [symbolic checks](https://github.com/namrufretep/islands/actions/runs/53146022612). Keep all gates enabled.
- Slither flagged the zero geoId check in open. Zero is the unused slot marker. The creator cannot assign zero, and closed slots remain occupied. Retain the check. Auction deadlines rely on Base timestamps. The last valid bid must be included strictly before the end. Inclusion time can differ from the wallet display.
- The high-severity incorrect-exp report points to OpenZeppelin Math.mulDiv. Review against the pinned upstream dependency before sign-off. The royalty solvers timed out. These checks do not prove auction safety.
- Run forge test --match-contract '^ReservationTest$' --fuzz-runs 4096. Tests include rollback on failed receipt, withdrawal balances, deadline refunds, independent clocks and a mixed release. Local mock funds cannot reproduce USDC compliance restrictions.
- Never accept funds until both auction and collection pins, live asset metadata, expiry and withdrawal paths, release simulation, owner confirmation and final receipt reconciliation have been tested end to end on a fork. Keep the existing web preview read-only.
- No automatic execution. If publication fails, bidders can recover funds after deliverBy via expire then withdraw. If a winning wallet rejects NFTs it must be able to call settle with a compatible address. A permanently inaccessible or incompatible winner can stall settlement indefinitely. Resolve this delivery policy before activation.
