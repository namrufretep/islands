# Public Find Your Island rollout

The existing manual matching and optional local profile-picture palette remain available without a wallet. Automatic import requires the user's consent and a valid Farcaster Quick Auth JWT for islands-kappa.vercel.app. It queries only the authenticated FID, via the configured public profile source. No Neynar key is needed.

1. Review and merge this release only after web and database checks pass.
2. In the existing dedicated ISLANDS Supabase SQL Editor, execute server/island-match-rate-limit.sql. This creates a separate table and restricted RPC; it does not change wishlist or reward tables. The server uses existing ISLANDS_WISHLIST_DB_URL and ISLANDS_WISHLIST_SERVICE_KEY. Do not copy secret values into chat.
3. Verify SQL permissions and RPC behavior; automated tests run against an isolated PostgreSQL instance, not the live database.
4. In Vercel Production, retain ISLANDS_MATCH_PROFILE_ENABLED=true and ISLANDS_MATCH_PROFILE_SOURCE=hypersnap-v2. Set ISLANDS_MATCH_PUBLIC_ENABLED=true only after migration is applied and verified. Redeploy. Existing pilot FID setting remains as a rollback option.
5. Test a real non-pilot Farcaster account: consent, public bio/casts, actual PFP colors if readable, match and share. Check repeat import returns a friendly limit message, and manual matching works even when the provider is unavailable.
6. Roll back by setting ISLANDS_MATCH_PUBLIC_ENABLED=false and redeploying. No contract or mint changes.

Initial conservative quota: one request per authenticated FID per rolling 60 seconds, 30 accepted requests globally per rolling 60 seconds (two upstream lookups per import). The database stores only keyed hashes and timestamps, capped at 30 entries; expired entries are removed on the next request. No bio, cast or image data stored by this quota. The limiter rejects requests if its database is unavailable; manual matching is unaffected. Actual provider limits and real-world capacity remain to be verified. No paid fallback or promise of unlimited access.
