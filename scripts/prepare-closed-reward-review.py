"""Prepare a hash-bound, unsigned review summary. No wallet access or broadcast."""
import hashlib
import json
import pathlib
import re
import sys

CREATOR = "0xfc5708cb64604dcf6f62de5d63a051ed577e10c1"
def sha(data):
    return hashlib.sha256(data).hexdigest()

def prepare(raw):
    m = json.loads(raw)
    if (m.get("status") != "review_only_not_deployed" or m.get("chainId") != 8453
        or m.get("compiler") != "0.8.24" or m.get("optimizerRuns") != 1
        or m.get("viaIR") is not True or m.get("ownerApproval") is not False
        or m.get("publicMintApproved") is not False
        or m.get("rankingVerifier") is not None or m.get("creationTransactionData") is not None):
        raise ValueError("Unexpected review manifest or approval state")
    if not re.fullmatch(r"[0-9a-f]{40}", m["sourceCommit"]):
        raise ValueError("Invalid source revision")
    c = m["collection"]
    for entry, args in [(c, 32), (m["pool"], 128)]:
        for field in ("creationTemplate", "runtimeTemplate"):
            value = entry[field]
            if not re.fullmatch(r"0x(?:[0-9a-f]{2})+", value):
                raise ValueError("Malformed bytecode")
            if sha(bytes.fromhex(value[2:])) != entry[field+"Sha256"]:
                raise ValueError("Template digest mismatch")
        if (entry["constructorArgumentBytes"] != args
            or len(bytes.fromhex(entry["creationTemplate"][2:])) != entry["initcodeTemplateBytes"]
            or len(bytes.fromhex(entry["runtimeTemplate"][2:])) != entry["runtimeBytes"]
            or entry["initcodeTemplateBytes"]+args > 49152 or entry["runtimeBytes"] > 24576):
            raise ValueError("Size mismatch or limit exceeded")
    data = bytes.fromhex(c["creationTemplate"][2:]) + bytes.fromhex(CREATOR[2:]).rjust(32, b"\x00")
    return {"status":"unsigned_review_not_authorized",
            "sourceCommit":m["sourceCommit"],"manifestSha256":sha(raw),
            "chainId":8453,"from":CREATOR,"rankingVerifier":CREATOR,
            "to":None,"valueWei":"0","creationDataBytes":len(data),
            "creationDataSha256":sha(data),
            "collectionCreationTemplateSha256":c["creationTemplateSha256"],
            "poolCreationTemplateSha256":m["pool"]["creationTemplateSha256"],
            "ownerApproval":False,"publicMintApproved":False,
            "independentReview":"pending",
            "priorDeploymentReconciliation":"required",
            "note":"Review digest only. No signing or broadcast. No raw transaction output."}

if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("Usage: prepare-closed-reward-review.py MANIFEST.json OUTPUT.json")
    result = prepare(pathlib.Path(sys.argv[1]).read_bytes())
    with pathlib.Path(sys.argv[2]).open("x") as f:
        f.write(json.dumps(result, sort_keys=True, indent=2)+"\n")
    print(json.dumps(result, sort_keys=True, indent=2))
