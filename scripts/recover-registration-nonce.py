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
    assert m in {"eth_chainId","eth_getTransactionCount","eth_getBlockByNumber","eth_getTransactionReceipt","eth_call","eth_getBalance","eth_estimateGas","eth_gasPrice","eth_getLogs"}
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
    # Reconcile exact registered editions at a common finalized snapshot; no writes.
    at=hex(tips["finalized"])
    batch=json.loads(raw)["batches"][0]
    payload=data[10:]
    expected=[]
    for i,island in enumerate(batch["islands"]):
        row=payload[128+i*256:128+(i+1)*256]
        assert int(row[:64],16)==island
        for orient in [0,1]:
            tid=2*island-1+orient
            expected.append((tid,"0x"+row[64:128],row[128+orient*64:192+orient*64]))
    def w(n):return format(n,"064x")
    def grouped(calls):
        tuples=[]
        for cd in calls:
            tuples.append(COLLECTION[2:].rjust(64,"0")+w(0)+w(96)+w(len(cd)//2)+cd.ljust(((len(cd)+63)//64)*64,"0"))
        off=32*len(tuples);offsets=[]
        for t in tuples:offsets.append(w(off));off+=len(t)//2
        cd="0x82ad56cb"+w(32)+w(len(tuples))+"".join(offsets+tuples)
        response=rpc(u,"eth_call",[{"to":"0xca11bde05977b3631167028862be2a173976ca11","data":cd},at])[2:]
        def read(i):return int(response[2*i:2*i+64],16)
        assert read(0)==32 and read(32)==len(tuples)
        values=[]
        for i in range(len(tuples)):
            start=64+read(64+i*32);assert read(start)==1 and read(start+32)==64
            n=read(start+64);v=response[2*(start+96):2*(start+96+n)];assert len(v)==n*2
            values.append(v)
        return values
    confirmed=[]
    for i in range(0,len(expected),8):
        chunk=expected[i:i+8]
        vals=grouped([sig+w(tid) for tid,_,_ in chunk for sig in ["279c806e","db8d6a89","3449a852","b67c56d5"][:3]])
        for j,(tid,region,image) in enumerate(chunk):
            ed,reg,eligible=vals[3*j:3*j+3]
            confirmed.append({"tokenId":tid,"metadataHash":"0x"+ed[:64],"imageMatch":ed[64:]==image,"regionMatch":"0x"+reg==region,"eligible":int(eligible,16)==1})
    result["batch1"]={"finalizedBlock":tips["finalized"],"editions":confirmed,"exactImageRegionEligibilityMatches":sum(x["imageMatch"] and x["regionMatch"] and x["eligible"] and int(x["metadataHash"],16)!=0 for x in confirmed)}
    print(json.dumps({"rpc":u,"batch1":result["batch1"]}),flush=True)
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
