"""Read-only deployment simulation for the exact unsigned reward candidate.
No signing, sendTransaction, contract registration, or payment activation.
Public RPCs can fail or rate-limit; no fallback to an unverified result.
"""
import hashlib
import json
import pathlib
import re
import sys
import urllib.request
import urllib.error

RPCS = ("https://mainnet.base.org", "https://base-rpc.publicnode.com", "https://base.drpc.org")
CREATOR = "0xfc5708cb64604dcf6f62de5d63a051ed577e10c1"
KEY = "0xb0ca1e094a1779018b194ac6151ece8d6f05db07"

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def rpc(url, method, params):
    if method not in {"eth_chainId", "eth_getBlockByNumber", "eth_getCode",
                      "eth_getBalance", "eth_getTransactionCount", "eth_call", "eth_estimateGas"}:
        raise ValueError("Read-only RPC allowlist")
    req = urllib.request.Request(url, data=json.dumps({"jsonrpc":"2.0","id":1,
        "method":method,"params":params}).encode(), headers={"Content-Type":"application/json","Accept":"application/json","User-Agent":"ISLANDS-ReadOnly-Review/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=40) as response:
            result = json.load(response)
    except urllib.error.URLError as exc:
        raise ConnectionError(f"{url} {method}: {exc}") from exc
    if "error" in result or "result" not in result:
        raise ValueError(f"{url} {method}: {result.get('error', 'missing result')}")
    return result["result"]

def bytecode(value):
    if not isinstance(value,str) or not re.fullmatch(r"0x(?:[0-9a-fA-F]{2})+",value):
        raise ValueError("Missing or malformed code")
    return bytes.fromhex(value[2:])

def masked_runtime(code, template, references):
    if len(code)!=len(template):
        raise ValueError("Simulated runtime size mismatch")
    masked=bytearray(code)
    seen=set()
    for group in references.values():
        for item in group:
            start,length=item["start"],item["length"]
            if length!=32 or start<0 or start+length>len(code):
                raise ValueError("Invalid immutable reference")
            for i in range(start,start+length):
                if i in seen or template[i]!=0:
                    raise ValueError("Invalid immutable template")
                seen.add(i)
            masked[start:start+length]=bytes(length)
    if bytes(masked)!=template:
        raise ValueError("Simulated runtime differs from reviewed template")

def simulate(manifest_raw,review):
    m=json.loads(manifest_raw)
    if review["manifestSha256"]!=sha(manifest_raw) or review["sourceCommit"]!=m["sourceCommit"]:
        raise ValueError("Manifest review mismatch")
    if review["from"]!=CREATOR or review["rankingVerifier"]!=CREATOR or review["chainId"]!=8453 or review["valueWei"]!="0" or review["ownerApproval"] or review["publicMintApproved"]:
        raise ValueError("Invalid unsigned review")
    c=m["collection"]
    data=bytecode(c["creationTemplate"])+bytes.fromhex(CREATOR[2:]).rjust(32,b"\x00")
    runtime=bytecode(c["runtimeTemplate"])
    if sha(data)!=review["creationDataSha256"] or sha(runtime)!=c["runtimeTemplateSha256"]:
        raise ValueError("Creation or runtime hash mismatch")
    tips=[]
    selected=[]
    for url in RPCS:
        try:
            if int(rpc(url,"eth_chainId",[]),16)!=8453:
                raise ValueError("Wrong RPC chain: "+url)
            tip=int(rpc(url,"eth_getBlockByNumber",["finalized",False])["number"],16)
        except ConnectionError as exc:
            print("Provider unavailable during preflight:",exc,flush=True)
            continue
        selected.append(url)
        tips.append(tip)
        if len(selected)==2:
            break
    if len(selected)!=2:
        raise ValueError("Two accessible independent providers required")
    block=hex(min(tips))
    tx={"from":CREATOR,"data":"0x"+data.hex(),"value":"0x0"}
    observations=[]
    for url in selected:
        header=rpc(url,"eth_getBlockByNumber",[block,False])
        code=bytecode(rpc(url,"eth_getCode",[KEY,block]))
        simulated=bytecode(rpc(url,"eth_call",[tx,block]))
        masked_runtime(simulated,runtime,c["immutableReferences"])
        observations.append({"rpc":url,"blockHash":header["hash"],"keyCodeSha256":sha(code),
            "simulatedRuntimeSha256":sha(simulated),
            "creatorNonce":int(rpc(url,"eth_getTransactionCount",[CREATOR,block]),16),
            "creatorBalanceWei":str(int(rpc(url,"eth_getBalance",[CREATOR,block]),16)),
            "estimatedGasAtLatest":str(int(rpc(url,"eth_estimateGas",[tx]),16))})
    for field in ("blockHash","keyCodeSha256","simulatedRuntimeSha256","creatorNonce","creatorBalanceWei"):
        if observations[0][field]!=observations[1][field]:
            raise ValueError("RPC disagreement: "+field)
    return {"status":"read_only_simulation_not_approval","sourceCommit":m["sourceCommit"],
        "chainId":8453,"block":int(block,16),"creationDataSha256":sha(data),
        "manifestSha256":sha(manifest_raw),"observations":observations,
        "transactionSent":False,"publicMintApproved":False,
        "limitations":["Gas estimates are latest-state observations, not fee quotes.",
        "Simulation does not resolve security findings, independent review or wallet risk classification."]}

if __name__=="__main__":
    if len(sys.argv)!=4:
        raise SystemExit("Usage: simulate-reward-creation.py MANIFEST REVIEW OUTPUT")
    result=simulate(pathlib.Path(sys.argv[1]).read_bytes(),json.loads(pathlib.Path(sys.argv[2]).read_text()))
    with pathlib.Path(sys.argv[3]).open("x") as handle:
        handle.write(json.dumps(result,indent=2)+"\n")
    print(json.dumps(result,indent=2))
