// node --import tsx scripts/verify_recovery.mjs
import assert from 'node:assert/strict';
import {getFighter as F} from '../src/fighters/registry.ts';
import {MatchEngine} from '../src/physics/engine.ts';
import {applyMatchResult,defaultLeaderboard} from '../src/state/leaderboard.ts';
import {SfxEngine} from '../src/audio/sfxEngine.ts';
for(const n of [3,4]){
  const game=new MatchEngine(F('sword'),F('bow'),'standard',7,{third:F('hammer'),fourth:n===4?F('laser'):undefined});
  const t=game.territory;
  assert.equal(t.total,n===3?704:936);
  for(let sec=0;sec<=150;sec++){
    t.updateShrink(sec);
    const warn=sec>=10&&sec<(n===3?24:34)&&(sec-10)%5<4;
    assert.equal(t.shrinkWarnSet.size>0,warn);
    assert.equal(t.counts.reduce((a,b)=>a+b,0),t.playable);
  }
  assert.deepEqual([t.openCols,t.openRows,t.neutral.reduce((a,b)=>a+b,0)],[18,26,t.total-468]);
  console.log(n,'fighters',t.total,'->',t.playable,'neutral',t.total-t.playable);
}
let season=defaultLeaderboard();
const ids=Object.keys(season.records);
assert.equal(ids.length,12);
for(const [a,b,other,left] of [[0,1,[],10],[2,3,[4],7],[5,6,[7,8],3],[9,10,[],1],[11,0,[],0]]){
  const result=applyMatchResult(season,ids[a],ids[b],undefined,other.map(i=>ids[i]));
  assert.equal(result.summary.remaining.length,left);
  season=result.data;
}
const match=new MatchEngine(F('sword'),F('hammer'),'standard',19,{third:F('shield')});
match.finalCountStarted=match.time;
for(let i=0;i<179;i++){match.step();assert(match.finalRushActive());}
match.step();
assert.equal(match.finishReason,'count');
assert.equal(match.countLosers.length,2);
assert.equal(match.territory.counts[match.winnerSide],Math.max(...match.territory.counts));
console.log('PASS season 12/10/7/3/1/0, 180 live rush ticks, both losers sliced');
const mixer=new SfxEngine();
const captured=[];
const timers=[];
globalThis.window={setTimeout:(fn,ms)=>{assert.equal(ms,10);timers.push(fn)}};
Object.assign(mixer,{ctx:{},master:{},emitLive:ev=>captured.push(ev)});
for(let i=0;i<60;i++)mixer.play('tile_pop',{gain:1});
mixer.play('laser_zap');
for(const fire of timers)fire();
assert.equal(mixer.getEvents().length,61);
assert.equal(captured.length,2);
assert(Math.abs(captured[0].gain-10**(1.5/20))<1e-6);
console.log('PASS 60 simultaneous pops + laser -> 2 roles, +1.5 dB');
