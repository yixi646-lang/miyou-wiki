import test from 'node:test';
import assert from 'node:assert/strict';
import {matchEffects,buildEffects,effectFacts} from '../shared/effect-index.mjs';
import {buildBannerStatistics} from '../shared/banner-stats.mjs';
import {catalogConfirmed} from '../shared/key-dates.mjs';

test('效果反查不把护盾条件、抗性提升或伤害倍率列为护盾、抗穿和加攻',()=>{
  const effects=matchEffects('处于护盾庇护下时，造成的伤害提升20%。获得10%元素抗性。单次伤害：121.6%攻击力+97.3%元素精通。');
  assert.deepEqual(Object.keys(effects),['增伤']);
  assert.ok(matchEffects('无视目标25%火属性伤害抗性').抗性穿透);
  assert.ok(matchEffects('获得等同于三月七24%防御力+320的护盾').护盾);
  assert.ok(matchEffects('为目标提供的护盾持续时间增加1回合').护盾===undefined);
});
test('按旅行者元素定位技能，不将升级倍率重复成多个结果',()=>{
 const a=buildEffects([{game:'genshin',category:'characters',id:'a',details:{traveler:{elements:{冰:{skills:[{name:'冰',levels:[{level:1,description:'敌人的冰元素抗性降低10%'},{level:2,description:'敌人的冰元素抗性降低15%'}]}]}}}}}]);
 assert.equal(a.length,1);assert.ok(a[0].hits.减抗);assert.equal(a[0].href,'/?game=genshin&entry=a&element=%E5%86%B0#entry-skills-0');
});
test('国服时区识别，复刻同期开启去重，未来池不计入',()=>{
 const game='genshin',unit={id:'u',category:'characters',game,name:'甲'};
 const pool=(day,id)=>({game,id,name:id,category:'banners',releaseVersion:'7.2',banner:{mode:'event',start:'2026-11-'+day+' 18:00:00',end:'2026-11-30 17:59:00',timeZone:'国服 UTC+8',schedule:{key:'lower',derived:false},groups:[{role:'up',items:[unit]}]}});
 const items=[unit,...[10,10,14,20,29].map((d,i)=>pool(d,'p'+i))];
 assert.equal(catalogConfirmed([items[1]])[0].time,'2026-11-10T10:00:00.000Z');
 const row=buildBannerStatistics(items,game,{asOf:'2026-11-22'}).rows[0];
 assert.deepEqual([row.upCount,row.minGap,row.averageGap,row.maxGap,row.daysSince],[3,4,5,6,2]);
 assert.deepEqual(row.periods.map(p=>p.gap),[null,4,6]);
});

test('国服卡池按实际开启时分计入',()=>{
 const game='starrail',unit={game,category:'characters',name:'甲',id:'a'};
 const entries=[unit,{game,id:'b',category:'banners',releaseVersion:'4.8',banner:{start:'2027-01-13 12:00:00',timeZone:'服务器时间',groups:[{role:'up',items:[unit]}]}}];
 const time=Date.parse('2027-01-13T12:00:00+08:00');
 for(const delta of [-1,0])assert.equal(buildBannerStatistics(entries,game,{now:time+delta}).rows[0].upCount,delta<0?0:1);
});
test('反查区分同句不同对象，排除叠层与换算值',()=>{
 const facts=(description,tag='攻击力',source='skills')=>effectFacts({description,hits:matchEffects(description),source},tag);
 const s='施放战技后，自身攻击力提高12%，我方全体暴击率提高5%';
 assert.deepEqual(facts(s).targets,['自身增益']);
 assert.deepEqual(facts(s,'暴击率').targets,['全队增益']);
 assert.deepEqual(facts(s,'暴击率').amount,{value:5,unit:'%'});
 assert.equal(facts('每层使攻击力提高10%，至多叠加3层').amount,null);
 assert.equal(facts('自身攻击力提高12%防御力').amount,null);
 assert.ok(facts(s,'攻击力','upgrades').modes.includes('解锁效果'));
});
