import {evaluateRequest,normalizeRequest} from '../server/stake-verifier.js';
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).end();}
 let body;
 try{body=typeof req.body==='string'?JSON.parse(req.body):req.body;if(!body||JSON.stringify(body).length>4096)throw Error();normalizeRequest(body);}
 catch{return res.status(400).json({error:'Invalid staking request'});}
 try{return res.status(200).json(await evaluateRequest(body));}
 catch{return res.status(503).json({error:'Verified staking is currently unavailable. No discount quote was issued.'});}
}
