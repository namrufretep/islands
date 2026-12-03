"""Read-only registration nonce recovery. Never signs or sends transactions."""
import json,urllib.request,time,hashlib,pathlib
OWNER="0xfc5708cb64604dcf6f62de5d63a051ed577e10c1"
COLLECTION="0xa974c0e96393c6daf054fe0d7a9f16112eac0c8f"
NONCE=18395
START=65648544
raw=pathlib.Path("unsigned-package/registration-batches.json").read_bytes()
assert hashlib.sha256(raw).hexdigest()=="80311fc05c10faa8075dabb0604ae82bd7a34c299c18c542f7f6dadec3a0a21a"
data=json.loads(raw)["batches"][0]["calldata"].lower()
def rpc(u,m,p=[]):
    assert m in {"eth_chainId","eth_getTransactionCount","eth_getBlockByNumber","eth_getTransactionReceipt","eth_call","eth_getBalance","eth_estimateGas","eth_gasPrice"}
    for attempt in range(4):
        time.sleep(.35)
        req=urllib.request.Request(u,json.dumps({"jsonrpc":"2.0","id":1,"method":m,"params":p}).encode(),{"Content-Type":"application/json","Accept":"application/json","User-Agent":"ISLANDS-ReadOnly-Review/1.0"})
        try:
            with urllib.request.urlopen(req,timeout=25) as f:r=json.load(f)
            if "error" in r:raise RuntimeError(str(r["error"]))
            return r["result"]
        except urllib.error.HTTPError as e:
            if e.code!=429 or attempt==3:raise
            time.sleep(2**attempt)
def check(u):
    assert int(rpc(u,"eth_chainId"),16)==8453
    tips={t:int(rpc(u,"eth_getBlockByNumber",[t,False])["number"],16) for t in ["latest","finalized"]}
    nonce={t:int(rpc(u,"eth_getTransactionCount",[OWNER,t]),16) for t in ["latest","pending","finalized"]}
    print(json.dumps({"rpc":u,"tips":tips,"nonce":nonce}),flush=True)
    result={"rpc":u,"tips":tips,"nonce":nonce}
    if nonce["latest"]>NONCE:
        lo,hi=START,tips["latest"]
        while lo<hi:
            mid=(lo+hi)//2
            n=int(rpc(u,"eth_getTransactionCount",[OWNER,hex(mid)]),16)
            if n>NONCE:hi=mid
            else:lo=mid+1
        b=rpc(u,"eth_getBlockByNumber",[hex(lo),True])
        matches=[t for t in b["transactions"] if t["from"].lower()==OWNER and int(t["nonce"],16)==NONCE]
        assert len(matches)==1
        t=matches[0];r=rpc(u,"eth_getTransactionReceipt",[t["hash"]])
        result["transaction"]={"hash":t["hash"],"block":lo,"blockHash":b["hash"],"finalized":lo<=tips["finalized"],"matchesBatch1":t["to"] is not None and t["to"].lower()==COLLECTION and t["input"].lower()==data and int(t["value"],16)==0,"status":int(r["status"],16)}
    # Query latest state without sending or clearing anything.
    result["balanceWei"]=int(rpc(u,"eth_getBalance",[OWNER,"latest"]),16)
    result["gasPriceWei"]=int(rpc(u,"eth_gasPrice"),16)
    result["contractState"]={}
    for name,selector in [("owner","8da5cb5b"),("keyMintEnabled","59edce0d"),("randomMintEnabled","6143fe33"),("pendingDraws","7788338e"),("issuedCount","0b0f7743"),("available","6987de20"+"0"*64)]:
        try:result["contractState"][name]=rpc(u,"eth_call",[{"to":COLLECTION,"data":"0x"+selector},"latest"])
        except Exception as e:result["contractState"][name]={"error":str(e)}
    tx={"from":OWNER,"to":COLLECTION,"data":data,"value":"0x0"}
    for m,p in [("eth_call",[tx,"latest"]),("eth_estimateGas",[tx])]:
        try:result[m]=rpc(u,m,p)
        except Exception as e:result[m]={"error":str(e)}
    print(json.dumps(result),flush=True)
    return result
report=[]
for u in ["https://mainnet.base.org","https://base.publicnode.com"]:
    try:report.append(check(u))
    except Exception as e:print(json.dumps({"rpc":u,"error":str(e)}),flush=True)
print(json.dumps({"report":report,"transactionSent":False},indent=2),flush=True)
assert len(report)==2
