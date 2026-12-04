"""Synthetic local Anvil benchmark. No live RPC, wallet, signing or broadcasting to Base."""
import json, subprocess, urllib.request, collections, time
from pathlib import Path
URL = "http://127.0.0.1:8545"
CREATOR = "0xfc5708cb64604dcf6f62de5d63a051ed577e10c1"
COUNT = 24
seq = 0
def rpc(method, *params):
    global seq
    seq += 1
    req = urllib.request.Request(URL, json.dumps(dict(jsonrpc="2.0", id=seq, method=method, params=params)).encode(), {"Content-Type":"application/json"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        obj = json.load(resp)
    if "error" in obj: raise RuntimeError(obj["error"])
    return obj["result"]
def cast(*args):
    return subprocess.check_output(["cast", *map(str,args)], text=True).strip()
def tx(sender, data, to=None):
    item = dict({"from":sender}, data=data, gas=hex(15_000_000))
    if to: item["to"]=to
    estimate=int(rpc("eth_estimateGas",item),16)
    item["gas"]=hex(estimate+max(10000,estimate//5))
    h=rpc("eth_sendTransaction",item)
    receipt=None
    for _ in range(100):
        receipt=rpc("eth_getTransactionReceipt",h)
        if receipt is not None: break
        time.sleep(0.1)
    if receipt is None: raise RuntimeError(f"Local receipt missing: {h}")
    if int(receipt["status"],16)!=1:
        print(json.dumps(receipt),flush=True)
        try: print(json.dumps(rpc("debug_traceTransaction",h,{"disableStorage":True,"disableMemory":True,"disableStack":True}))[-4000:],flush=True)
        except Exception as e: print(e,flush=True)
        raise RuntimeError(f"Local transaction reverted: {h}; estimated {estimate}")
    return receipt
def call(sig,*args):
    data=cast("calldata",sig,*args)
    return rpc("eth_call",{"to":address,"data":data},"latest")
assert int(rpc("eth_chainId"),16)==8453
assert "anvil" in rpc("web3_clientVersion").lower()
sender=rpc("eth_accounts")[0]
KEY="0xb0ca1e094a1779018b194ac6151ece8d6f05db07"
# Local-only code for the constructor's code-length check. No real currency used.
rpc("anvil_setCode",KEY,"0x60006000f3")
artifact=json.loads(Path("out/IslandsFlexibleLaunch.sol/IslandsFlexibleLaunch.json").read_text())
receipt=tx(sender,artifact["bytecode"]["object"])
address=receipt["contractAddress"]
rpc("anvil_impersonateAccount",CREATOR)
rpc("anvil_setBalance",CREATOR,hex(10**20))
plan=json.loads(Path("public/launch/release-plan.json").read_text())
pairs={}
for e in plan["editions"]:
    island=int(e["artwork_id"].split("-")[0]); orientation=e["artwork_id"][-1]
    row=pairs.setdefault(island,{"region":e["mint_region"]})
    assert row["region"]==e["mint_region"] and orientation not in row
    row[orientation]="0x"+e["image_sha256"]
assert len(pairs)==504 and len(plan["editions"])==1008
groups=list(sorted(pairs.items()))
region_hashes={r:cast("keccak",r) for r in sorted({p["region"] for p in pairs.values()})}
gas_samples=[]
for i in range(0,len(groups),16):
    group=groups[i:i+16]
    args="["+",".join("("+str(k)+","+region_hashes[p["region"]]+","+p["N"]+","+p["S"]+")" for k,p in group)+"]"
    rec=tx(CREATOR,cast("calldata","registerIslandBatch((uint256,bytes32,bytes32,bytes32)[])",args),address)
    gas_samples.append({"firstIsland":group[0][0],"islands":len(group),"gas":int(rec["gasUsed"],16)})
    print(json.dumps(gas_samples[-1]),flush=True)
assert int(call("availableInPool(bytes32)","0x"+"00"*32),16)==1008
for r,h in region_hashes.items():
    assert int(call("availableInPool(bytes32)",h),16)==2*sum(p["region"]==r for p in pairs.values())
assert int(call("issuedCount()"),16)==0
assert int(call("keyMintEnabled()"),16)==0
assert int(call("randomMintEnabled()"),16)==0
assert call("owner()")[-40:].lower()==CREATOR[2:]
report={"scope":"actual local release-plan inventory, isolated Anvil, fresh transactions, no Base broadcast","islands":504,"editions":1008,"transactions":len(gas_samples),"deploymentGas":int(receipt["gasUsed"],16),"registrationGas":sum(g["gas"] for g in gas_samples),"maxBatchGas":max(g["gas"] for g in gas_samples),"groups":gas_samples,"runtimeBytes":len(rpc("eth_getCode",address,"latest")[2:])//2,"mintFlagsClosed":True,"excludes":"Base L1 fees, actual token and Pyth calls, live gas price"}
print(json.dumps(report,indent=2))
Path("security-reports").mkdir(exist_ok=True)
Path("security-reports/flexible-inventory-gas.json").write_text(json.dumps(report,indent=2)+"\n")
