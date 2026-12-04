# ISLANDS reward candidate — finding-by-finding Slither disposition, 3 December 2026

Internal technical review, not independent audit or release approval. Source: branch e192753df56a7467a1aa4c5b051e8824e3d4ac55; [unfiltered Slither log](https://github.com/namrufretep/islands/actions/runs/47048903255/job/144055511308), artifact 15692437395. 36 transitive Solidity files, 65 findings in source closure (1 High, 13 Medium, 8 Low, 41 Informational, 2 Optimization), 28 outside; no unattributed findings. Source closure is deliberately conservative, not bytecode reachability proof.

## Individual High/Medium findings
| ID | Exact location | Internal disposition and evidence |
|---|---|---|
| H1 | Math.mulDiv 205: (3*d) XOR 2 | Intentional inverse seed, not exponentiation. For odd d, only eight residues mod 16 exist. Check all eight. If d*u=1 mod 2^k, d*u*(2-d*u)=1-(1-d*u)^2=1 mod 2^(2k). Six Newton steps lift 4 correct bits to 256. The actual dependency remains unchanged. |
| M1 | Math.mulDiv 190→205 | twos is largest power-of-two factor of denominator; division exact. Odd reduced denominator is valid input to inverse seed. |
| M2 | Math.mulDiv 190→209 | Newton step lifts 4→8 bits; intentional modular arithmetic. |
| M3 | Math.mulDiv 190→210 | Newton step lifts 8→16 bits. |
| M4 | Math.mulDiv 190→211 | Newton step lifts 16→32 bits. |
| M5 | Math.mulDiv 190→212 | Newton step lifts 32→64 bits. |
| M6 | Math.mulDiv 190→213 | Newton step lifts 64→128 bits. |
| M7 | Math.mulDiv 190→214 | Newton step lifts 128→256 bits. |
| M8 | Math.mulDiv 193→220 | The algorithm first subtracts the 512-bit product's remainder; the resulting numerator is exactly divisible by the original denominator and hence by twos. Low-limb division plus shifted high limb reconstructs the reduced numerator modulo 2^256. Multiplying by the odd inverse gives the quotient modulo 2^256; the earlier high-limb/denominator bound ensures it fits. Actual pool uses denominator 100; full-width contribution fuzz, boundary tests and maximum-width allocation/claims passed. This is a mathematical explanation, not a complete formal proof of every OpenZeppelin bytecode path. |
| M9 | Math.invMod 265→267–274 | Euclidean recurrence a=b*q+r, 0<=r<b, q=floor(a/b). Multiplication by q intentionally reconstructs remainder. No explicit invMod call in first-party reward code; no compiler-reachability assertion. |
| M10 | IslandsRewardCore._payExact 99 | Exact recipient credit protects against transfer tax; existing balance plus expected credit, not fixed balance. Taxed-token, preexisting-balance and second-leg rollback tests passed. |
| M11 | IslandsRewardCore._payExact 100 | Exact sender debit prevents overcharge; sender-tax and second-leg rollback tests passed. Arithmetic overflow or mismatch reverts. |
| M12 | IslandsRewardPool.claim 73 | Exact pool debit and recipient credit; claimable/liabilities updated before transfer; nonReentrant; revert restores state. Recipient-tax, sender-tax, donated balance and large allocation tests passed. |
| M13 | SignatureChecker 24 | Diagnostic error argument unused; recovered address and recovery error checked, contract signer path validates ERC1271 response. Malformed signature and ERC1271 digest, wrong signature, wrong magic and revert cases passed. Signer trust still matters. |

No detector finding suppressed. H1–M9, M13 preliminary likely intentional library behavior; M10–M12 deliberate protective invariants. Remaining external assumptions: actual KEY behavior and upgrade/control, oracle and signer trust, independent review of dependency identity and implementation, and live production tests.

## Low findings (8)
| Location | Assessment |
|---|---|
| setDiscountVerifier 128–129 | Zero intentionally disables discounts; increments verifierVersion. Existing rotation/disable and onlyOwner tests cover. |
| _requestDraw 267→270–271 | Sequence returned by external oracle only after request. nonReentrant guards payment/request and allocation; authorized callback before mapping exists is ignored. Assumes Pyth asynchronous callback protocol. A synchronous or incompatible oracle could leave draw not ready. Existing recovery/timeout tests are mock/fork evidence, not proof of actual production provider availability. Keep configuration gated. |
| claimRandomMint 345→346 | Claim deleted and escrow decremented before transfer/delivery; nonReentrant protects repeat settlement; reserved flag remains during ERC721 receiver hook and is cleared after successful delivery. Receiver revert rolls back all state. Existing duplicate claim, rejecting receiver and queue tests cover. |
| mintWithStakingQuote 149 | Timestamp is expiry, not random seed. Quote bound to payer, nonce, version, snapshot block and maximum age. Sequencer timing/inclusion remains an operational assumption. |
| requestRandomMintWithQuote 241 | Same expiry/snapshot constraints for regional/global quotes; signed quote binds region and price. |
| _requestDraw 257 | 60-second admission window; sequencer may affect transaction inclusion at boundary. No randomness derived from timestamp. |
| expireRandomMint 309 | One-hour timeout; cannot refund ready or already revealed failed callback; verifies oracle request identity/status. Oracle outage can still delay recovery. |
| solc-version (OpenZeppelin ^0.8.20 constraint) | Slither names VerbatimInvalidDeduplication (fixed 0.8.23), FullInlinerNonExpressionSplitArgumentEvaluationOrder and MissingSideEffectsOnSelectorAccess (fixed 0.8.21). foundry.toml pins actual 0.8.24, optimizer runs 1, via IR. These three named bugs fixed before pinned compiler; not a claim that 0.8.24 has no other known bugs. Full compiler advisories/configuration review remains open. See https://docs.soliditylang.org/en/v0.8.23/bugs.html. |

## Informational and optimization groups
The remaining 41 informational and 2 optimization findings are logged, not waived. Assembly sites in OpenZeppelin (SafeERC20, ERC721Utils, Panic, ShortStrings, StorageSlot, Strings, ECDSA, MessageHashUtils, Math, SafeCast) require dependency/version review; not first-party handwritten assembly. Mixed pragma constraints resolve to pinned compiler. Three dead-code warnings concern virtual default hooks overridden by launch base. ERC1271 low-level staticcall is intentional; tests above exercise result handling. Naming (uppercase immutables and callback ABI), large numeric literals (KEY units, callback gas and sentinel), and EIP712 fallback constant suggestions are informational/optimization observations, not demonstrated exploits. Do not edit upstream or ABI just to remove warnings. Full dependency/compiler review remains open.

## Verified regression evidence
[Contract test job](https://github.com/namrufretep/islands/actions/runs/47048903133): 151 passed, 0 failed, 5 skipped; specifically testMalformedSignatureDoesNotChargeBuyerOrConsumeOffer, testERC1271VerifierChecksMagicDigestAndSignature, testSecondPaymentLegFailureRollsBackFirstLeg, testLargeRoundAllocationsAndClaimsMatchIndependentReference, testUnsolicitedBalancesDoNotBlockClaimsOrBecomeLiabilities all passed. [Extended Foundry fuzz](https://github.com/namrufretep/islands/actions/runs/47048903255/job/144055510705) and [Base fork](https://github.com/namrufretep/islands/actions/runs/47048903161) passed. Local fork uses synthetic balances; no real user funds. Outside candidate: old marketplace arbitrary-send-erc20 High and four Medium equality findings retained. Do not deploy marketplace.

## Mathematical executable check
scripts/check-muldiv-inverse-seed.py exhausts the eight odd residues modulo 16 and checks six lifting widths using integer modular arithmetic on representative odd denominators (including the actual reduced denominator 25); symbolic identity above establishes the general lifting argument. This is a supplemental mathematical check, not an actual Solidity execution proof. The separate cvc5/Halmos test is still running at time of review. Original checks remain unchanged; no release approval, no detector waiver, no contract or production change.
