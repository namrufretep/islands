"""Read-only registration nonce recovery. Never signs or sends transactions."""
import json,urllib.request,time,hashlib,pathlib,concurrent.futures,subprocess
OWNER="0xfc5708cb64604dcf6f62de5d63a051ed577e10c1"
COLLECTION="0xa974c0e96393c6daf054fe0d7a9f16112eac0c8f"
POOL="0x0f9cc51fe4d2196be5be4268a2f9bef55c3cc3ab"
KEY="0xb0ca1e094a1779018b194ac6151ece8d6f05db07"
RUNTIME="de6dd487ee7bfe84578e8b3a387f67becde622b32dfefaead169db593053fd82"
KEY_RUNTIME="de24eafdaa96bf9450651033c1382046da9d0b9c22df304cc01a0ff495b804fb"
raw=pathlib.Path("unsigned-package/registration-batches.json").read_bytes()
assert hashlib.sha256(raw).hexdigest()=="80311fc05c10faa8075dabb0604ae82bd7a34c299c18c542f7f6dadec3a0a21a"

def rpc(u,m,p=[]):
    assert m in {"eth_chainId","eth_getTransactionCount","eth_getBlockByNumber","eth_getTransactionReceipt","eth_call","eth_getBalance","eth_estimateGas","eth_gasPrice","eth_getLogs","eth_getCode"}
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
    package=json.loads(raw)
    for tag in ["latest","finalized"]:
        at=hex(tips[tag])
        expected=[]
        for batch in package["batches"]:
            payload=batch["calldata"][10:]
            for i,island in enumerate(batch["islands"]):
                row=payload[128+i*256:128+(i+1)*256]
                assert int(row[:64],16)==island
                for orient in [0,1]:
                    expected.append((batch["number"],2*island-1+orient,"0x"+row[64:128],row[128+orient*64:192+orient*64]))
        assert len(expected)==1008
        matches=0;empty=0;conflicts=[];bybatch={}
        for i in range(0,len(expected),16):
            chunk=expected[i:i+16]
            vals=grouped([sig+w(tid) for _,tid,_,_ in chunk for sig in ["279c806e","db8d6a89","3449a852"]])
            for j,(batch,tid,region,image) in enumerate(chunk):
                ed,reg,eligible=vals[3*j:3*j+3]
                if int(ed[:64],16)!=0 and ed[64:]==image and "0x"+reg==region and int(eligible,16)==1:
                    matches+=1;bybatch[batch]=bybatch.get(batch,0)+1
                elif int(ed,16)==0 and int(reg,16)==0 and int(eligible,16)==0:empty+=1
                else:conflicts.append(tid)
        available=int(rpc(u,"eth_call",[{"to":COLLECTION,"data":"0x6987de20"+"0"*64},at]),16)
        result[tag]={"block":tips[tag],"matches":matches,"empty":empty,"conflicts":conflicts,"available":available,"byBatch":bybatch}
        print(json.dumps({"rpc":u,"tag":tag,**result[tag]}),flush=True)
    result["closedState"]={}
    for name,selector in [("owner","8da5cb5b"),("keyMintEnabled","59edce0d"),("randomMintEnabled","6143fe33"),("pendingDraws","7788338e"),("issuedCount","0b0f7743")]:
        result["closedState"][name]=rpc(u,"eth_call",[{"to":COLLECTION,"data":"0x"+selector},"latest"])
    # Read actual deployed configuration, without signing or submitting anything.
    at=hex(tips["finalized"])
    def cast(*args):
        return subprocess.check_output(["cast",*args],text=True).strip().lower()
    def read(address,s,args=""):
        return rpc(u,"eth_call",[{"to":address,"data":cast("sig",s)+args},at])
    def address(v):
        assert len(v)==66
        return "0x"+v[-40:]
    def number(v):return int(v,16)
    code={}
    for label,addr in [("collection",COLLECTION),("pool",POOL),("key",KEY)]:
        runtime=rpc(u,"eth_getCode",[addr,at]);assert runtime!="0x"
        code[label]={"address":addr,"sha256":hashlib.sha256(bytes.fromhex(runtime[2:])).hexdigest(),"keccak256":cast("keccak",runtime)}
    assert code["collection"]["sha256"]==RUNTIME
    assert code["key"]["sha256"]==KEY_RUNTIME
    assert address(read(COLLECTION,"owner()"))==OWNER and address(read(COLLECTION,"CREATOR()"))==OWNER
    assert address(read(COLLECTION,"KEY()"))==KEY and address(read(COLLECTION,"rewardPool()"))==POOL
    assert address(read(POOL,"collection()"))==COLLECTION and address(read(POOL,"creator()"))==OWNER
    decimals=number(read(KEY,"decimals()"));assert decimals==18
    payment=read(COLLECTION,"payments(address)",KEY[2:].rjust(64,"0"))[2:]
    assert len(payment)==256
    enabled,discovery,expedition,destination=[int(payment[i:i+64],16) for i in range(0,256,64)]
    assert enabled in [0,1]
    roundid=number(read(POOL,"openRound()"))
    policy=read(POOL,"roundPolicy(uint256)",w(roundid))[2:]
    bps,target,off,startpaid=[int(policy[i:i+64],16) for i in range(0,256,64)]
    assert off==128
    n=int(policy[off*2:off*2+64],16);assert 1<=n<=10
    shares=[int(policy[off*2+64+i*64:off*2+128+i*64],16) for i in range(n)]
    result["liveConfig"]={"code":code,"keyDecimals":decimals,"payment":{"enabled":bool(enabled),"pricesAtoms":[str(discovery),str(expedition),str(destination)]},"reward":{"round":roundid,"contributionBps":bps,"target":target,"sharesBps":shares,"startPaid":startpaid,"paidPurchases":number(read(POOL,"paidPurchases()"))},"discountVerifier":address(read(COLLECTION,"discountVerifier()")),"entropy":address(read(COLLECTION,"entropy()")),"entropyProvider":address(read(COLLECTION,"entropyProvider()")),"entropyCallbackGas":number(read(COLLECTION,"entropyCallbackGas()"))}
    print(json.dumps(result),flush=True)
    return result
report=[]
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as executor:
    futures={executor.submit(check,u):u for u in ["https://mainnet.base.org","https://base.publicnode.com"]}
    for future,u in futures.items():
        try:report.append(future.result())
        except Exception as e:print(json.dumps({"rpc":u,"error":str(e)}),flush=True)
print(json.dumps({"report":report,"transactionSent":False},indent=2),flush=True)
assert len(report)==2

assert report[0]["liveConfig"]==report[1]["liveConfig"],"Independent configuration disagreement"
cfg=report[0]["liveConfig"]
candidate={"chainId":8453,"collection":COLLECTION,"pool":POOL,"collectionCodeHash":cfg["code"]["collection"]["keccak256"],"poolCodeHash":cfg["code"]["pool"]["keccak256"],"assets":[{"address":KEY,"codeHash":cfg["code"]["key"]["keccak256"],"decimals":18,"label":"$KEY","reviewed":False}],"reviewed":False}
pathlib.Path("closed-live-mint-review.json").write_text(json.dumps({"configCandidate":candidate,"observations":report,"securityApproved":False,"transactionsEnabled":False,"transactionSent":False},indent=2)+"\n")
print("Draft configuration written; NOT approved, NOT activated.",flush=True)
assert all(x["latest"]["matches"]==1008 and x["latest"]["empty"]==0 and not x["latest"]["conflicts"] and x["latest"]["available"]==1008 for x in report),"Latest inventory incomplete"
assert all(x["finalized"]["matches"]==1008 and x["finalized"]["available"]==1008 and not x["finalized"]["conflicts"] for x in report),"Finalized inventory incomplete"
