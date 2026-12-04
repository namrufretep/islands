// Explicit deployment-level gate, in addition to contract identity and feature flags.
// A missing, mistyped or preview mode cannot open payment paths in the main app.
export function releaseMode(env={}){
 const live=env.VITE_ISLANDS_RELEASE_MODE==='live';
 return Object.freeze({live,ownerTips:live&&env.VITE_ISLANDS_OWNER_TIPS_ENABLED==='true',
 recovery:live&&env.VITE_ISLANDS_RECOVERY_ENABLED==='true'});
}
