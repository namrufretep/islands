"""Unsigned v2 deployment and batch preparation; no transaction broadcast."""
import hashlib, json, os, pathlib, runpy, subprocess
helper=runpy.run_path("scripts/simulate-reward-creation.py")
rpc,bytecode,masked_runtime=helper["rpc"],helper["bytecode"],helper["masked_runtime"]
CREATOR,KEY=helper["CREATOR"],helper["KEY"]
sha=lambda x: hashlib.sha256(x).hexdigest()
def cast(*args):
    return subprocess.check_output(["cast",*map(str,args)],text=True).strip()
def main():
    a=json.loads(pathlib.Path("out/IslandsFlexibleLaunch.sol/IslandsFlexibleLaunch.json").read_text())
    p=json.loads(pathlib.Path("out/IslandsFlexibleRewardPool.sol/IslandsFlexibleRewardPool.json").read_text())
    creation=bytecode(a["bytecode"]["object"])
    runtime=bytecode(a["deployedBytecode"]["object"])
    pool=bytecode(p["deployedBytecode"]["object"])
    assert len(creation)<=49152 and len(runtime)<=24576 and len(pool)<=24576
    # The candidate constructor has no arguments.
    assert not any(x.get("type")=="constructor" and x.get("inputs") for x in a["abi"])
    plan=json.loads(pathlib.Path("public/launch/release-plan.json").read_text())
    rows={}
    for e in plan["editions"]:
        i,orientation=e["artwork_id"].split("-")
        row=rows.setdefault(int(i),{"region":e["mint_region"]})
        assert row["region"]==e["mint_region"] and orientation in ("N","S") and orientation not in row
        row[orientation]="0x"+e["image_sha256"]
        assert sha(pathlib.Path("public"+__import__("urllib.parse",fromlist=["urlparse"]).urlparse(e["image_url"]).path).read_bytes())==e["image_sha256"]
    assert len(rows)==504 and len(plan["editions"])==1008
    groups=sorted(rows.items()); batches=[]
    regions={v["region"]:cast("keccak",v["region"]) for v in rows.values()}
    for i in range(0,len(groups),16):
        group=groups[i:i+16]
        args="["+",".join("("+str(k)+","+regions[v["region"]]+","+v["N"]+","+v["S"]+")" for k,v in group)+"]"
        data=cast("calldata","registerIslandBatch((uint256,bytes32,bytes32,bytes32)[])",args)
        batches.append({"number":len(batches)+1,"islands":[k for k,v in group],"calldata":data,"sha256":sha(bytecode(data))})
    assert len(batches)==32
    out=pathlib.Path("security-reports/flexible-unsigned");out.mkdir(parents=True,exist_ok=True)
    manifest={"status":"unsigned_review_only_not_approved","chainId":8453,"sourceCommit":os.environ["GITHUB_SHA"],"creator":CREATOR,"key":KEY,"valueWei":"0","creationSha256":sha(creation),"creationBytes":len(creation),"runtimeTemplateSha256":sha(runtime),"runtimeBytes":len(runtime),"poolRuntimeBytes":len(pool),"islands":len(rows),"editions":1008,"batches":32,"publicMintApproved":False,"ownerApproval":False,"transactionSent":False}
    (out/"manifest.json").write_text(json.dumps(manifest,indent=2)+"\n")
    (out/"unsigned-creation.hex").write_text("0x"+creation.hex()+"\n")
    (out/"registration-batches.json").write_text(json.dumps({"status":"unsigned_review_only","chainId":8453,"collection":None,"sourceCommit":manifest["sourceCommit"],"batches":batches},indent=2)+"\n")
    print(json.dumps(manifest,indent=2),flush=True)
    # Live simulation at common finalized block. No signer and no write RPC.
    urls=("https://mainnet.base.org","https://base.publicnode.com")
    tips=[]
    for url in urls:
        assert int(rpc(url,"eth_chainId",[]),16)==8453
        tips.append(int(rpc(url,"eth_getBlockByNumber",["finalized",False])["number"],16))
    block=hex(min(tips))
    tx={"from":CREATOR,"data":"0x"+creation.hex(),"value":"0x0"}
    observations=[]
    for url in urls:
        header=rpc(url,"eth_getBlockByNumber",[block,False])
        code=bytecode(rpc(url,"eth_getCode",[KEY,block]))
        simulated=bytecode(rpc(url,"eth_call",[tx,block]))
        masked_runtime(simulated,runtime,a["deployedBytecode"]["immutableReferences"])
        observations.append({"rpc":url,"blockHash":header["hash"],"keyCodeSha256":sha(code),"runtimeSha256":sha(simulated),"nonce":int(rpc(url,"eth_getTransactionCount",[CREATOR,block]),16),"balanceWei":str(int(rpc(url,"eth_getBalance",[CREATOR,block]),16)),"estimatedGasLatest":str(int(rpc(url,"eth_estimateGas",[tx]),16))})
    for k in ("blockHash","keyCodeSha256","runtimeSha256","nonce","balanceWei"):
        assert observations[0][k]==observations[1][k],k
    result={"status":"read_only_simulation_not_security_approval","block":int(block,16),"creationSha256":manifest["creationSha256"],"observations":observations,"transactionSent":False}
    (out/"simulation.json").write_text(json.dumps(result,indent=2)+"\n")
    print(json.dumps(result,indent=2),flush=True)
if __name__=="__main__":main()
