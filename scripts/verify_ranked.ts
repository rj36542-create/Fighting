import assert from 'node:assert/strict';
import {defaultLeaderboard,rankedEntries,saveLeaderboardToStorage,loadLeaderboardFromStorage,clearStoredLeaderboard,applyMatchResult} from '../src/state/leaderboard';

const storage=new Map<string,string>();
Object.defineProperty(globalThis,'localStorage',{value:{
  getItem:(k:string)=>storage.get(k)??null,
  setItem:(k:string,v:string)=>storage.set(k,v),
  removeItem:(k:string)=>storage.delete(k)
}});
for(const count of [2,3,4]){
  const names=['sword','hammer','clone','laser'].slice(0,count);
  const fresh=defaultLeaderboard();
  assert.equal(rankedEntries(fresh).length,0);
  const {data}=applyMatchResult(fresh,names[0],names[1],undefined,names.slice(2));
  saveLeaderboardToStorage(data);
  const rows=rankedEntries(loadLeaderboardFromStorage());
  assert.equal(rows.length,count);
  assert.equal(rows[0].wins,1);
  assert(rows.slice(1).every(r=>r.losses===1&&r.wins===0));
  clearStoredLeaderboard();
  assert.equal(rankedEntries(loadLeaderboardFromStorage()).length,0);
  console.log('PASS',count,'players, W-L persistence, reset');
}
