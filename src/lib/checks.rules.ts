export type CheckProgress = { phase: "running" | "finished"; position: number; name: string; description: string; pass?: boolean; detail?: string };
const FINANCIAL_DESCRIPTIONS: Record<string, string> = {
  "Block learning: completion, history and privacy": "Exercise completed-plan insertion, deduplication, late reportable outcomes, suppression, single-flight claims and immutable connection history inside a rolled-back transaction. No AI calls or retained demo changes.",
  "Cost breakdown reproduces": "Read the latest T12 run; reconstruct every time-cost line from its stored drivers, members, salary and assumptions, and compare each line and the team total within one cent. No writes.",
  "Financial rules match the known case": "Run the deterministic impact formula with the documented Test A inputs and compare the computed total with the hand-verified figure.",
  "Financial run reproduces from stored inputs": "Recompute impact and attribution from the latest stored T12 run's own inputs and trace, without writing anything, and compare every figure.",
  "Financial impact never changes block ranking": "Hash the block portfolio ranking, run the T12 financial calculation, hash again, and require the hashes and the run's own ranking validator to agree.",
  "Financial data is not exposed": "Ask the database which roles can read each financial table and view, and which sensitive columns the financial views expose.",
  "Suppressed teams stay hidden": "For every team whose engagement comparison is suppressed, verify its latest run is suppressed with no figures.",
};
export function checkDescription(suite: string, name: string) {
  if (suite === "coach") return "Send the stated test input through the real Coach flow, then verify routing, session state and the returned safety decision.";
  if (suite === "engine") return FINANCIAL_DESCRIPTIONS[name] ?? "Read reportable team data and the current block library, execute deterministic rules, then compare the actual result with this requirement.";
  return `Execute this ${suite} case against the live service and verify its actual response and trace. AI calls may consume credits.`;
}
export function sanitizeBrowserReport(r: {message:string;stack?:string|undefined;path?:string|undefined;source?:string|undefined;userAgent?:string|undefined}) {
  const cleanup=/not a function/i.test(r.message)&&/coach|ChatPanel/i.test(`${r.path} ${r.stack}`);
  const category=cleanup?"coach_cleanup":/ChunkLoadError|dynamically imported module|Failed to fetch.*module/i.test(r.message)?"asset_loading":/TypeError/i.test(`${r.message} ${r.stack}`)?"type_error":"browser_error";
  // Do not retain arbitrary exception messages, query strings, URLs or user content.
  const message=cleanup?"TypeError: effect cleanup is not a function":category==="asset_loading"?"Application module could not be loaded":category==="type_error"?"Browser TypeError":"Browser runtime error";
  const path=(r.path??"/").split(/[?#]/)[0]?.replace(/[^a-zA-Z0-9/_.$-]/g,"").slice(0,120)||"/";
  const frames=(r.stack??"").split('\n').slice(1,9).map(l=>l.match(/(?:ChatPanel|[A-Za-z0-9_-]+\.(?:js|tsx?))(?::\d+(?::\d+)?)?/g)?.join(' ')).filter(Boolean).join('\n');
  const ua=r.userAgent??"";
  const browser=/Firefox\//.test(ua)?"Firefox":/Edg\//.test(ua)?"Edge":/Chrome\//.test(ua)?"Chrome":/Safari\//.test(ua)?"Safari":"Other";
  return {category,message,path,frames,browser,source:(r.source??"unknown").replace(/[^a-zA-Z0-9_-]/g,"").slice(0,60),fingerprint:`${category}:${path}:${frames}`.slice(0,400)};
}