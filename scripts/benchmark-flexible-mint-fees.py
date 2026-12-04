"""Exact unsigned deployed creation payload; isolated Anvil only. Read-only Base fee quotes.
Mock KEY and mock Pyth execution are estimates, not live mint receipts."""
import hashlib,json,pathlib,subprocess,time,urllib.request
LOCAL="http://127.0.0.1:8545"
RPCS=["https://mainnet.base.org","https://base.publicnode.com"]
OWNER="0xfc5708cb64604dcf6f62de5d63a051ed577e10c1"
KEY="0xb0ca1e094a1779018b194ac6151ece8d6f05db07"
LIVE="0xa974c0e96393c6daf054fe0d7a9f16112eac0c8f"
PYTH="0x6E7D74FA7d5c90FEF9F0512987605a6d546181Bb"
GPO="0x420000000000000000000000000000000000000F"
ZERO="0x"+"00"*32; ZEROADDR="0x"+"00"*20
FEE=5*10**12
def rpc(url,method,params=[]):
    if url!=LOCAL:
        assert url in RPCS and method in {"eth_chainId","eth_gasPrice","eth_getBlockByNumber","eth_call"}
        time.sleep(.4)
    req=urllib.request.Request(url,json.dumps({"jsonrpc":"2.0","id":1,"method":method,"params":params}).encode(),{"Content-Type":"application/json","Accept":"application/json","User-Agent":"ISLANDS-ReadOnly-Review/1.0"})
    with urllib.request.urlopen(req,timeout=40) as f:r=json.load(f)
    if "error" in r:raise RuntimeError(str(r["error"]))
    return r["result"]
def cast(*a):return subprocess.check_output(["cast",*map(str,a)],text=True).strip()
def data(s,*args):return cast("calldata",s,*args)
def read(url,to,s,*args,at="latest"):return rpc(url,"eth_call",[{"to":to,"data":data(s,*args)},at])
def tx(sender,calldata,to=None,value=0):
    t={"from":sender,"data":calldata,"value":hex(value)}
    if to:t["to"]=to
    est=int(rpc(LOCAL,"eth_estimateGas",[t]),16);t["gas"]=hex(est+max(10000,est//5))
    h=rpc(LOCAL,"eth_sendTransaction",[t])
    for _ in range(100):
        r=rpc(LOCAL,"eth_getTransactionReceipt",[h])
        if r:break
        time.sleep(.1)
    assert r and int(r["status"],16)==1,(h,r)
    return r
def artifact(name,contract):return json.loads(pathlib.Path(f"out/{name}/{contract}.json").read_text())
assert int(rpc(LOCAL,"eth_chainId"),16)==8453 and "anvil" in rpc(LOCAL,"web3_clientVersion").lower()
accounts=rpc(LOCAL,"eth_accounts")
deployer,buyer,buyer2,buyer3=accounts[:4]
rpc(LOCAL,"anvil_impersonateAccount",[OWNER]);rpc(LOCAL,"anvil_setBalance",[OWNER,hex(10**20)])
key=artifact("KeyMintMocks.sol","MintTestKey")
rpc(LOCAL,"anvil_setCode",[KEY,key["deployedBytecode"]["object"]])
creation=pathlib.Path("unsigned-package/unsigned-creation.hex").read_text().strip()
assert hashlib.sha256(bytes.fromhex(creation[2:])).hexdigest()=="90d7e7be5a0a1e71ecf2c834c47c6a7f1ed6f96dafa285aa5aa4284c26646391"
nft=tx(deployer,creation)["contractAddress"]
raw=pathlib.Path("unsigned-package/registration-batches.json").read_bytes()
assert hashlib.sha256(raw).hexdigest()=="80311fc05c10faa8075dabb0604ae82bd7a34c299c18c542f7f6dadec3a0a21a"
batches=json.loads(raw)["batches"]
for b in batches:tx(OWNER,b["calldata"],nft)
assert int(read(LOCAL,nft,"availableInPool(bytes32)",ZERO),16)==1008
entropy=tx(deployer,artifact("IslandsRewardRandomMint.t.sol","MockRewardEntropy")["bytecode"]["object"])["contractAddress"]
provider="0x"+"00"*18+"1234"
for s,args in [("configureRandomness(address,address,uint32)",[entropy,provider,500000]),("setKeyMintEnabled(bool)",["true"]),("setRandomMintEnabled(bool)",["true"])]:
    tx(OWNER,data(s,*args),nft)
for b in [buyer,buyer2,buyer3]:tx(deployer,data("mint(address,uint256)",b,10**26),KEY)
rows=[]
def sample(mode,scenario,step,sender,to,s,*args,value=0):
    cd=data(s,*args);rec=tx(sender,cd,to,value)
    rows.append({"mode":mode,"scenario":scenario,"step":step,"gasUsed":int(rec["gasUsed"],16),"to":KEY if to==KEY else LIVE,"data":cd,"valueWei":str(value)})
    return rec
def approve(mode,scenario,b,p):
    sample(mode,scenario,"approval",b,KEY,"approve(address,uint256)",nft,p)
def direct(b,scenario,token):
    price=10**24
    if scenario=="first":approve("Destination",scenario,b,price*2)
    uri=f"https://islands-kappa.vercel.app/nft/{(token+1)//2:06d}-"+("S" if token%2==0 else "N")+".json"
    h=cast("keccak",uri)
    sample("Destination",scenario,"mint",b,nft,"mintWithToken(uint256,address,uint256,bytes32,address)",token,KEY,price,h,b)
def random(b,mode,scenario,region,price):
    if scenario=="first":approve(mode,scenario,b,price*2)
    sample(mode,scenario,"request",b,nft,"requestRandomMint(address,bytes32,address,uint256)",KEY,region,b,price,value=FEE)
    id=int(read(LOCAL,nft,"drawCount()"),16)
    tx(deployer,data("fulfill(address,uint64,uint256)",nft,id,7),entropy)
    sample(mode,scenario,"allocate",deployer,nft,"allocateRandomMint(uint256)",id)
    sample(mode,scenario,"claim",deployer,nft,"claimRandomMint(uint256,address)",id,ZEROADDR)
first=batches[0]["islands"][0]
region="0x"+batches[0]["calldata"][10+128+64:10+128+128]
direct(buyer,"first",first*2-1)
direct(buyer,"repeat",first*2)
random(buyer2,"Discovery","first",ZERO,350000*10**18)
random(buyer2,"Discovery","repeat",ZERO,350000*10**18)
random(buyer3,"Expedition","first",region,600000*10**18)
random(buyer3,"Expedition","repeat",region,600000*10**18)
assert int(read(LOCAL,nft,"issuedCount()"),16)==6
assert int(read(LOCAL,nft,"availableInPool(bytes32)",ZERO),16)==1002
# EIP-1559 unsigned transaction encoding for L1 gas oracle, with realistic addresses and length.
def be(n):return n.to_bytes((n.bit_length()+7)//8,"big")
def rlp(x):
    if isinstance(x,int):x=be(x)
    if isinstance(x,list):
        p=b"".join(rlp(v) for v in x);off=0xc0
    else:
        p=x;off=0x80
        if len(p)==1 and p[0]<128:return p
    if len(p)<56:return bytes([off+len(p)])+p
    l=be(len(p));return bytes([off+55+len(l)])+l+p
def quote(url):
    assert int(rpc(url,"eth_chainId"),16)==8453
    block=rpc(url,"eth_getBlockByNumber",["latest",False])
    at=block["number"];gasprice=int(rpc(url,"eth_gasPrice"),16)
    provider="0x"+read(url,PYTH,"getDefaultProvider()",at=at)[-40:]
    oracle=int(read(url,PYTH,"getFeeV2(address,uint32)",provider,500000,at=at),16)
    result=[]
    for i,r in enumerate(rows):
        cd=r["data"]
        # Replace locally deployed collection address in the approval payload; actual collection address in transaction envelope.
        if r["step"]=="approval":cd=cd.lower().replace(nft[2:].lower(),LIVE[2:])
        unsigned=b"\x02"+rlp([8453,i,gasprice//10,gasprice*2,r["gasUsed"]*12//10,bytes.fromhex(r["to"][2:]),oracle if r["step"]=="request" else 0,bytes.fromhex(cd[2:]),[]])
        l1=int(read(url,GPO,"getL1Fee(bytes)","0x"+unsigned.hex(),at=at),16)
        execution=r["gasUsed"]*gasprice
        result.append({"mode":r["mode"],"scenario":r["scenario"],"step":r["step"],"gasUsed":r["gasUsed"],"executionWei":str(execution),"l1Wei":str(l1),"oracleWei":str(oracle if r["step"]=="request" else 0),"totalWei":str(execution+l1+(oracle if r["step"]=="request" else 0))})
    totals=[]
    for mode in ["Destination","Discovery","Expedition"]:
        for sc in ["first","repeat"]:
            rr=[r for r in result if r["mode"]==mode and r["scenario"]==sc]
            totals.append({"mode":mode,"scenario":sc,"totalWei":str(sum(int(r["totalWei"]) for r in rr)),"gasUsed":sum(r["gasUsed"] for r in rr)})
    return {"rpc":url,"block":int(at,16),"gasPriceWei":str(gasprice),"pythDefaultProvider":provider,"pythFeeWei":str(oracle),"rows":result,"totals":totals}
report={"scope":"local exact deployed creation payload; real inventory; mock KEY and Pyth execution; read-only live L1 and Pyth fee estimates; no live broadcasts","localRows":[{k:v for k,v in r.items() if k not in ["data","to"]} for r in rows],"quotes":[],"quoteErrors":[],"limitations":["Mock execution does not model actual KEY/Pyth gas or smart wallets; no paymaster overhead, operator fee, discount signatures, recovery, or reward-round-boundary cases; fee quote uses default provider and 500000 callback gas, not a confirmed live ISLANDS randomness configuration."]}
print(json.dumps({"localRows":report["localRows"]},indent=2),flush=True)
for u in RPCS:
    try:report["quotes"].append(quote(u))
    except Exception as e:report["quoteErrors"].append({"rpc":u,"error":str(e)})
print(json.dumps(report,indent=2),flush=True)
pathlib.Path("security-reports").mkdir(exist_ok=True)
pathlib.Path("security-reports/flexible-mint-fees.json").write_text(json.dumps(report,indent=2)+"\n")
assert len(report["quotes"])==2,"Live fee quote incomplete"
