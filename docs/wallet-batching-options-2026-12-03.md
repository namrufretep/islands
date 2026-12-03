# Registration wallet compatibility — 2026-12-03
## Verified observations
- Finalized pilot: tokens 1–2, transaction 0x3d93b382e504ef0219eedb43bd93ab35d28c1da8f00dce2f908d4dd0d1ec4943.
- Mobile MetaMask wallet_sendCalls rejected 32 calls: Batch size cannot exceed 10.
- Both RPCs simulated direct existing-account execution of 32 and 128 calls, but not 224 (run 47086629917). Mobile MetaMask then rejected eth_sendTransaction to its own account with nonempty data. Do not retry or bypass these wallet constraints.
- Existing EIP-7702 implementation 0x63c0c19a282a1b52b07dd5a65b58948a07dae32b matches MetaMask's documented implementation (https://support.metamask.com/configure/accounts/what-is-a-smart-account/).
## ERC-7710 / ERC-7715 review
- ExactExecutionBatch supports exact target, value and calldata constraints (https://docs.metamask.com/smart-accounts-kit/reference/delegation/caveats/).
- Official Advanced Permissions overview says regular delegations cannot be signed through MetaMask extension, because unconstrained signatures can expose the whole wallet. The documented Advanced Permissions path is for the browser extension, not established for mobile. See https://docs.metamask.com/smart-accounts-kit/concepts/advanced-permissions/.
- Supported Advanced Permissions table lists native/ERC20 token permissions and experimental approval revocation, not custom administrative NFT registration: https://docs.metamask.com/smart-accounts-kit/get-started/supported-advanced-permissions/.
- No signing request or permission grant was made. Do not implement generic typed-data signing as a workaround for restrictions. No secret export.
## Candidate next option
Consider a conventional Safe with its official Transaction Builder, only after explicit owner approval and review of ownership, signers, threshold, deployed code, transfer and recovery on a fork. The existing collection uses Ownable; creator, payout, royalty recipient, KEY, and rewardPool are immutable. The pool creator and ranking verifier are also immutable. Thus changing only owner does not redirect these fixed recipients or ranking authority. However the new owner has privileged issuance, mint configuration and metadata administration. Inspect and test the full implications and the option to transfer ownership back; no new Safe, change of owner, new authority, or public mint is approved by this note. Reconcile the rejected direct transaction on two RPCs before any future registration.
