# ISLANDS owner-operated release — draft, 2026-12-04
External audit declined by owner in chat. This is not an external audit, a technical safety guarantee, nor explicit permission to enable public payments. No launch switch, Vercel deployment or Solidity change accompanies this draft.

## Evidence at the finalized Base snapshot
Closed checkout run 47368149354, job 145163487575: receipt block 66028174 finalized on both RPCs; common snapshot 66037533; signer 0x74276eeeb92f1bc63f3ae7289e4041c61ba781b4, version 2; 1008 canonical offers, twelve regions and 18 price tiers checked; three browser paths and six unsigned calls correctly refused while closed. Focused contract test job 145106624830 and web tests passed. Fork job 145106623579 failed on historical RPC block-not-found, not evidence of payment success.

## All 13 scoped detector findings, preliminary internal disposition
Source: unfiltered Slither log, job 145106624035, candidate source 5c5799b8464bf0fd5e0c9474e0004c10a812ccb6. Do not suppress findings or change the analyzer gate.
1. High incorrect-exp Math.mulDiv line 205: XOR seed for modular inverse of an odd denominator, intentional, not exponentiation. The seed satisfies a*seed = 1 mod 16 for every odd residue mod 16.
2. Medium divide-before-multiply Math.mulDiv line 190 -> 205: exact power-of-two factor removal before inverse seed.
3. Medium line 190 -> 209: Newton-Raphson modular inverse, first doubling step.
4. Medium line 190 -> 210: second doubling step.
5. Medium line 190 -> 211: third doubling step.
6. Medium line 190 -> 212: fourth doubling step.
7. Medium line 190 -> 213: fifth doubling step.
8. Medium line 190 -> 214: sixth doubling step.
9. Medium line 193 -> 220: exact division and high-word recombination before modular multiplication. The preceding remainder subtraction makes the 512-bit product divisible by the denominator.
10. Medium Math.invMod lines 265 -> 267–274: Euclidean integer quotient followed by subtraction of quotient times divisor, intended remainder update. Not a monetary rounding calculation. Reachability in the compiled artifact not independently established.
11. Medium IslandsFlexibleCore._payExact line 92: equality of balance deltas after transfer intentionally prevents fee-on-transfer/short/extra debit; preexisting transfers do not invalidate exact deltas. Real token behavior and upgrade risk remain relevant.
12. Medium IslandsFlexibleRewardPool.claim line 113: equality of pool debit and winner credit intentionally protects liabilities. State change is before transfer and nonReentrant; revert rolls back both. Nonstandard token can deny claim.
13. Medium SignatureChecker line 24: third ECDSA.tryRecover result is diagnostic error argument; recovered address and recovery error are used. A nonzero production EOA signer is pinned. ERC1271/upgrade scenarios require separate assessment.
These are reasoned internal interpretations, not a fully independent source audit. Math routines are pinned OpenZeppelin 5.2.0. No production bytecode changed. The new fork rehearsal must pass before classifying settlement tests as successful. Original symbolic royalty assertion timed out; separate arithmetic model and fuzz results are supplemental, not a formal proof.

## Owner-operated release decision
Retain the existing reviewed:false values and all six false switches until the technical evidence is complete. Do not label this an independent review. Future release code should distinguish owner-operated authorization from external approval, bind it to exact deployed addresses/runtime and source hashes, signer, KEY asset, checked release commit and current evidence, and require separate explicit authorization of a controlled paid test and public opening. Owner acceptance of absence of an audit is recorded; explicit acceptance of identified residual risks and actual public opening is not yet recorded.
Remaining: new pinned-fork results; real asynchronous Pyth callback and recovery; BaseFriend index completeness and proxy upgrade authority; Blockaid warning; real customer mint and recovery; safe integration of divergent main and candidate; Vercel build and production endpoint verification. Marketplace, swaps and additional currencies remain disabled.

## Production fork result — 4 December
Run 47377723856, job 145197152493, source 8b993a4b7234c1b002f990b96cc044b8d28e9a5a: Foundry reports five passed, zero failed, zero skipped on exact pinned production runtime and real KEY/Pyth code at block 66037533. Destination, local synthetic signer 25% discount and replay rejection, Discovery request/refund, Expedition request/local impersonated callback/allocation/claim, 100 purchases and five synthetic ranking claims all passed. The job exited 1 solely because the summary grep expected commas rather than semicolons. Corrected the grep without changing the test criteria or Solidity. This is fork-only evidence; actual production signer quote, real oracle delivery and public live mint are not established. No independent audit, no deployment, no gate activation.

## Read-only owner mode
Corrected fork run 47378830456 passed. Added separately named `owner-operated-read-only` browser config, bound to verified runtime, KEY only, and the two evidence run IDs. It explicitly requires externalAudit:false, reviewed:false, both transaction and recovery switches false, security approved false, old checkout disabled, live release mode and review enabled. No public checkout, no quote signing, no wallet prompt in the checkout review. The old independently approved path is unchanged. Current Vercel configuration remains closed and unmodified. Later set the browser deployment JSON ownerAuthorization to {mode:'owner-operated-v1',stage:'read-only',externalAudit:false,evidence:'closed-47368149354/fork-47378830456'} and enable review only after candidate integration and build verification. This stage is not approval of any real payment. Public owner authorization remains a separate future decision and implementation.
