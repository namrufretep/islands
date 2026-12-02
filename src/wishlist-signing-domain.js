// Signatures are scoped to one HTTPS hostname, never to a user-provided arbitrary URL.
export function signingDomain(host){
 if(typeof host!=='string'||host.length>253||!host.includes('.')||!host.split('.').every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)))throw Error('Invalid signing domain.');
 return host;
}
