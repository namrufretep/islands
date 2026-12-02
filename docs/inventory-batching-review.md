# Inventory batching — review only

The current reward collection has owner-only per-edition registration. Do not deploy a helper or transfer ownership merely to batch. Preserve the reviewed collection bytecode.

For 1,008 editions, the proposed 24-edition grouping yields 42 batches, keeping both orientations together. This is a planning choice, not a measured wallet limit or a promise of 42 signatures. If the wallet already supports EIP-5792 atomic calls on Base, a supported batch can require one approval. A wallet reporting ready may need an account upgrade; do not request one automatically. No batch submission is implemented. No signing, delegation, gas purchase or transaction is authorized.

Read-only capability probe: src/registration-batch-capability.js. Standard: https://eips.ethereum.org/EIPS/eip-5792 .

Pilot after independent approval, closed deployment, exact owner and dual-RPC verification: start with a single island pair, verify the live metadata/image hashes and unregistered status, estimate actual gas in the chosen wallet, review all calls and fees before approving, then verify every recorded slot and receipt on two RPCs. Never retry an uncertain batch before reconciliation. Only after a successful pilot increase batch size within observed gas/wallet limits. No KEY approval is needed for registration. Keep mint closed. No listing, random allocation or mint activation in registration-only batches.

If atomic batching is unsupported, use small individually authorized releases or independently review a separate design. Do not introduce a new contract or delegation silently.
