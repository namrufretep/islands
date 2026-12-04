"""Read-only preflight for Pyth configuration. Never signs or sends transactions."""
import concurrent.futures,hashlib,json,pathlib,subprocess,time,urllib.request
RPCS=["https://mainnet.base.org","https://base.publicnode.com"]
COLLECTION="0xa974c0e96393c6daf054fe0d7a9f16112eac0c8f"
OWNER="0xfc5708cb64604dcf6f62de5d63a051ed577e10c1"
PYTH="0x6e7d74fa7d5c90fef9f0512987605a6d546181bb"
CALLBACK_GAS=500000
RUNTIME="de6dd487ee7bfe84578e8b3a387f67becde622b32dfefaead169db593053fd82"
def rpc(u,m,p=[]):
    assert m in {"eth_chainId","eth_getBlockByNumber","eth_getCode","eth_call","eth_estimateGas","eth_getTransactionCount","eth_getBalance","eth_gasPrice"}
    for i in range(5):
        time.sleep(.35)
        req=urllib.request.Request(u,json.dumps({"jsonrpc":"2.0","id":1,"method":m,"params":p}).encode(),{"Content-Type":"application/json","Accept":"application/json","User-Agent":"ISLANDS-ReadOnly-Review/1.0"})
        try:
            with urllib.request.urlopen(req,timeout=25) as f:j=json.load(f)
            if "error" in j:raise RuntimeError(str(j["error"]))
            return j["result"]
        except urllib.error.HTTPError as e:
            if e.code!=429 or i==4:raise
            time.sleep(2**i)
def cast(*a):return subprocess.check_output(["cast",*a],text=True).strip().lower()
def data(s,*args):return cast("calldata",s,*map(str,args))
def read(u,to,s,*args,at):
    return rpc(u,"eth_call",[{"to":to,"data":data(s,*args)},at])
def address(v):
    assert len(v)==66 and int(v,16)<2**160
    return "0x"+v[-40:]
def digest(code):return hashlib.sha256(bytes.fromhex(code[2:])).hexdigest()
def tips(u):
    assert int(rpc(u,"eth_chainId"),16)==8453
    return int(rpc(u,"eth_getBlockByNumber",["finalized",False])["number"],16)
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:at=hex(min(ex.map(tips,RPCS)))
def check(u):
    bh=rpc(u,"eth_getBlockByNumber",[at,False])["hash"]
    assert digest(rpc(u,"eth_getCode",[COLLECTION,at]))==RUNTIME
    assert address(read(u,COLLECTION,"owner()",at=at))==OWNER
    for s in ["keyMintEnabled()","randomMintEnabled()","pendingDraws()","issuedCount()"]:
        assert int(read(u,COLLECTION,s,at=at),16)==0,s
    assert int(read(u,COLLECTION,"availableInPool(bytes32)","0x"+"00"*32,at=at),16)==1008
    for s in ["entropy()","entropyProvider()","entropyCallbackGas()"]:
        assert int(read(u,COLLECTION,s,at=at),16)==0,s
    pythcode=rpc(u,"eth_getCode",[PYTH,at]);assert pythcode!="0x"
    provider=address(read(u,PYTH,"getDefaultProvider()",at=at));assert int(provider,16)>0
    fee=int(read(u,PYTH,"getFeeV2(address,uint32)",provider,CALLBACK_GAS,at=at),16)
    assert 0<fee<10**18
    payload=data("configureRandomness(address,address,uint32)",PYTH,provider,CALLBACK_GAS)
    tx={"from":OWNER,"to":COLLECTION,"data":payload,"value":"0x0"}
    for s in ["keyMintEnabled()","randomMintEnabled()","pendingDraws()","issuedCount()"]:
        assert int(read(u,COLLECTION,s,at="latest"),16)==0,s
    assert address(read(u,COLLECTION,"owner()",at="latest"))==OWNER
    assert address(read(u,PYTH,"getDefaultProvider()",at="latest"))==provider
    assert rpc(u,"eth_call",[tx,"latest"])=="0x"
    nonce=int(rpc(u,"eth_getTransactionCount",[OWNER,"latest"]),16)
    pending=int(rpc(u,"eth_getTransactionCount",[OWNER,"pending"]),16)
    assert nonce==pending
    gas=int(rpc(u,"eth_estimateGas",[tx]),16)
    gp=int(rpc(u,"eth_gasPrice"),16)
    balance=int(rpc(u,"eth_getBalance",[OWNER,"latest"]),16)
    assert balance>gas*gp
    return {"rpc":u,"block":at,"blockHash":bh,"provider":provider,"pythCodeHash":cast("keccak",pythcode),"feeWei":str(fee),"transaction":tx,"nonce":nonce,"gasEstimate":gas,"gasPriceWei":str(gp),"balanceWei":str(balance)}
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:rows=list(ex.map(check,RPCS))
for r in rows:print(json.dumps(r),flush=True)
for k in ["block","blockHash","provider","pythCodeHash","feeWei","transaction","nonce"]:assert rows[0][k]==rows[1][k],k
report={"chainId":8453,"status":"unsigned_review_only","officialSource":"https://docs.pyth.network/entropy/chainlist","callbackGas":CALLBACK_GAS,"observations":rows,"transactionSent":False,"publicMintEnabled":False,"securityApproved":False}
pathlib.Path("pyth-configuration-review.json").write_text(json.dumps(report,indent=2)+"\n")
print("Dual RPC configuration simulation passed; no transaction sent.",flush=True)
