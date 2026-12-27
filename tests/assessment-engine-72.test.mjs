import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  calculateBuild, calculateTrace, GO_SEARCH_COMMIT, inspectMechanicDocuments, mechanicTextDiagnostics,
} from '../modules/character-assessment/core/calculator.mjs';
import {validateGOOD} from '../modules/character-assessment/core/model.mjs';

const read = name => JSON.parse(readFileSync(new URL('../modules/character-assessment/core/'+name+'.json', import.meta.url)));
const character = (key, constellation = 0) => ({
  key, level:90, ascension:6, constellation, talent:{auto:9, skill:9, burst:9},
});
const roster = {
  format:'GOOD', version:3, characters:[character('Mitya'),character('Valeriy',6),character('Kaeya')], artifacts:[],
  weapons:[{key:'StarsealedEdict',location:'Mitya',level:90,ascension:6,refinement:1,lock:false}],
};
const row = (result,path) => {
  const target = result.rows.find(item => item.path === path);
  assert(target,path);
  return target;
};
const near = (actual,expected) => assert(Math.abs(actual-expected) < 1e-8,actual+' != '+expected);

test('GO 7.3 兼容 7.2 原生计算、GOOD 导入与中文条件使用同一套资料', () => {
  assert.equal(GO_SEARCH_COMMIT,'07f25c1f180a9ee9abcb307bcaca3bae25ae82f0');
  const catalog=read('catalog'), data=read('game-stats');
  for (const entry of [catalog.characters.Mitya,catalog.characters.Valeriy,catalog.weapons.StarsealedEdict]) {
    assert.match(entry.name,/[\u4e00-\u9fff]/);
    assert(entry.wikiId && entry.image);
  }
  const before=structuredClone(roster);
  const validation=validateGOOD(roster,data);
  assert.deepEqual(validation.errors,[]);
  assert.deepEqual(validation.warnings,[]);
  const settings={members:['Valeriy','Kaeya']};
  const base=calculateBuild(roster,'Mitya',settings);
  const boosted=calculateBuild(roster,'Mitya',{
    ...settings,conditional:{Mitya:{a0StellarRadianceSc:'sc'},StarsealedEdict:{skill:'on',stacks:'3'}},
  });
  near(boosted.panel.eleMas-base.panel.eleMas,48+3*24);
  // 10.41 将叠层暴伤限定为星超导，不能计入通用面板。
  near(boosted.panel.critDMG_,base.panel.critDMG_);
  const unstacked=calculateBuild(roster,'Mitya',{...settings,conditional:{Mitya:{a0StellarRadianceSc:'sc'},StarsealedEdict:{skill:'on'}}});
  const ratio=build=>row(build,'charged.detonationStellarDmg').crit/row(build,'charged.detonationStellarDmg').hit;
  near(ratio(boosted)-ratio(unstacked),.36);
  const path='charged.detonationStellarDmg';
  assert(row(boosted,path).average>row(base,path).average);
  assert(Number.isFinite(calculateTrace(roster,'Mitya',settings,path).value));
  const debuffed=calculateBuild(roster,'Mitya',{
    ...settings,characters:{Valeriy:{conditional:{Valeriy:{c6Hit:'on'}}}},
  });
  near((row(debuffed,path).crit-row(base,path).crit)/row(base,path).hit,0.4);
  near(row(debuffed,'normal.0').crit,row(base,'normal.0').crit);
  for (const key of ['Mitya','Valeriy']) {
    const team={members:roster.characters.map(item=>item.key).filter(member=>member!==key)};
    assert(calculateBuild(roster,key,team).rows.every(item=>Number.isFinite(item.average)));
    const mechanics=JSON.stringify(inspectMechanicDocuments(roster,key,team));
    assert.doesNotMatch(mechanics,/说明尚未收录|\$t\(/);
  }
  assert.deepEqual(mechanicTextDiagnostics(),[]);
  assert.deepEqual(roster,before);
});

test('减防达到 90% 后封顶，无视防御仍可作用于剩余防御', () => {
  const good={...roster,characters:[character('Kaeya')],weapons:[]};
  const hit=(enemyDefRed_,enemyDefIgn_=0)=>row(
    calculateBuild(good,'Kaeya',{enemyLevel:100,enemyDefRed_,enemyDefIgn_}),'normal.0',
  ).hit;
  assert(hit(90)>hit(80));
  near(hit(90),hit(100));
  assert(hit(90,40)>hit(90));
});

test('7.3 新装备、角色计算与荣耀加护按队友元素结算',()=>{
  const catalog=read('catalog'), stats=read('game-stats');
  for(const [group,keys] of Object.entries({
    characters:['Anastasya','Danica'],weapons:['Silverdawn','TorrentsOfSpring','BlazingLionfang'],sets:['EpochalAdvent','EmpyreanSojourn'],
  }))for(const key of keys)assert(catalog[group][key].wikiId&&catalog[group][key].image,key);
  for(const [con,atk,em,crit] of [[0,0,0,48],[1,.30,120,48],[4,.39,156,62.4],[6,.39,156,62.4]]){
    const members=['Kaeya','Fischl','Lisa'];
    const good={...roster,characters:[character('Anastasya',con),...members.map(k=>character(k))],weapons:[]};
    const [base,boost]=['','on'].map(accolades=>calculateBuild(good,'Anastasya',{members,conditional:{Anastasya:{blessing:'honor',sealedTeam:'on',accolades}}}).panel);
    near(boost.atk/base.atk-1,atk);
    near(boost.eleMas-base.eleMas,em);
    near(boost.critDMG_-base.critDMG_,crit);
  }
  for(const [key,weapon] of [['Anastasya','Silverdawn'],['Danica','TorrentsOfSpring'],['Danica','BlazingLionfang']]){
    const good={...roster,characters:[character(key,6)],weapons:[{...roster.weapons[0],key:weapon,location:key}]};
    assert.deepEqual(validateGOOD(good,stats).errors,[]);
    const result=calculateBuild(good,key,{});
    assert(result.rows.length&&result.rows.every(r=>Number.isFinite(r.average)));
    inspectMechanicDocuments(good,key,{});
  }
  assert.deepEqual(mechanicTextDiagnostics(),[]);
});
