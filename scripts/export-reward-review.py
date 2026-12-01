"""Build unsigned reward review artifacts only. Never exports to public/deploy-review."""
import hashlib
import json
import os
import pathlib
import subprocess

root = pathlib.Path(__file__).resolve().parents[1]
out = root / 'reward-review'
out.mkdir(exist_ok=True)
build = root / 'out'
commit = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip()
if os.environ.get('GITHUB_SHA', commit) != commit:
    raise SystemExit('Commit mismatch')
sources = {}
for path in sorted((root / 'contracts').glob('*.sol')):
    sources[str(path.relative_to(root))] = hashlib.sha256(path.read_bytes()).hexdigest()
for rel in ['foundry.toml', 'scripts/export-reward-review.py', '.github/workflows/reward-candidate.yml']:
    sources[rel] = hashlib.sha256((root / rel).read_bytes()).hexdigest()
deps = {}
for name in ['openzeppelin-contracts', 'forge-std']:
    path = root / 'lib' / name
    deps[name] = subprocess.check_output(['git','rev-parse','HEAD'], cwd=path, text=True).strip()
    if not (path / '.git').exists():
        raise SystemExit('Dependency commit not independently pinned')
def extract(name, constructor_bytes):
    data = json.loads((build / (name + '.sol') / (name + '.json')).read_text())
    creation = bytes.fromhex(data['bytecode']['object'].removeprefix('0x'))
    runtime = bytes.fromhex(data['deployedBytecode']['object'].removeprefix('0x'))
    assert creation and runtime
    assert len(creation)+constructor_bytes <= 49152, 'Initcode exceeds EIP-3860'
    assert len(runtime) <= 24576, 'Runtime exceeds EIP-170'
    return {'abi':data['abi'],'creationTemplate':'0x'+creation.hex(),
        'creationTemplateSha256':hashlib.sha256(creation).hexdigest(),
        'runtimeTemplate':'0x'+runtime.hex(),
        'runtimeTemplateSha256':hashlib.sha256(runtime).hexdigest(),
        'immutableReferences':data['deployedBytecode'].get('immutableReferences',{}),
        'initcodeTemplateBytes':len(creation),'constructorArgumentBytes':constructor_bytes,
        'runtimeBytes':len(runtime)}
manifest = {'status':'review_only_not_deployed','sourceCommit':commit,'chainId':8453,
    'compiler':'0.8.24','optimizerRuns':1,'viaIR':True,'dependencies':deps,
    'sourceSha256':sources,'rankingVerifier':None,'creationTransactionData':None,
    'ownerApproval':False,'publicMintApproved':False,'independentReview':'pending',
    'collection':extract('IslandsRewardLaunch',32),'pool':extract('IslandsRewardPool',128)}
(out/'reward-candidate.json').write_text(json.dumps(manifest,sort_keys=True,separators=(',',':'))+'\n')
print('UNSIGNED REVIEW ONLY:',commit)
for name in ['collection','pool']:
    a=manifest[name]
    print(name, 'runtime bytes',a['runtimeBytes'],'initcode bytes with args',a['initcodeTemplateBytes']+a['constructorArgumentBytes'],'template SHA256',a['creationTemplateSha256'])
