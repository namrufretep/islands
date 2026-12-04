import hashlib,json,pathlib,subprocess,urllib.request
TX="0x658f5b77c7b5281b2b84c3c97b5d0232f7e8380659fbc6646ced915e35198e8a"
OWNER="0xfc5708cb64604dcf6f62de5d63a051ed577e10c1"
KEY="0xb0ca1e094a1779018b194ac6151ece8d6f05db07"
SOURCE="239f013df8499a03fdfc32f6370aee867062363b"
CREATION="90d7e7be5a0a1e71ecf2c834c47c6a7f1ed6f96dafa285aa5aa4284c26646391"
RUNTIME="de6dd487ee7bfe84578e8b3a387f67becde622b32dfefaead169db593053fd82"
sha=lambda h:hashlib.sha256(bytes.fromhex(h.removeprefix("0x"))).hexdigest()
def rpc(u,m,p=[]):
    assert m in {"eth_chainId","eth_getTransactionByHash","eth_getTransactionReceipt","eth_getBlockByNumber","eth_getCode","eth_call","eth_estimateGas","eth_getBalance","eth_gasPrice"}
    req=urllib.request.Request(u,json.dumps({"jsonrpc":"2.0","id":1,"method":m,"params":p}).encode(),{"Content-Type":"application/json","Accept":"application/json","User-Agent":"ISLANDS-ReadOnly-Review/1.0"})
    with urllib.request.urlopen(req,timeout=35) as f:r=json.load(f)
    if "error" in r:raise RuntimeError(str(r["error"]))
    return r["result"]
def sig(s):return subprocess.check_output(["cast","sig",s],text=True).strip()
def read(u,a,s,b):return rpc(u,"eth_call",[{"to":a,"data":sig(s)},b])
p=pathlib.Path("unsigned-package/registration-batches.json")
bundle=json.loads(p.read_text())
assert bundle["sourceCommit"]==SOURCE and bundle["chainId"]==8453 and bundle["collection"] is None
seen=set()
for i,b in enumerate(bundle["batches"],1):
    assert b["number"]==i and sha(b["calldata"])==b["sha256"] and b["calldata"][:10]==sig("registerIslandBatch((uint256,bytes32,bytes32,bytes32)[])")
    raw=bytes.fromhex(b["calldata"][10:]);n=len(b["islands"])
    assert 1<=n<=16 and len(raw)==64+128*n and int.from_bytes(raw[:32],"big")==32 and int.from_bytes(raw[32:64],"big")==n
    for j,k in enumerate(b["islands"]):
        row=raw[64+j*128:64+(j+1)*128]
        assert int.from_bytes(row[:32],"big")==k and k>0 and k not in seen and all(any(row[t:t+32]) for t in (32,64,96))
        seen.add(k)
assert len(bundle["batches"])==32 and len(seen)==504
print("Registration payload SHA-256:",hashlib.sha256(p.read_bytes()).hexdigest(),flush=True)
report={"sourceCommit":SOURCE,"registrationFileSha256":hashlib.sha256(p.read_bytes()).hexdigest(),"batches":32,"islands":504,"editions":1008,"transaction":TX,"observations":[],"transactionSent":False}
for u in ["https://mainnet.base.org","https://base.publicnode.com"]:
    assert int(rpc(u,"eth_chainId"),16)==8453
    tx=rpc(u,"eth_getTransactionByHash",[TX]);rc=rpc(u,"eth_getTransactionReceipt",[TX])
    assert tx and rc and tx["hash"].lower()==TX and rc["transactionHash"].lower()==TX
    assert tx["from"].lower()==OWNER and tx["to"] is None and int(tx["nonce"],16)==18394 and int(tx["value"],16)==0 and sha(tx["input"])==CREATION and int(rc["status"],16)==1
    a=rc["contractAddress"].lower();block=rc["blockNumber"]
    assert rpc(u,"eth_getBlockByNumber",[block,False])["hash"]==rc["blockHash"]
    assert sha(rpc(u,"eth_getCode",[a,block]))==RUNTIME
    assert read(u,a,"owner()",block)[-40:].lower()==OWNER[2:]
    assert read(u,a,"KEY()",block)[-40:].lower()==KEY[2:]
    pool="0x"+read(u,a,"rewardPool()",block)[-40:].lower()
    assert pool!="0x"+"00"*20 and rpc(u,"eth_getCode",[pool,block])!="0x"
    assert read(u,pool,"collection()",block)[-40:].lower()==a[2:]
    assert read(u,pool,"creator()",block)[-40:].lower()==OWNER[2:]
    assert all(int(read(u,a,f,block),16)==0 for f in ["keyMintEnabled()","randomMintEnabled()","pendingDraws()","issuedCount()"])
    tip=rpc(u,"eth_getBlockByNumber",["finalized",False])
    obs={"rpc":u,"collection":a,"rewardPool":pool,"block":int(block,16),"blockHash":rc["blockHash"],"finalizedTip":int(tip["number"],16),"finalized":int(tip["number"],16)>=int(block,16)}
    print(json.dumps(obs),flush=True);report["observations"].append(obs)
a,b=report["observations"]
for k in ["collection","rewardPool","block","blockHash"]:assert a[k]==b[k]
report["finalized"]=a["finalized"] and b["finalized"]
if report["finalized"]:
    report["firstBatchSimulation"]=[]
    for o in report["observations"]:
        u=o["rpc"];a=o["collection"]
        assert all(int(read(u,a,f,"latest"),16)==0 for f in ["keyMintEnabled()","randomMintEnabled()","pendingDraws()","issuedCount()"])
        assert read(u,a,"owner()","latest")[-40:].lower()==OWNER[2:]
        tx={"from":OWNER,"to":a,"data":bundle["batches"][0]["calldata"],"value":"0x0"}
        assert rpc(u,"eth_call",[tx,"latest"])=="0x"
        gas=int(rpc(u,"eth_estimateGas",[tx]),16);price=int(rpc(u,"eth_gasPrice"),16)
        report["firstBatchSimulation"].append({"rpc":u,"gas":gas,"executionFeeWei":str(gas*price),"balanceWei":str(int(rpc(u,"eth_getBalance",[OWNER,"latest"]),16))})
print(json.dumps(report,indent=2),flush=True)
pathlib.Path("registration-preflight.json").write_text(json.dumps(report,indent=2)+"\n")
