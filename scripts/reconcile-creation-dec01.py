"""Read-only reconciliation of direct creator-wallet contract creation around 1 Dec 2026."""
import datetime as dt, hashlib, json, time, urllib.parse, urllib.request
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
    heads=[block(u,"finalized") for u in RPCS]
    upper=min(int(b["number"],16) for b in heads)
    final=[block(u,upper) for u in RPCS]
    assert final[0]["hash"]==final[1]["hash"],"finalized block disagreement"
    assert int(final[0]["timestamp"],16)>=START,"start not finalized"
    start=first_block(RPCS[0],START,upper)
    end=first_block(RPCS[0],END,upper)-1 if int(final[0]["timestamp"],16)>=END else upper
    assert start>0 and end>=start
    for n in (start-1,start,end):
        pair=[block(u,n) for u in RPCS]
        assert pair[0]["hash"]==pair[1]["hash"],"boundary disagreement"
    assert int(block(RPCS[1],start-1)["timestamp"],16)<START<=int(block(RPCS[1],start)["timestamp"],16)
    if end<upper:
        assert int(block(RPCS[1],end)["timestamp"],16)<END<=int(block(RPCS[1],end+1)["timestamp"],16)
    bounds=[(nonce(u,start-1),nonce(u,end)) for u in RPCS]
    assert bounds[0]==bounds[1],"historical nonce disagreement"
    a,b=bounds[0]; assert 0<=b-a<=2000,"unexpected nonce range"
    print(json.dumps({"startBlock":start,"endBlock":end,"nonceStart":a,"nonceEnd":b,"directOutgoingExpected":b-a}),flush=True)
    by_nonce={}
    for page in range(1,101):
        query=urllib.parse.urlencode({"module":"account","action":"txlist","address":ADDRESS,"startblock":start,"endblock":end,"page":page,"offset":100,"sort":"asc"})
        response=request("https://base.blockscout.com/api?"+query)
        rows=response.get("result")
        if not isinstance(rows,list):raise RuntimeError("explorer returned non-list")
        for t in rows:
            if t.get("from","").lower()!=ADDRESS:continue
            n=int(t["nonce"]); assert a<=n<b
            if n in by_nonce:assert by_nonce[n]==t["hash"],"duplicate nonce"
            by_nonce[n]=t["hash"]
        if len(rows)<100:break
    else:raise RuntimeError("pagination limit reached")
    assert set(by_nonce)==set(range(a,b)),"incomplete explorer data; cannot conclude absence"
    creations=[]
    for n,h in sorted(by_nonce.items()):
        ts=[rpc(u,"eth_getTransactionByHash",h) for u in RPCS]
        t=ts[0]
        for k in ("hash","nonce","from","to","blockHash","blockNumber","input"):
            assert ts[0][k]==ts[1][k],f"RPC transaction disagreement: {k}"
        assert t["from"].lower()==ADDRESS and int(t["nonce"],16)==n and start<=int(t["blockNumber"],16)<=end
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
    print(json.dumps({"status":"complete_direct_outgoing_nonce_coverage","directOutgoingChecked":len(by_nonce),"directCreations":creations,"limitations":["Only direct top-level transactions sent by the specified wallet in the specified UTC window; not internal factory calls, other wallets, pending transactions or other dates.","No transaction sent or release approval."]},indent=2))
if __name__=="__main__":main()
