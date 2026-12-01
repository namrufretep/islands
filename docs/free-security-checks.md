# Free security checks

The Free security checks workflow runs Slither 0.11.6 and a separate Foundry fuzz campaign. Aderyn is not installed because its official repository now states it is retired and unsupported. No external paid service, signer, deployment, secrets or wallet access is required. Standard GitHub-hosted runners for this public repository are used.

Slither scans all first-party Solidity contracts with the existing Foundry configuration; dependency-only/test-only paths are filtered. The complete JSON and logs are uploaded even when the severity gate fails. High/medium/unknown findings require documented manual triage; detector results may be false positives. A missing/incomplete report is a failure, not a clean result. No finding is suppressed by an automated allowlist.

The dedicated fuzz job exercises the three existing launch properties: canonical slot uniqueness, maximum discount, and two-draw unique allocation and escrow accounting. It runs 4,096 cases per property and saves its log. This is targeted randomized testing, not full formal verification, exhaustive stateful testing, or an external audit. The regular contract and fork tests remain separate.

Find results in GitHub Actions → Free security checks → selected run → Artifacts. Each report includes the source commit. Tool installation/compilation failures must be investigated separately from actual detector findings. Passing these checks does not unlock deployment. The existing independent review and owner release gates remain in force. No production Solidity, artwork, supply, price or payout changes are included.

References:
- https://github.com/crytic/slither
- https://pypi.org/project/slither-analyzer/0.11.6/
- https://github.com/Cyfrin/aderyn
- https://getfoundry.sh/
