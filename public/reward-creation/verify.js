export const OWNER='0xfc5708cb64604dcf6f62de5d63a051ed577e10c1';
export const MANIFEST='a83b1fb70bf904dc54800880814eb08916fd25b0f3eec27a4743a79e42d56e40',CREATION='8263e38a1d27ec99a0a365cfdaab7f8b0ab517770aa2d8e071093aa8b203fceb',SOURCE='ae627e6dfbde38513e8226ace45973182966c842';
export async function verifyRewardManifest(raw,sha){
 if(await sha(raw)!==MANIFEST)throw Error('Manifest SHA-256 mismatch');
 const m=JSON.parse(new TextDecoder().decode(raw));
 if(m.status!=='review_only_not_deployed'||m.sourceCommit!==SOURCE||m.chainId!==8453||m.compiler!=='0.8.24'||m.optimizerRuns!==1||m.viaIR!==true||m.ownerApproval!==false||m.publicMintApproved!==false||m.rankingVerifier!==null||m.creationTransactionData!==null)throw Error('Unexpected candidate identity');
 const c=m.collection;
 if(!/^0x(?:[a-f0-9]{2})+$/i.test(c.creationTemplate)||c.constructorArgumentBytes!==32||c.runtimeBytes>24576||c.initcodeTemplateBytes+32>49152)throw Error('Invalid template');
 const data=c.creationTemplate+OWNER.slice(2).padStart(64,'0');
 const bytes=Uint8Array.from(data.slice(2).match(/../g),v=>parseInt(v,16));
 if(bytes.length!==c.initcodeTemplateBytes+32||await sha(bytes)!==CREATION)throw Error('Creation SHA-256 mismatch');
 return {dataBytes:bytes.length,data};
}
