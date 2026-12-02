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
artifact=json.loads(Path("out/IslandsRewardLaunch.sol/IslandsRewardLaunch.json").read_text())
bytecode=artifact["bytecode"]["object"]
constructor=cast("abi-encode","constructor(address)",CREATOR)
receipt=tx(sender,bytecode+constructor[2:])
address=receipt["contractAddress"]
rpc("anvil_impersonateAccount",CREATOR)
rpc("anvil_setBalance",CREATOR,hex(10**20))
gas=collections.defaultdict(list)
regions={}
for token in range(1,COUNT+1):
    island=(token+1)//2
    south=token%2==0
    uri=f"https://islands-kappa.vercel.app/nft/{island:06d}-{'S' if south else 'N'}.json"
    region=cast("keccak",f"Benchmark region {(island-1)%4}")
    regions.setdefault(region,[]).append(token)
    for name,sig,args in [
      ("register","registerEdition(uint256,bool,string,bytes32)",[island,str(south).lower(),uri,"0x"+f"{token:064x}"]),
      ("region","setEditionRegion(uint256,bytes32)",[token,region]),
      ("eligibility","setRandomEligibility(uint256,bool)",[token,"true"]),
      ("offer","setMintOffer(uint256,string,uint256)",[token,uri,750000*10**18])]:
        rec=tx(CREATOR,cast("calldata",sig,*args),address)
        gas[name].append(int(rec["gasUsed"],16))
    assert int(call("randomEligible(uint256)",token),16)==1
    assert call("editionRegion(uint256)",token).lower()==region.lower()
    assert int(call("mintOffers(uint256)",token)[2:66],16)==750000*10**18
def members(region,n):
    assert int(call("availableInPool(bytes32)",region),16)==n
    return {int(call("poolTokenAt(bytes32,uint256)",region,i),16) for i in range(n)}
assert members("0x"+"00"*32,COUNT)==set(range(1,COUNT+1))
for region,tokens in regions.items():
    assert members(region,len(tokens))==set(tokens)
assert int(call("keyMintEnabled()"),16)==0
assert int(call("randomMintEnabled()"),16)==0
report={"scope":"24 synthetic editions, separate local Anvil transactions; not Base fee quotes or wallet-batch estimates",
        "sample":COUNT,"deploymentGas":int(receipt["gasUsed"],16),
        "stages":{k:{"min":min(v),"max":max(v),"mean":sum(v)/len(v),"samples":v} for k,v in gas.items()},
        "sampleTotal":sum(map(sum,gas.values())),
        "extrapolated1008StandaloneGas":sum(map(sum,gas.values()))*42,
        "excludes":"L1 data fees, wallet execution overhead, account upgrades, live gas price, actual inventory geography",
        "sharedPoolMembershipVerified":True,"mintFlagsClosed":True}
print(json.dumps(report,indent=2))
Path("security-reports").mkdir(exist_ok=True)
Path("security-reports/inventory-gas-local.json").write_text(json.dumps(report,indent=2)+"\n")
