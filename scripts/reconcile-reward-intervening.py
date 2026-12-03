"""Read-only reconciliation of direct creator-wallet contract creation around 1 Dec 2026."""
import datetime as dt, hashlib, json, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from threading import Lock
ADDRESS="0xfc5708cb64604dcf6f62de5d63a051ed577e10c1"
RPCS=["https://mainnet.base.org","https://base-rpc.publicnode.com"]
DIGESTS={"legacy":"6b585c041f7812695a738fa28f7d4eae5a1db29e034852b7a99446e3b11a3e68","reward":"8263e38a1d27ec99a0a365cfdaab7f8b0ab517770aa2d8e071093aa8b203fceb"}
START=int(dt.datetime(2026,11,30,tzinfo=dt.timezone.utc).timestamp())
END=int(dt.datetime(2026,12,3,tzinfo=dt.timezone.utc).timestamp())
def request(url,body=None):
    req=urllib.request.Request(url,data=None if body is None else json.dumps(body).encode(),headers={"User-Agent":"ISLANDS-read-only-reconciliation/1.0","Content-Type":"application/json"})
    for n in range(3):
        try:
            with urllib.request.urlopen(req,timeout=25) as response:return json.load(response)
        except Exception:
            if n==2:raise
            time.sleep(2**n)
def rpc(url,method,*params):
    r=request(url,{"jsonrpc":"2.0","id":1,"method":method,"params":params})
    if "error" in r or r.get("result") is None:raise RuntimeError(method+" unavailable")
    return r["result"]
def block(url,n,full=False):return rpc(url,"eth_getBlockByNumber",hex(n) if isinstance(n,int) else n,full)
def first_block(url,target,upper):
    lo,hi=0,upper
    while lo<hi:
        mid=(lo+hi)//2
        if int(block(url,mid)["timestamp"],16)<target:lo=mid+1
        else:hi=mid
    return lo
def nonce(url,n):return int(rpc(url,"eth_getTransactionCount",ADDRESS,hex(n)),16)
def main():
    # Wait only for finalized nonce coverage of the four observed new nonces.
    deadline=time.monotonic()+1200
    while True:
        heads=[block(u,"finalized") for u in RPCS]
        upper=min(int(b["number"],16) for b in heads)
        counts=[nonce(u,upper) for u in RPCS]
        print(json.dumps({"finalizedBlock":upper,"finalizedNonces":counts,"targetNonce":18392}),flush=True)
        if counts[0]==counts[1] and counts[0]>=18392:break
        if time.monotonic()>=deadline:raise RuntimeError("Observed nonce range not yet finalized; do not unlock")
        time.sleep(30)
    final=[block(u,upper) for u in RPCS]
    assert final[0]["hash"]==final[1]["hash"],"finalized block disagreement"
    # Continue immediately after the previously fully reconciled block.
    start=65453772
    end=upper
    assert end>=start
    for n in (start-1,start,end):
        pair=[block(u,n) for u in RPCS]
        assert pair[0]["hash"]==pair[1]["hash"],"boundary disagreement"
    assert block(RPCS[0],start-1)["hash"]=="0xf0d07ceb8f337cc86119c4e479e2decd566239d19d99f26a50a600a738eb9ce9","Prior checkpoint changed"
    bounds=[(nonce(u,start-1),nonce(u,end)) for u in RPCS]
    assert bounds[0]==bounds[1],"historical nonce disagreement"
    a,b=bounds[0]; assert a==18388 and 0<=b-a<=2000,"unexpected nonce range"
    print(json.dumps({"startBlock":start,"endBlock":end,"nonceStart":a,"nonceEnd":b,"directOutgoingExpected":b-a}),flush=True)
    # Discover blocks with outgoing transactions by recursively splitting historical nonce
    # ranges. This avoids explorer API availability and verifies exact nonce coverage.
    by_nonce={}
    source=RPCS[0]
    lock=Lock()
    def visit(lo,hi,nlo,nhi):
        if nhi==nlo:return
        assert nhi>nlo and hi>lo,"nonmonotonic nonce history"
        if hi-lo==1:
            pair=[block(u,hi,True) for u in RPCS]
            assert pair[0]["hash"]==pair[1]["hash"],"transaction block disagreement"
            matches=[]
            for b in pair:
                matches.append({int(t["nonce"],16):t["hash"] for t in b["transactions"] if t.get("from","").lower()==ADDRESS})
            assert matches[0]==matches[1],"sender transaction disagreement"
            assert set(matches[0])==set(range(nlo,nhi)),"nonce change not explained by direct transactions"
            with lock:
                assert not (set(matches[0]) & set(by_nonce)),"overlapping transaction nonce"
                by_nonce.update(matches[0])
            return
        mid=(lo+hi)//2
        nmid=nonce(source,mid)
        assert nlo<=nmid<=nhi,"nonmonotonic historical nonce"
        visit(lo,mid,nlo,nmid)
        visit(mid,hi,nmid,nhi)
    # Split the interval at block heights supplied in the owner export. These are
    # optimization hints only; all intervening gaps are independently checked.
    hints=[64669552,64669607,64669715,64669743,64677358,64780898,64781127,64781211,64781427,64781516,64781693,64826436,64940671,64940704,64940829,64940856,65146532,65146725,65175468,65225021,65257892,65261816,65262498,65262530,65263952,65264173,65264540,65264563,65264989,65265072,65265164,65265240,65265401,65265550,65265698]
    cuts=sorted({start-1,end,*[x for h in hints for x in (h-1,h) if start-1<x<end]})
    with ThreadPoolExecutor(max_workers=6) as pool:
        counts=[a,*pool.map(lambda n:nonce(source,n),cuts[1:-1]),b]
        tasks=[(lo,hi,nlo,nhi) for lo,hi,nlo,nhi in zip(cuts,cuts[1:],counts,counts[1:]) if nlo!=nhi]
        assert all(x<=y for x,y in zip(counts,counts[1:])),"nonmonotonic partition"
        print(json.dumps({"partitionsWithTransactions":len(tasks),"parallelWorkers":6}),flush=True)
        for _ in pool.map(lambda args:visit(*args),tasks):pass
    assert set(by_nonce)==set(range(a,b)),"incomplete nonce coverage; cannot conclude absence"
    creations=[]
    for n,h in sorted(by_nonce.items()):
        ts=[rpc(u,"eth_getTransactionByHash",h) for u in RPCS]
        t=ts[0]
        for k in ("hash","nonce","from","to","blockHash","blockNumber","input"):
            assert ts[0][k]==ts[1][k],f"RPC transaction disagreement: {k}"
        assert t["from"].lower()==ADDRESS and int(t["nonce"],16)==n and start<=int(t["blockNumber"],16)<=end
        print(json.dumps({"observedNonce":n,"hash":h,"block":int(t["blockNumber"],16),"to":t["to"]}),flush=True)
        if t["to"] is not None:continue
        receipts=[rpc(u,"eth_getTransactionReceipt",h) for u in RPCS]
        for k in ("transactionHash","blockHash","status","contractAddress"):
            assert receipts[0][k]==receipts[1][k],f"receipt disagreement: {k}"
        assert receipts[0]["blockHash"]==t["blockHash"]
        digest=hashlib.sha256(bytes.fromhex(t["input"][2:])).hexdigest()
        label=next((k for k,v in DIGESTS.items() if v==digest),"unmatched")
        address=receipts[0]["contractAddress"]
        code_present=None
        if address and receipts[0]["status"]=="0x1":
            codes=[rpc(u,"eth_getCode",address,hex(end)) for u in RPCS]
            assert codes[0]==codes[1],"runtime disagreement"
            code_present=codes[0]!="0x"
        creations.append({"nonce":n,"hash":h,"block":int(t["blockNumber"],16),"receiptStatus":receipts[0]["status"],"contractAddress":address,"creationSha256":digest,"candidate":label,"codePresentAtEnd":code_present})
    pending=[int(rpc(u,"eth_getTransactionCount",ADDRESS,"pending"),16) for u in RPCS]
    latest=[int(rpc(u,"eth_getTransactionCount",ADDRESS,"latest"),16) for u in RPCS]
    print(json.dumps({"checkedThroughNonceExclusive":b,"pendingNonces":pending,"latestNonces":latest,"noUnreconciledNonceAtCheck":all(x==b for x in pending+latest),"endBlockHash":final[0]["hash"]}),flush=True)
    print(json.dumps({"status":"complete_direct_outgoing_nonce_coverage","directOutgoingChecked":len(by_nonce),"directCreations":creations,"limitations":["Only direct top-level transactions sent by the specified wallet in the specified UTC window; not internal factory calls, other wallets, pending transactions or other dates.","No transaction sent or release approval."]},indent=2))
if __name__=="__main__":main()
