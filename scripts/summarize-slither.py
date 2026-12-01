"""Report every detector severity. Findings are not automatically dismissed."""
import collections
import json
import os
import pathlib
import sys

def main():
    report = pathlib.Path(sys.argv[1])
    if not report.is_file():
        raise SystemExit("Analysis report missing: no security pass")
    data = json.loads(report.read_text())
    if data.get("success") is not True or not isinstance(data.get("results", {}).get("detectors"), list):
        raise SystemExit("Analysis incomplete: no security pass")
    findings = data["results"]["detectors"]
    counts = collections.Counter(item.get("impact", "Unknown") for item in findings)
    summary = ["## Slither results", "", "All first-party Solidity contracts are in scope; dependency/test-only findings are filtered.", "", "| Severity | Findings |", "| --- | ---: |"]
    for severity in ("High", "Medium", "Low", "Informational", "Optimization", "Unknown"):
        summary.append(f"| {severity} | {counts[severity]} |")
    for severity in sorted(set(counts) - {"High", "Medium", "Low", "Informational", "Optimization", "Unknown"}):
        summary.append(f"| {severity} | {counts[severity]} |")
    summary += ["", "High and medium findings require manual triage. No automatic deployment or mint approval."]
    text = "\n".join(summary) + "\n"
    print(text)
    if os.getenv("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as out:
            out.write(text)
    if any(n for level, n in counts.items() if level not in {"Low", "Informational", "Optimization"}):
        raise SystemExit("Untriaged high/medium/unknown findings: review required")

if __name__ == "__main__":
    main()
