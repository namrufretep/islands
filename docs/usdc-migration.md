# ISLANDS USDC migration — owner review, not activation
Same Base mainnet collection and reward pool. No new NFT contract or registration.
Prices selected by owner: Discovery 0.07 USDC (70000 atoms), Expedition 0.13 (130000), Destination 0.19 (190000). USDC decimals: 6.
Collection: 0xa974c0e96393c6daf054fe0d7a9f16112eac0c8f
USDC: 0x833589fcd6edb6e08f4c7c32d4f71b54bda02913
KEY: 0xb0ca1e094a1779018b194ac6151ece8d6f05db07
Owner: 0xfc5708cB64604dcf6f62de5d63A051ed577E10C1
Existing discount verifier: 0x74276eeeb92f1bc63f3ae7289e4041c61ba781b4

## Gates before activation
- Inspect outstanding security findings and verify exact production runtimes. No external audit claimed.
- Verify current finalized inventory, pending draws and allocations, payment settings, owner, verifier, reward policy and Pyth readiness.
- Verify the live production environment retains all existing configuration, and test the updated build. Never copy secrets from production to preview.
- Keep the existing canonical domain. Never approve a wallet security warning.
- Each owner transaction is zero ETH value, with ETH gas separate. Review each method, contract, parameters and receipt. No automatic signing.

## Intended cutover order (only after gates)
1. Close paid mint using setKeyMintEnabled(false); do not cancel existing claims.
2. Pause discount verifier via setDiscountVerifier(0x0000000000000000000000000000000000000000), invalidating existing quotes.
3. configurePayment(USDC,true,70000,130000,190000).
4. configurePayment(KEY,false,350000000000000000000000,600000000000000000000000,1000000000000000000000000), **only if live prices still match**; otherwise preserve actual current KEY prices. No removal of legacy asset.
5. Verify states and deploy with VITE_ISLANDS_USDC_MINT_ENABLED=true for Production, retaining the pinned all-modes live configuration. Check actual production URL, inventory, recovery and price readbacks. No signer secrets changed or removed.
6. Reopen paid mint after checks; verify random switch and oracle availability. Test real mint only with explicit buyer approval.

Do not reopen if any state is unexpected. Prior KEY claims and refunds use the original stored token and price. Rewards remain denominated by their original asset. To roll back, first close paid mint and re-verify all settings, retain both recovery assets (the USDC registration is permanent), and explicitly review any reactivation of KEY and discounts. Do not simply revert the app to a KEY-only recovery build if USDC payments have occurred. Trading, swaps and reservation payments remain closed; future USDC fees are not fixed.
