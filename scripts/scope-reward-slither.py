"""Separate, fail-closed Slither review of reward candidate and transitive dependencies.

Use an unfiltered Slither JSON report. Retain all findings that touch the
import closure, and all findings whose source attribution is incomplete.
Only fully attributed findings entirely outside the closure are classified
as outside. This is supplementary to, not a replacement for, the full gate.
"""
import collections
import json
import os
import pathlib
import re
import sys
import unittest
import tempfile

ENTRY = "contracts/IslandsRewardLaunch.sol"
IMPORT = re.compile(r'\bimport\s+(?:[^;]*?\bfrom\s+)?["\x27]([^"\x27]+)["\x27]\s*;')
NONBLOCKING = {"Low", "Informational", "Optimization"}

def resolve(root, name, importer=None):
    if not isinstance(name, str) or not name:
        return None
    if name.startswith("@openzeppelin/contracts/"):
        path = root / "lib/openzeppelin-contracts/contracts" / name.removeprefix("@openzeppelin/contracts/")
    elif name.startswith(".") and importer is not None:
        path = root / importer.parent / name
    else:
        path = root / name
    try:
        path = path.resolve()
        relative = path.relative_to(root)
    except ValueError:
        return None
    return relative if path.is_file() and path.suffix == ".sol" else None

def closure(root, entry=ENTRY):
    todo = [resolve(root, entry)]
    seen = set()
    while todo:
        path = todo.pop()
        if path is None:
            raise ValueError("Unresolved Solidity dependency")
        if path in seen:
            continue
        seen.add(path)
        source = (root / path).read_text()
        # Solidity imports in comments are not dependencies.
        source = re.sub(r"/\*[\s\S]*?\*/|//[^\n]*", "", source)
        for name in IMPORT.findall(source):
            dependency = resolve(root, name, path)
            if dependency is None:
                raise ValueError(f"Unresolved import {name} in {path}")
            todo.append(dependency)
    return seen

def classify(root, scope, finding):
    elements = finding.get("elements")
    if not isinstance(elements, list) or not elements:
        return "unattributed"
    known = set()
    unknown = False
    for element in elements:
        mapping = element.get("source_mapping") or {}
        paths = {p for k in ("filename_absolute", "filename_relative", "filename_short")
                 if (p := resolve(root, mapping.get(k))) is not None}
        if len(paths) != 1:
            unknown = True
        known.update(paths)
    if known & scope:
        return "candidate"
    if unknown or not known:
        return "unattributed"
    return "outside"

def summarize(root, data, entry=ENTRY):
    if data.get("success") is not True or not isinstance(data.get("results", {}).get("detectors"), list):
        raise ValueError("Incomplete Slither analysis")
    scope = closure(root, entry)
    groups = {"candidate": [], "unattributed": [], "outside": []}
    for finding in data["results"]["detectors"]:
        groups[classify(root, scope, finding)].append(finding)
    counts = {name: dict(collections.Counter(f.get("impact") or "Unknown" for f in items))
              for name, items in groups.items()}
    active = groups["candidate"] + groups["unattributed"]
    blocking = [f for f in active if f.get("impact") not in NONBLOCKING]
    result = {"scope": entry, "import_closure": sorted(str(p) for p in scope),
              "counts": counts, "blocking_findings": len(blocking),
              "status": "review_required" if blocking else "no_blocking_scoped_detector_findings",
              "deployment_approved": False, "findings": groups}
    return result

def main():
    root = pathlib.Path(__file__).resolve().parents[1]
    entry = sys.argv[3] if len(sys.argv) > 3 else ENTRY
    result = summarize(root, json.loads(pathlib.Path(sys.argv[1]).read_text()), entry)
    pathlib.Path(sys.argv[2]).write_text(json.dumps(result, indent=2) + "\n")
    lines = ["## Reward candidate — independent scoped Slither run", "",
             "Entry: " + entry, "",
             f"Transitive Solidity sources: {len(result['import_closure'])}",
             "Unfiltered analyzer output; unresolved attribution remains in the review scope.",
             "", "| Severity | Candidate | Unattributed (retained) | Outside |",
             "| --- | ---: | ---: | ---: |"]
    counts = result["counts"]
    levels = set().union(*(c.keys() for c in counts.values()))
    for level in sorted(levels | {"High", "Medium", "Low", "Informational", "Optimization", "Unknown"}):
        lines.append("| " + level + " | " + " | ".join(str(counts[g].get(level,0)) for g in ("candidate","unattributed","outside")) + " |")
    lines += ["", f"Blocking candidate/unattributed findings: {result['blocking_findings']}",
              "Full repository severity gate is unchanged. No deployment approval."]
    for name in ("candidate", "unattributed"):
        for finding in result["findings"][name]:
            if finding.get("impact") not in NONBLOCKING:
                lines += ["", f"- {name}: {finding.get('impact','Unknown')} / {finding.get('check','unknown')}"]
    text = "\n".join(lines)+"\n"
    print(text)
    if os.getenv("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as out:
            out.write(text)
    if result["blocking_findings"]:
        raise SystemExit("Untriaged scoped findings: review required")

class ScopeTests(unittest.TestCase):
    def test_import_closure_and_fail_closed_attribution(self):
        with tempfile.TemporaryDirectory() as temp:
            root = pathlib.Path(temp).resolve()
            for name, source in {
                ENTRY:'import {A} from "./A.sol";',
                "contracts/A.sol":'import "@openzeppelin/contracts/B.sol";',
                "lib/openzeppelin-contracts/contracts/B.sol":"",
                "contracts/Legacy.sol":"",
            }.items():
                path=root/name
                path.parent.mkdir(parents=True,exist_ok=True)
                path.write_text(source)
            scope=closure(root)
            self.assertEqual(len(scope),3)
            def finding(*files):
                return {"impact":"Medium","elements":[{"source_mapping":{"filename_relative":f}} for f in files]}
            self.assertEqual(classify(root,scope,finding("contracts/Legacy.sol")),"outside")
            self.assertEqual(classify(root,scope,finding("contracts/Legacy.sol","contracts/A.sol")),"candidate")
            self.assertEqual(classify(root,scope,finding("lib/openzeppelin-contracts/contracts/B.sol")),"candidate")
            self.assertEqual(classify(root,scope,finding("contracts/Legacy.sol","missing.sol")),"unattributed")
            self.assertEqual(classify(root,scope,finding()),"unattributed")
            report={"success":True,"results":{"detectors":[finding("contracts/Legacy.sol"),finding("contracts/A.sol"),finding()]}}
            result=summarize(root,report)
            self.assertEqual(result["blocking_findings"],2)
            self.assertFalse(result["deployment_approved"])
            with self.assertRaises(ValueError):
                summarize(root,{"success":False})

if __name__ == "__main__":
    if sys.argv[1:] == ["--self-test"]:
        unittest.main(argv=[sys.argv[0]])
    else:
        main()
