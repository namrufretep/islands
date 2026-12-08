import {publicMatchCard,cardPng,cardHtml} from '../server/island-match-card.js';
export default async function handler(req,res){
 if(!['GET','HEAD'].includes(req.method))return res.status(405).end();
 const {id,theme,format,colors,appearance}=req.query||{};
 let model;try{model=publicMatchCard(id,theme,colors,appearance);}catch{res.setHeader('Cache-Control','no-store');return res.status(503).end();}
 if(!model||(format!==undefined&&format!=='png')){res.setHeader('Cache-Control','no-store');return res.status(404).end();}
 res.setHeader('Cache-Control','public, max-age=3600, s-maxage=86400');
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Content-Security-Policy',"default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'");
 if(format==='png'){res.setHeader('Content-Type','image/png');if(req.method==='HEAD')return res.status(200).end();try{return res.status(200).send(await cardPng(model));}catch{res.setHeader('Cache-Control','no-store');return res.status(500).end();}}
 res.setHeader('Content-Type','text/html; charset=utf-8');return req.method==='HEAD'?res.status(200).end():res.status(200).send(cardHtml(model));
}
