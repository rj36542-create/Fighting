import { getFighter, listAllFighters, listStarterFighters } from '../fighters/registry';

/** Persistent Season 1 standings. Existing real v2 records are migrated;
 * legacy rating values are deliberately ignored and never stored again. */
export const LB_STORAGE_KEY = 'arena_chaos_leaderboard_v2';
export interface FighterRecord { wins:number; losses:number; streak:number; comebacks?:number; newFirst?:boolean }
export interface LeaderboardData {
  version:number; updatedAt:string; season:1;
  records:Record<string,FighterRecord>; remaining:string[];
}
export interface RankedEntry extends FighterRecord {
  tag?:string;rank:number;id:string;name:string;title:string;color:string;accent:string;
}
export interface MatchResultSummary {
  winnerId:string;loserId:string;winnerName:string;loserName:string;
  winnerRankBefore:number;winnerRankAfter:number;loserRankBefore:number;loserRankAfter:number;
  rankUp:boolean;streakBefore:number;streakAfter:number;
  seasonBefore:1;seasonAfter:1;seasonReset:false;
  nextMatchup:[string,string]|null;remaining:string[];
}
const emptyRecord=():FighterRecord=>({wins:0,losses:0,streak:0});
const fighterIdsAvailable=()=>listAllFighters().map(d=>d.id);
export const starterIds=()=>listStarterFighters().map(d=>d.id);
export function defaultLeaderboard():LeaderboardData {
  return {version:3,updatedAt:'2026-12-31T00:00:00.000Z',season:1,
    records:Object.fromEntries(fighterIdsAvailable().map(id=>[id,emptyRecord()])),remaining:starterIds()};
}
export function cloneLeaderboard(data:LeaderboardData):LeaderboardData {
  return {version:3,updatedAt:data.updatedAt,season:1,records:Object.fromEntries(Object.entries(data.records).map(([id,r])=>[id,{...r}])),remaining:[...data.remaining]};
}
const clean=(n:unknown)=>typeof n==='number'&&Number.isFinite(n)?Math.max(0,Math.round(n)):0;
export function normalizeLeaderboard(raw:Partial<LeaderboardData>|null|undefined):LeaderboardData {
  const out=defaultLeaderboard();
  if(!raw||typeof raw!=='object')return out;
  if(typeof raw.updatedAt==='string')out.updatedAt=raw.updatedAt;
  const known=new Set(fighterIdsAvailable());
  for(const [id,r] of Object.entries(raw.records??{})){
    if(!known.has(id)||!r)continue;
    const wins=clean(r.wins);out.records[id]={wins,losses:clean(r.losses),streak:Math.min(wins,clean(r.streak)),comebacks:clean(r.comebacks),newFirst:!!r.newFirst};
  }
  if(Array.isArray(raw.remaining))out.remaining=[...new Set(raw.remaining.filter(id=>known.has(id)))];
  // Never show a fighter in STILL IN THE ARENA once they have played this
  // season (wins + losses > 0). Legacy saves could keep played ids queued.
  out.remaining=out.remaining.filter(id=>(out.records[id]?.wins??0)+(out.records[id]?.losses??0)===0);
  if(out.remaining.length<2)out.remaining=unplayedIds(out);
  return out;
}
/** Fighters who have not yet played in the current season, in roster order. */
export function unplayedIds(data:LeaderboardData):string[]{
  const ids=fighterIdsAvailable();
  const out=ids.filter(id=>(data.records[id]?.wins??0)+(data.records[id]?.losses??0)===0);
  return out.length>=2?out:[...ids];
}
export async function fetchLeaderboardData():Promise<LeaderboardData>{return defaultLeaderboard();}
export function loadLeaderboardFromStorage():LeaderboardData {
  try {return normalizeLeaderboard(JSON.parse(localStorage.getItem(LB_STORAGE_KEY)??'null'));}
  catch{return defaultLeaderboard();}
}
export function saveLeaderboardToStorage(data:LeaderboardData):void {
  try{localStorage.setItem(LB_STORAGE_KEY,JSON.stringify(cloneLeaderboard(data)));}catch{/* offline in-memory fallback */}
}
export function clearStoredLeaderboard():void {try{localStorage.removeItem(LB_STORAGE_KEY);}catch{/* ignore */}}
export function rankedEntries(data:LeaderboardData):RankedEntry[]{
  const list:RankedEntry[]=[];
  for(const [id,rec] of Object.entries(data.records)){
    const def=getFighter(id);
    if(!def||rec.wins+rec.losses===0)continue;
    list.push({rank:0,id,name:def.name,title:def.title,color:def.color,accent:def.accent,...rec});
  }
  list.sort((a,b)=>b.wins-a.wins||b.streak-a.streak||a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
  list.forEach((r,i)=>{r.rank=i+1;r.tag=r.newFirst&&i===0?'NEW #1':r.comebacks?'COMEBACK KING':r.streak>=3?'HOT STREAK':r.wins>=2&&!r.losses?'UNDEFEATED':undefined;});
  return list;
}
export function rankMap(data:LeaderboardData):Record<string,number>{return Object.fromEntries(rankedEntries(data).map(r=>[r.id,r.rank]));}
export function rankOf(data:LeaderboardData,id:string):number|null{return rankedEntries(data).find(r=>r.id===id)?.rank??null;}
function nextFromRemaining(remaining:string[]):[string,string]|null{
  const ready=remaining.filter(id=>!!getFighter(id));
  if(ready.length>=2)return [ready[0],ready[1]];
  const starters=starterIds();return starters.length>=2?[starters[0],starters[1]]:null;
}
export const nextMatchup=(data:LeaderboardData)=>nextFromRemaining(data.remaining);
export function applyMatchResult(data:LeaderboardData,winnerId:string,loserId:string,nowIso=new Date().toISOString(),otherLosers:string[]=[],comeback=false):{data:LeaderboardData;summary:MatchResultSummary}{
  const before=rankedEntries(data),beforeRanks=new Map(before.map(r=>[r.id,r.rank]));
  const next=cloneLeaderboard(data);
  const ensure=(id:string)=>next.records[id]??(next.records[id]=emptyRecord());
  const winner=ensure(winnerId),streakBefore=winner.streak;
  for(const id of [loserId,...otherLosers]){const rec=ensure(id);rec.losses++;if(id!==winnerId)rec.streak=0;}
  winner.wins++;winner.streak++;if(comeback)winner.comebacks=(winner.comebacks??0)+1;
  for(const r of Object.values(next.records))r.newFirst=false;
  // STILL IN THE ARENA = every fighter not yet played this season.
  const allIds=fighterIdsAvailable();
  const unplayed=allIds.filter(id=>(next.records[id]?.wins??0)+(next.records[id]?.losses??0)===0);
  // Once everyone has played, start a fresh queue cycle that still excludes
  // the fighters from this match so the next bout is two fresh challengers.
  const pool=unplayed.length>=2?unplayed:allIds.filter(id=>id!==winnerId&&id!==loserId&&!otherLosers.includes(id));
  const remaining=(pool.length>=2?pool:allIds).slice();
  next.remaining=remaining;next.updatedAt=nowIso;
  const after=rankedEntries(next),ranks=new Map(after.map(r=>[r.id,r.rank]));
  const winnerRankBefore=beforeRanks.get(winnerId)??before.length+1,winnerRankAfter=ranks.get(winnerId)??after.length;
  winner.newFirst=winnerRankAfter===1&&beforeRanks.get(winnerId)!==1;
  return {data:next,summary:{winnerId,loserId,winnerName:getFighter(winnerId)?.name??winnerId.toUpperCase(),loserName:getFighter(loserId)?.name??loserId.toUpperCase(),
    winnerRankBefore,winnerRankAfter,loserRankBefore:beforeRanks.get(loserId)??before.length+1,loserRankAfter:ranks.get(loserId)??after.length,
    rankUp:winnerRankAfter<winnerRankBefore,streakBefore,streakAfter:winner.streak,seasonBefore:1,seasonAfter:1,seasonReset:false,nextMatchup:nextFromRemaining(remaining),remaining:[...remaining]}};
}
