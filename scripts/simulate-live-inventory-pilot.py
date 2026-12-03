"""Local fork only: no mainnet wallet, signing keys or broadcast."""
import hashlib, json, subprocess, time, urllib.request
URL="http://127.0.0.1:8545"
OWNER="0xfc5708cb64604dcf6f62de5d63a051ed577e10c1"
COL="0x2121444f90756f6de90098d361294083522435a9"
ZERO="0x"+"00"*32
def rpc(method,params=[]):
    req=urllib.request.Request(URL,data=json.dumps({"jsonrpc":"2.0","id":1,"method":method,"params":params}).encode(),headers={"Content-Type":"application/json"})
    with urllib.request.urlopen(req,timeout=45) as response:r=json.load(response)
    if "error" in r:raise RuntimeError(str(r["error"]))
    return r["result"]
def cast(*args):
    return subprocess.check_output(["cast",*map(str,args)],text=True).strip()
def calldata(sig,*args):return cast("calldata",sig,*args)
def call(sig,*args):
    return rpc("eth_call",[{"to":COL,"data":calldata(sig,*args)},"latest"])
def words(v):return [v[i:i+64] for i in range(2,len(v),64)]
def number(v):return int(v,16)
def send(sig,*args):
    tx={"from":OWNER,"to":COL,"data":calldata(sig,*args),"value":"0x0"}
    print(json.dumps({"localCall":sig,"args":list(args),"from":OWNER}),flush=True)
    # Verify the exact call from the impersonated owner before mining it.
    rpc("eth_call",[tx,"latest"])
    gas=rpc("eth_estimateGas",[tx])
    tx["gas"]=hex(max(int(gas,16)*2,500000))
    tx["nonce"]=rpc("eth_getTransactionCount",[OWNER,"pending"])
    h=rpc("eth_sendTransaction",[tx])
    receipt=None
    for _ in range(20):
        receipt=rpc("eth_getTransactionReceipt",[h])
        if receipt:break
        time.sleep(0.25)
    print(json.dumps({"localReceipt":receipt,"gasEstimate":gas,"gasLimit":tx["gas"]}),flush=True)
    if not receipt or int(receipt["status"],16)!=1:
        try:
            trace=rpc("debug_traceTransaction",[h,{"disableStorage":True,"disableMemory":True,"disableStack":True}])
            print(json.dumps({"traceFailed":trace.get("failed"),"returnValue":trace.get("returnValue"),"lastSteps":trace.get("structLogs",[])[-10:]}),flush=True)
        except Exception as e:print("Local trace unavailable:",str(e),flush=True)
        raise RuntimeError("Local simulated call failed: "+sig)
    return {"function":sig,"estimatedGas":int(gas,16),"gasUsed":int(receipt["gasUsed"],16)}
def main():
    for _ in range(60):
        try:
            if rpc("eth_chainId")=="0x2105":break
        except Exception:time.sleep(1)
    else:raise RuntimeError("local fork not ready")
    assert rpc("web3_clientVersion").lower().startswith("anvil"),"Refusing non-Anvil endpoint"
    assert int(rpc("eth_blockNumber"),16)==65482752,"Wrong local fork height"
    evidence=json.load(open("/tmp/deployment/verified-reward-deployment.json"))
    assert evidence["status"]=="closed_state_verified_not_release_approval" and evidence["collection"]==COL
    assert rpc("eth_getBlockByNumber",[hex(65482752),False])["hash"]==evidence["verifiedBlockHash"]
    assert cast("keccak",rpc("eth_getCode",[COL,"latest"]))==evidence["collectionCodeHash"]
    assert call("owner()")[-40:].lower()==OWNER[2:]
    assert number(call("keyMintEnabled()"))==number(call("randomMintEnabled()"))==0
    assert number(call("availableInPool(bytes32)",ZERO))==0
    plan=json.load(open("/tmp/inventory/shared-inventory.json"))
    pilot=json.load(open("/tmp/inventory/pilot-review.json"))
    assert hashlib.sha256(open("/tmp/inventory/shared-inventory.json","rb").read()).hexdigest()==pilot["sharedInventorySha256"]
    assert plan["editions"]==1008 and plan["publicMintApproved"] is False
    pair=plan["entries"][:2]
    assert [e["tokenId"] for e in pair]==[1,2]
    assert all(e["regionLabel"]=="Subantarctic" for e in pair)
    for e in pair:assert words(call("editions(uint256)",e["tokenId"]))==["0"*64,"0"*64]
    # Impersonation and balance adjustment occur ONLY on the loopback Anvil fork.
    rpc("anvil_impersonateAccount",[OWNER])
    rpc("anvil_setBalance",[OWNER,hex(10**18)])
    signatures={"registerEdition":"registerEdition(uint256,bool,string,bytes32)","setEditionRegion":"setEditionRegion(uint256,bytes32)","setRandomEligibility":"setRandomEligibility(uint256,bool)","setMintOffer":"setMintOffer(uint256,string,uint256)"}
    results=[]
    for op in pilot["calls"]:
        args=[str(x).lower() if isinstance(x,bool) else str(x) for x in op["args"]]
        r=send(signatures[op["function"]],*args);results.append(r);print(json.dumps(r),flush=True)
    region=pair[0]["region"]
    for e in pair:
        t=e["tokenId"];uri=e["registration"]["args"][2];image=e["registration"]["args"][3]
        mh=cast("keccak",cast("from-utf8",uri))
        assert words(call("editions(uint256)",t))==[mh[2:],image[2:]]
        assert call("editionRegion(uint256)",t)==region
        assert number(call("randomEligible(uint256)",t))==1
        assert int(words(call("mintOffers(uint256)",t))[0],16)==750000*10**18
        decoded=cast("abi-decode","f()(uint256,string)",call("mintOffers(uint256)",t))
        assert uri in decoded
        assert number(call("reservedEdition(uint256)",t))==0
    for p in (ZERO,region):
        assert number(call("availableInPool(bytes32)",p))==2
        assert {number(call("poolTokenAt(bytes32,uint256)",p,i)) for i in (0,1)}=={1,2}
    assert number(call("keyMintEnabled()"))==number(call("randomMintEnabled()"))==number(call("issuedCount()"))==0
    out={"status":"local_fork_pilot_pass_not_mainnet_approval","collection":COL,"forkBlock":65482752,"tokens":[1,2],"calls":results,"sumGasUsed":sum(x["gasUsed"] for x in results),"mintFlags":False,"note":"Sequential local calls, not actual wallet atomic batch gas estimate."}
    print(json.dumps(out),flush=True)
    with open("/tmp/inventory-pilot-evidence.json","w") as f:json.dump(out,f,indent=2)
if __name__=="__main__":main()
