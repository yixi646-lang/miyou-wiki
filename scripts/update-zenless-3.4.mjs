import assert from 'node:assert/strict';
import {existsSync,mkdirSync,readFileSync,renameSync,unlinkSync,writeFileSync} from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {openLibrary} from '../lib/database.mjs';
import {plain} from '../lib/normalize.mjs';
import {buildCoreStats} from '../shared/core-stats.mjs';
import {calculateBatch,defaultGoal} from '../shared/growth.mjs';
import {resolveTermMarkup,normalizeSkillTerm,attachSkillTerms} from '../shared/skill-terms.mjs';
import {acquisitionChannels} from '../shared/acquisition-channels.mjs';
import {validateEntry} from '../shared/catalog.mjs';
import {VERSION_SECTIONS} from '../shared/version-archive.mjs';
import {outsideArchive} from './version-archive-policy.mjs';
import {buildArtworkIndex} from './build-artwork-index.mjs';
import {createTestWorkspace,cleanupTestWorkspace} from './test-resources.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const batch='data/sources/zenless/update-3.4-2026-12-02';
const version='3.4';
const releaseDate='2026-12-02';
const phases={full:['2026-12-02 11:00:00','2027-01-12 14:59:00'],
  collaboration:['2027-01-01 12:00:00','2027-01-21 14:59:00'],
  lower:['2027-01-01 12:00:00','2027-01-12 14:59:00']};
const names={
  catalog:'data/catalog/zenless.json',growth:'data/growth/zenless.json',archive:'data/versions/zenless.json',
  terms:'shared/skill-term-data.json',channels:'shared/weapon-channel-data.json',
  variants:'data/character-artwork-variants.json',mediaRegistry:'data/sources/media-registry.json',
  dates:'public/key-dates-data.json',artwork:'public/character-artwork-index.json',
  media:batch+'/media.json',manifest:batch+'/manifest.json'
};
const path=name=>join(root,name);
const snapshot=name=>JSON.parse(gunzipSync(readFileSync(path(batch+'/'+name+'.json.gz'))));
const source=(name,url,note)=>({name,url,...(note?{note}:{})});
const official=(id,name)=>source(name,'https://zenless.hoyoverse.com/zh-cn/news/'+id);
const announcement=official(167559,'绝区零官网 · 3.4版本更新公告');
const signal=official(167503,'绝区零官网 · 3.4版本限时频段');
const preview=official(167399,'绝区零官网 · 3.4前瞻情报总览');
const potentialSource=source('绝区零官方 · 3.4潜能激发机制','https://www.miyoushe.com/dby/article/79888528');
const rebate=source('绝区零官方 · 点映返礼','https://www.miyoushe.com/dby/article/79857567');
const asset={name:'Nanoka · 3.4正式版游戏资源',url:'https://static.nanoka.cc/assets/zzz/'};
const jsonSource=(type,id)=>source('Nanoka · 3.4正式版'+({character:'代理人',weapon:'音擎',item:'道具',noun:'名词',equipment:'驱动盘'})[type],
  'https://static.nanoka.cc/zzz/3.4/'+(id?'zh/'+type+'/'+id:type==='equipment'?type:'zh/'+type)+'.json');
const patch=snapshot('official-167559'),fetchedAt=patch.fetchedAt;
assert.equal(snapshot('manifest').data.zzz.live,version);
assert(patch.data.sTitle.includes('长日终尽'));
const stored=Object.fromEntries(Object.entries(names).map(([k,p])=>[k,existsSync(path(p))?readFileSync(path(p)):null]));
const {catalog,growth,archive,terms,channels,variants,mediaRegistry,dates}=Object.fromEntries(
  Object.entries(stored).filter(([,bytes])=>bytes).map(([k,bytes])=>[k,JSON.parse(bytes)]));
const rawItems=snapshot('zh-item').data,nouns=snapshot('noun').data,sets=snapshot('equipment').data;
const characterIndex=snapshot('character').data,weaponIndex=snapshot('weapon').data;
const additions=[],profiles={},materialLinks=new Map(),media=[],skins={};
const characterId=id=>'zenless-characters-'+id;
const materialId=id=>'zenless-materials-'+id;
const round=n=>Number(n.toFixed(4));
const controls={Icon_Normal:'普通攻击键',Icon_Evade:'闪避键',Icon_QTE:'支援键',Icon_Special:'特殊技键',
  Icon_SpecialReady:'强化特殊技键',Icon_SpecialReady_Ep:'强化特殊技键',Icon_SpecialReady_Sunbringer:'强化特殊技键',
  Icon_UltimateReady:'终结技键',Icon_Ult_Sunbringer:'终结技键',Icon_Switch:'切换键'};
function text(value,level=1){
  return plain(resolveTermMarkup(value,nouns)
    .replace(/<IconMap:([^>]+)>/g,(_,key)=>controls[key]??'')
    .replace(/\{LAYOUT_CONSOLECONTROLLER#[^}]*\}/g,'')
    .replace(/\{LAYOUT_FALLBACK#([^}]*)\}/g,'$1')
    .replace(/\{CAL:([\d.]+)\+(?:(?:AvatarSkillLevel\(\d+\)|\(AvatarSkillLevel\(\d+\)-1\))\*([\d.]+)|([\d.]+)),([\d.]+),(\d+)\}/g,(token,base,perLevel,constant,scale,digits)=>{
      const amount=perLevel?Number(perLevel)*(level-(token.includes('-1')?1:0)):Number(constant);
      return String(Number(((Number(base)+amount)*Number(scale)).toFixed(Number(digits))));
    }));
}
const nounSource=jsonSource('noun');
const definitions=Object.values(nouns).map(n=>normalizeSkillTerm({name:text(n.title||n.name),description:text(n.desc),source:nounSource})).filter(Boolean);
function addSource(entry,ref){
  if(!entry.sources.some(s=>s.url===ref.url))entry.sources.push(ref);
}
function annotate(entry,ref,skills){
  const termsBySkill={};
  for(const skill of skills){
    const body=[skill.description,...(skill.levels??[]).map(row=>row.description)].join('\n');
    const matches=definitions.filter(term=>body.includes(term.name));
    if(matches.length)termsBySkill[skill.name]=matches;
  }
  const previous=terms.characters[entry.id];
  terms.characters[entry.id]={...previous,source:ref,skills:{...previous?.skills,...termsBySkill}};
  return attachSkillTerms(entry,terms);
}
function entry(category,id,name,extra={}){
  return {id:'zenless-'+category+'-'+id,sourceId:String(id),game:'zenless',category,name,aliases:[],rarity:null,element:null,type:null,
    region:null,kind:null,secondary:[],tags:[],releaseVersion:version,releaseDate,fetchedAt,origin:'snapshot',sources:[announcement],details:{},...extra};
}
function icon(entry,file,assetKey,imageFrame){
  const image='/assets/zenless/'+file+'.webp',url=asset.url+assetKey+'.webp';
  assert(existsSync(path(image.slice(1))),image);
  const record={id:entry.id,name:entry.name,image,url,sourceName:asset.name,...(imageFrame?{imageFrame}:{})};
  media.push(record);
  return record;
}
const cost=materials=>Object.entries(materials).map(([id,count])=>({id:materialId(id),count:Number(count)}));
const groups=(rows,label)=>rows.map((items,i)=>({name:label+' '+(i+1),
  items:items.map(item=>({...item,name:rawItems[item.id.split('-').at(-1)].name}))}));
const trackLabels={basic:'普通攻击',dodge:'闪避',special:'特殊技',chain:'连携技 / 终结技',assist:'支援技'};
function growthProfile(entry,raw){
  const character=entry.category==='characters';
  const p={id:entry.id,entryId:entry.id,name:entry.name,category:entry.category,element:entry.element,type:entry.type,rarity:entry.rarity,
    minLevel:character?1:0,maxLevel:60,caps:[10,20,30,40,50,60],currencyId:materialId(10),currencyPerExp:0,
    expItem:{id:materialId(character?300003:301003),value:3000},tracks:[],sources:[jsonSource(character?'character':'weapon',entry.sourceId)]};
  if(character){
    p.xp=raw.level_exp.slice(0,59);
    p.ascensions=Object.values(raw.level).filter(l=>Object.keys(l.materials).length).map(l=>cost(l.materials));
    for(const [key,skill] of Object.entries(raw.skill)){
      const steps=Object.values(skill.material).filter(m=>Object.keys(m).length).map(cost);
      assert.equal(steps.length,11);
      p.tracks.push({id:key,name:trackLabels[key],group:'技能',min:1,max:12,steps});
    }
    p.tracks.push({id:'core',name:'核心技',group:'核心技',min:0,max:6,labels:['未强化','A','B','C','D','E','F'],
      steps:Object.values(raw.passive.materials).map(cost)});
    assert.equal(p.tracks.at(-1).steps.length,6);
  }else{
    p.xp=Array.from({length:60},(_,i)=>Number(raw.level[i].exp));
    p.ascensions=raw.materials.split('|').filter(Boolean).map(row=>cost(Object.fromEntries(row.split(',').map(v=>v.split(':')))));
  }
  assert.equal(p.xp.length,character?59:60);
  assert(p.xp.every(n=>n>0));
  assert.equal(p.ascensions.length,5);
  profiles[p.id]=p;
  return p;
}
function skillSpecs(row,level){
  return (row?.param??[]).map(p=>({name:text(p.name),value:text(p.desc,level).replace(/\{Skill:(\d+), Prop:\d+\}/g,(_,id)=>{
    const v=p.param[id];
    assert(v&&Number.isFinite(v.main)&&Number.isFinite(v.growth),id);
    return String(round((v.main+v.growth*(level-1))/(v.format==='%'?100:1)))+(v.format??'');
  })}));
}
function skillCards(raw){
  const labels={...trackLabels,chain:'连携技'};
  const skills=[];
  for(const [key,skill] of Object.entries(raw.skill)){
    for(const detail of skill.description.filter(row=>row.desc)){
      const parameter=skill.description.find(r=>r.name===detail.name&&r.param);
      const levels=Array.from({length:16},(_,i)=>({level:i+1,description:text(detail.desc,i+1),specs:skillSpecs(parameter,i+1)}));
      skills.push({name:text(detail.name),type:labels[key],description:levels[0].description,levels});
    }
  }
  const passives=Object.values(raw.passive.level),last=passives.at(-1);
  assert.equal(passives.length,7);
  for(const [i,name] of last.name.entries()){
    skills.push({name:text(name),type:'核心技',description:text(last.desc[i]),levels:passives.map((p,j)=>({level:j+1,description:text(p.desc[i])}))});
  }
  return skills;
}
const agents=[
  {id:1601,engine:14160,name:'挽昼',engineName:'蜃炎梦火',channel:'燃夜为昼',avatarPage:2290},
  {id:1661,engine:14166,name:'知更鸟',engineName:'星韵流彩',channel:'璨光清音',avatarPage:2293,
    extraAcquisition:'活动奖励：「特别访客」登录领取，至2027-02-24 05:59（UTC+8）。'},
  {id:1651,engine:14165,name:'卡芙卡',engineName:'蛛蜕遗歌',channel:'向终幕的夜曲',avatarPage:2296,collab:true}
];
for(const a of agents){
  const raw=snapshot('zh-character-'+a.id).data,index=characterIndex[a.id],ref=jsonSource('character',a.id);
  assert.equal(raw.name,a.name);
  const firstSource=a.collab?preview:signal;
  const aliases=a.id===1601?['艾尔妲·挽昼','林德薇恩·挽昼','德蕾琪娜·挽昼']:[];
  const item=entry('characters',a.id,a.name,{aliases:[index.en,...aliases],rarity:raw.rarity+1,
    element:raw.special_element_type.name??Object.values(raw.element_type)[0],type:Object.values(raw.weapon_type)[0],region:Object.values(raw.camp)[0],
    releaseDate:a.collab?'2027-01-01':releaseDate,releaseDateBasis:a.collab?'官方3.4前瞻图二：联动频段于2027-01-01 12:00开启。':'官方3.4限时频段公告：3.4版本更新后开放。'});
  item.sources.push(firstSource,ref,source('米游社 · 绳网情报站','https://baike.mihoyo.com/zzz/wiki/content/'+a.avatarPage+'/detail'));
  const p=growthProfile(item,raw);
  const skills=skillCards(raw);
  const upgrades=Object.values(raw.talent).map((s,i)=>({name:text(s.name),type:'影画 '+(i+1),description:text(s.desc)}));
  assert.equal(upgrades.length,6);
  if(raw.special_element_type.desc){
    const term={name:item.element+'属性',description:text(raw.special_element_type.desc),source:ref};
    definitions.push(term);
    skills.unshift({name:term.name,type:'特殊属性',description:term.description,terms:[term]});
  }
  const assetRecord=icon(item,'characters/'+a.id,index.icon);
  const avatarImage='/assets/zenless/wiki-avatars/'+a.id+'-crop.webp';
  assert(existsSync(path(avatarImage.slice(1))));
  assetRecord.avatar={image:avatarImage,url:asset.url+index.icon.replace('IconRole','IconRoleCrop')+'.webp',sourceName:asset.name};
  item.image=avatarImage;
  item.imageRemote=assetRecord.avatar.url;
  const {birthday,stature}=raw.partner_info;
  item.details={skills,upgrades,coreStats:buildCoreStats(raw),facts:{
    全名:aliases.length?aliases.join(' / '):a.name,伤害类型:Object.values(raw.hit_type).join(' / '),
    ...(birthday?{生日:birthday}:{}),...(stature?{身高:stature+' cm'}:{})},
    acquisition:['限定独家频道「'+a.channel+'」',...[a.extraAcquisition].filter(Boolean)],
    materials:groups(p.ascensions,'晋升'),
    artwork:{image:assetRecord.image,source:source(asset.name,assetRecord.url)}};
  item.statsTable=[1,10,20,30,40,50,60].map(level=>{
    const v=raw.stats,stage=Object.values(raw.level).find(p=>level>p.level_min&&level<=p.level_max)??Object.values(raw.level).at(-1);
    return {level,hp:Math.floor(v.hp_max+v.hp_growth/10000*(level-1)+(stage.hp_max??0)),
      attack:Math.floor(v.attack+v.attack_growth/10000*(level-1)+(stage.attack??0)),
      defense:Math.floor(v.defence+v.defence_growth/10000*(level-1)+(stage.defence??0))};
  });
  item.stats=item.statsTable.at(-1);item.statsLevel=60;
  skins[item.id]=Object.entries(raw.skin).slice(1).map(([key,skin])=>({key:'skin-'+key,type:'skin',
    label:text(skin.name).split('·').slice(1).join('·'),image:'/assets/zenless/artwork-extra/'+a.id+'-'+key+'.webp',
    source:source(asset.name,asset.url+skin.image+'.webp')}));
  additions.push(annotate(item,ref,[...skills,...upgrades]));

  const w=snapshot('zh-weapon-'+a.engine).data,engineRef=jsonSource('weapon',a.engine);
  assert.equal(w.name,a.engineName);
  const engine=entry('weapons',a.engine,w.name,{aliases:[weaponIndex[a.engine].en],rarity:w.rarity+1,type:Object.values(w.weapon_type)[0],
    secondary:[w.rand_property.name],signatureIds:[item.id],signatureNote:'对应代理人的专属音擎。',
    releaseDateBasis:a.collab?'官方「点映返礼」从3.4更新后开放，7000纪念票根档可自选此音擎，早于2027-01-01调频。':'官方3.4限时频段公告：3.4版本更新后开放。'});
  engine.sources.push(engineRef,a.collab?rebate:signal);
  if(a.collab)engine.sources.push(preview);
  const wp=growthProfile(engine,w);
  const baseStat=w.base_property.name.includes('防御')?'defense':'attack';
  const initial=w.rand_property.value/(w.rand_property.format.includes('%')?10000:1);
  // 副属性以相同的原始属性单位保存，60级按等级表的副属性倍率换算。
  const secondaryValue=round(initial*w.level[0].rate2/w.level[60].rate2);
  engine.stats={[baseStat]:weaponIndex[a.engine].atk,secondaryValue};
  engine.statsTable=[{level:1,[baseStat]:w.base_property.value,secondaryValue:initial},{level:60,...engine.stats}];
  engine.statsLevel=60;
  engine.details={effects:Object.entries(w.talents).map(([rank,v])=>({rank:Number(rank),name:text(v.name),description:text(v.desc)})),
    facts:{副属性:w.rand_property.name,[baseStat==='defense'?'初始防御力':'初始攻击力']:w.base_property.value},materials:groups(wp.ascensions,'改造'),
    acquisition:['限定音擎频道「'+w.name+'」',...(a.collab?['活动奖励：「点映返礼」累计7000纪念票根可自选，至2027-01-13 05:59（UTC+8）。']:[])]};
  assert.equal(engine.details.effects.length,5);
  const record=icon(engine,'weapons/'+a.engine,weaponIndex[a.engine].icon);
  engine.image=record.image;engine.imageRemote=record.url;
  channels[engine.id]=acquisitionChannels(engine);
  additions.push(engine);
}

for(const id of [34300,34400]){
  const raw=sets[id],data=raw.zh;
  const item=entry('sets',id,data.name,{aliases:[raw.en.name],rarity:5,kind:'驱动盘',
    secondary:id===34300?['防御力','暴击率']:['能量自动回复','暴击伤害'],
    releaseDateBasis:'3.4更新后开放的区域巡防「扈从与私兵」产出。'});
  const record=icon(item,'sets/'+id,raw.icon.split('/').at(-1).replace(/\.png$/,''));
  item.image=record.image;item.imageRemote=record.url;
  item.sources.push(jsonSource('equipment'));
  item.details={effects:[{name:'2 件套',description:text(data.desc2)},{name:'4 件套',description:text(data.desc4)}],
    parts:Array.from({length:6},(_,i)=>({name:'分区 '+(i+1),type:'驱动盘'})),
    acquisition:['区域巡防 · 扈从与私兵']};
  additions.push(item);
}

const enhancements=new Map();
for(const id of [1331,1391]){
  const raw=snapshot('zh-character-'+id).data,ref=jsonSource('character',id),key=characterId(id);
  const stages=Object.values(raw.potential_detail).sort((a,b)=>a.level-b.level);
  assert.deepEqual(stages.map(s=>s.level),[1,2,3,4,5,6]);
  const passives=Object.values(raw.passive.level);
  assert.equal(passives.length,14);
  const first=passives.slice(0,7),awakened=passives.slice(7);
  const skills=awakened.at(-1).name.flatMap((name,i)=>{
    if(first.every((s,j)=>text(s.desc[i])===text(awakened[j].desc[i])))return [];
    return [{name:text(name)+'（潜能激发后）',type:'潜能影像',description:text(awakened.at(-1).desc[i]),
      levels:awakened.map((s,j)=>({level:j+1,description:text(s.desc[i])}))}];
  });
  const levels=stages.filter(s=>s.desc).map(s=>({level:s.level,description:text(s.desc)}));
  skills.push({name:text(stages.at(-1).name),type:'潜能影像',description:levels.at(-1).description,levels});
  const attached=annotate({id:key,category:'characters',game:'zenless',details:{skills},sources:[potentialSource,ref]},ref,skills);
  enhancements.set(key,{skills:attached.details.skills,sources:attached.sources});
  const p=structuredClone(growth.profiles[key]);
  const track={id:'potential',name:'潜能影像',group:'潜能影像',min:0,max:6,labels:['未激发',...stages.map(s=>s.level_show_name)],
    steps:stages.map(s=>cost(Object.fromEntries(s.potential_materials.map(m=>[m.item_id,m.number]))))};
  p.tracks=[...p.tracks.filter(t=>t.id!==track.id),track];
  addSource(p,ref);
  profiles[key]=p;
}

const frame={x:0,y:0,width:156,height:156,atlasWidth:2048,atlasHeight:2048};
for(const {id,kind,channel,summary} of [
  {id:110012,kind:'核心技强化材料',channel:'恶名狩猎 · 新生之结'},
  {id:110517,kind:'核心技强化材料',channel:'HIA 专业挑战室 · 复写体·特里薇亚'},
  {id:20133,kind:'潜能影像材料',summary:'用于激发薇薇安的潜能影像。'},
  {id:20139,kind:'潜能影像材料',summary:'用于激发橘福福的潜能影像。'},
  {id:511,kind:'电量道具',channel:'协会物资 · 每月限购10次'}
]){
  const raw=rawItems[id],core=kind==='核心技强化材料';
  const item=entry('materials',id,raw.name,{kind,rarity:raw.rank+1});
  const record=icon(item,'materials/'+(core?'core/':'')+id,raw.icon.split('/').at(-1).replace(/\.png$/,''),core?frame:undefined);
  item.image=record.image;item.imageRemote=record.url;
  if(core)item.imageFrame=frame;
  item.sources.push(jsonSource('item'));
  if(id===20133||id===20139)item.sources.push(potentialSource);
  item.details={...(channel?{acquisition:[channel]}:{}),...(summary?{summary}:{})};
  additions.push(item);
  if(id!==511)growth.materials[item.id]={id:item.id,name:item.name,rarity:item.rarity,image:item.image,
    ...(core?{imageFrame:frame}:{}),purposes:[]};
}
const emptyLinks=()=>({characters:[],weapons:[],elements:[],paths:[],specialties:[],purposes:[]});
const union=(a,b)=>[...new Set([...(a??[]),...b])];
for(const p of Object.values(profiles)){
  const costs=[
    ['等级经验',[p.expItem]], [p.category==='characters'?'角色突破':'装备突破',p.ascensions.flat()],
    ...p.tracks.map(t=>[{核心技:'核心技强化',潜能影像:'潜能影像',技能:'天赋 / 技能升级'}[t.group],t.steps.flat()])
  ];
  for(const [purpose,items] of costs){
    for(const id of new Set(items.map(i=>i.id))){
      assert(growth.materials[id],p.name+' 缺少材料 '+id);
      if(!materialLinks.has(id))materialLinks.set(id,emptyLinks());
      const links=materialLinks.get(id);
      links[p.category]=union(links[p.category],[p.entryId]);
      links.purposes=union(links.purposes,[purpose]);
      if(p.element)links.elements=union(links.elements,[p.element]);
      if(p.category==='characters'&&p.type)links.specialties=union(links.specialties,[p.type]);
      growth.materials[id].purposes=union(growth.materials[id].purposes,[purpose]);
    }
  }
  const result=calculateBatch(profiles,[defaultGoal(p)]);
  assert.deepEqual(result.errors,[],p.id);
  assert(result.costs.every(i=>growth.materials[i.id]),p.id);
}
function patchEntry(item){
  const material=materialLinks.get(item.id),enhancement=enhancements.get(item.id);
  if(!material&&!enhancement)return item;
  const result=structuredClone(item);
  if(material){
    result.applicability=Object.fromEntries(Object.entries(material).map(([key,values])=>[key,union(item.applicability?.[key],values)]));
    const {purposes,elements,specialties}=result.applicability;
    result.details??={};
    result.details.facts??={};
    result.details.facts.用途=purposes.join('、');
    if(elements.length)result.details.facts.适用角色属性=elements.join(' / ');
    if(specialties.length)result.details.facts.适用特性=specialties.join(' / ');
    addSource(result,jsonSource('item'));
  }
  if(enhancement){
    result.details.skills??=[];
    for(const skill of enhancement.skills){
      if(!result.details.skills.some(s=>s.name===skill.name&&s.type===skill.type))result.details.skills.push(skill);
    }
    for(const ref of enhancement.sources)addSource(result,ref);
  }
  validateEntry(result);
  return result;
}

const byId=new Map([...catalog.entries,...additions].map(e=>[e.id,e]));
function addBanner(id,target,title,phase){
  assert.equal(target.rarity,5);
  const [start,end]=phases[phase],isAgent=target.category==='characters';
  const type=isAgent?'独家频道':'音擎频道';
  const full=phase==='full',collab=phase==='collaboration';
  const ref=full?signal:preview;
  const dateBasis=full?'官方频段公告写明3.4版本更新后开放。':'官方3.4前瞻情报图二所列国服时间。';
  const banner=entry('banners',id,title===target.name?title:title+' · '+target.name,{
    type,releaseDate:start.slice(0,10),releaseDateBasis:dateBasis,sources:[ref,...(full?[announcement]:[])],
    details:{title,facts:{卡池类型:type}},
    banner:{mode:'event',sourceType:collab?(isAgent?'Collaboration Exclusive Channel':'Collaboration W-Engine Channel'):(isAgent?'Exclusive Channel':'W-Engine Channel'),
      start,end,timeZone:full?'开始 UTC+8 / 结束服务器时间':'服务器时间',timePrecision:'minute',
      ...(full?{startBasis:{kind:'planned-maintenance-end',announced:'3.4版本更新后',maintenanceStart:'2026-12-02 06:00:00',
        estimatedDurationHours:5,confirmedActualOpening:false}}:{}),
      note:full?'更新后开放，11:00为预计维护结束时间。A级概率提升可自选2项，公告未列默认A级名单。':
        '时段和S级UP名单来自官方前瞻图二，具体规则以对应频段正式公告为准。',
      schedule:{key:phase,label:full?'全版本开放':collab?'联动安排 · 跨版本':'下半复刻',basis:dateBasis,derived:false},
      groups:[{name:isAgent?'S 级 代理人':'S 级 音擎',sourceKey:isAgent?'agent_S_F':'w-engine_S_F',role:'up',
        items:[{id:target.id,name:target.name,category:target.category,rarity:target.rarity}]}]}
  });
  additions.push(banner);
}
for(const [i,a] of agents.entries()){
  const phase=a.collab?'collaboration':'full', prefix=a.collab?'preview-167399-':'official-167503-';
  addBanner(prefix+(2*i+1),byId.get(characterId(a.id)),a.channel,phase);
  addBanner(prefix+(2*i+2),byId.get('zenless-weapons-'+a.engine),a.engineName,phase);
}
addBanner('preview-167399-7',byId.get(characterId(1401)),'复刻频段','lower');
addBanner('preview-167399-8',byId.get('zenless-weapons-14140'),'十方锻星','lower');
for(const e of additions){
  validateEntry(e);
  assert(!/\{(?:CAL:|Skill:|LAYOUT_)|〔名词 \d+ 待补充〕/.test(JSON.stringify(e)),e.name+' 存在未解析数据');
}
assert.equal(new Set(additions.map(e=>e.id)).size,additions.length);

const history={version,alias:null,title:'长日终尽',titleOriginal:null,releaseDate,dateBasis:'官方维护开始时间',
  maintenance:{start:'2026-12-02 06:00',timeZone:'UTC+8',estimatedHours:5,end:'2027-01-13 06:00'},
  coverage:'official-notes',gaps:[],sections:Object.entries({
    story:[
      {name:'主线第三季第五章「长日终尽」',availability:'permanent',requirements:['完成第三季第四章「重返天空的旅程」。'],
        facts:['第一季第一章·幕间完成晋升后，可使用超前点映提前体验。']},
      {name:'挽昼的信赖事件与密友同行',availability:'permanent',explanation:'包括艾尔妲、林德薇恩和德蕾琪娜各自的事件。',
        requirements:['获取挽昼并完成「合作者档案」列出的前置剧情。']},
      {name:'挽昼支线委托',availability:'permanent',requirements:['获取挽昼，且三位挽昼的信赖等阶均达「信赖」。']},
      {name:'隐藏空间探索委托',availability:'permanent',explanation:'「拟境寻宝大冒险」在完成「在黎明之前」后开放。「致灯塔」需要完成其余隐藏空间委托。进度可在「像素童话」查看。'}
    ],
    map:[{name:'罗斯凯利法 · 塔顶密室',availability:'permanent',requirements:['完成主线第三季第五章「长日终尽」。']},
      {name:'迷宫诡域 · 黑水基地',explanation:'可启动电力机关打开区域通路，警戒等级上升后面临更强威胁。'}],
    outfits:[{name:'挽昼 · 晴夜闲游',explanation:'多形象时装，3.4版本更新后在商城上架。'},
      {name:'知更鸟 · 银河律动',explanation:'3.4版本更新后在商城上架。'}],
    gameplay:[{name:'巢主空洞 · 邦邦加农',availability:'permanent',explanation:'与装置交互可选择目标地点并快速前往。'}],
    systems:[
      {name:'燎源属性与锋御特性',explanation:'燎源按火属性结算。其特殊灼烧一次性结算火伤，并可积累残痕，同一目标每20秒最多触发一次残痕积累。锋御角色以防御力结算锐化伤害，暴击按锐暴伤害加成结算。'},
      {name:'薇薇安、橘福福 · 潜能影像',explanation:'薇薇安激发潜能后可储存溢出飞羽。橘福福在虎啸期间可提高目标的失衡易伤倍率20%。两人的潜能觉醒均有分阶段数值。'},
      {name:'恶名狩猎与专业挑战室新增材料',explanation:'「新生之结」产出劫日凶刃。「复写体·特里薇亚」产出高维数据：劣梦残纱。'},
      {name:'协会物资 · 储值电卡',explanation:'新增储值电卡兑换，每月最多兑换10次。'},
      {name:'快捷手册自动战斗与以太电池',explanation:'特训目标可消耗以太电池直接完成对应关卡。当前电量不足且储蓄电量充足时，可在合成界面转换电量并直接合成以太电池。'},
      {name:'移动端切换上一位代理人',explanation:'输入设置新增切换上一位代理人的开关，可在战斗自定义按键内调整位置与大小。'},
      {name:'不同玩法的手柄独立键位',explanation:'支持给不同玩法保存独立键位，例如迷宫诡域的拾取与异体刃按键。'},
      {name:'迷宫诡域 · 解算拓金',explanation:'调查获得的迷宫存盘可在解算中心产出数据金。升级解算中心可提高生产与储存容量，存盘耐久耗尽或储存达到上限时停止产出。'},
      {name:'迷宫诡域 · 拉力调查与整备',explanation:'可利用跨区裂隙在多个区域间转移物资。出发前可提前装备助战物资，并可开启撤离时自动出售破损装备与道具。'},
      {name:'迷宫诡域 · 佩洛伊斯与日冕遗蜕',explanation:'大富豪商店新增佩洛伊斯的影画材料和日冕遗蜕的进阶素材兑换。'},
      {name:'零号空洞 · 战术棱镜',explanation:'新增挽昼、知更鸟、卡芙卡的战术棱镜方案及对应探索任务。'}
    ]
  }).map(([key,items])=>({key,label:VERSION_SECTIONS[key],items})),
  sourceRefs:[
    {...announcement,kind:'official',language:'zh-cn',snapshot:batch+'/official-167559.json.gz'},
    {...signal,kind:'official',language:'zh-cn',snapshot:batch+'/official-167503.json.gz'},
    {...preview,kind:'official',language:'zh-cn',snapshot:batch+'/official-167399.json.gz'},
    {...potentialSource,kind:'official',language:'zh-cn'},
    {...jsonSource('character',1601),kind:'community',snapshot:batch+'/zh-character-1601.json.gz'}
  ]};
for(const section of history.sections){
  for(const item of section.items)assert(!outsideArchive(JSON.stringify(item),'zenless'),item.name);
}
archive.versions=archive.versions.some(v=>v.version===version)?archive.versions:[history,...archive.versions];
archive.updatedAt=fetchedAt;archive.sourceFetchedAt=fetchedAt;
catalog.entries=catalog.entries.map(patchEntry);
const alreadyCatalogued=new Set(catalog.entries.map(e=>e.id));
const revisedAdditions=additions.map(patchEntry);
catalog.entries.push(...revisedAdditions.filter(e=>!alreadyCatalogued.has(e.id)));
catalog.fetchedAt=fetchedAt;
Object.assign(growth.profiles,profiles);
growth.version=version;growth.fetchedAt=fetchedAt;
for(const [id,choices] of Object.entries(skins)){
  for(const choice of choices){
    assert(existsSync(path(choice.image.slice(1))));
    variants.variants[id]??=[];
    if(!variants.variants[id].some(v=>v.key===choice.key))variants.variants[id].push(choice);
  }
}
if(!mediaRegistry.sources.some(s=>s.id==='zenless-3-4')){
  mediaRegistry.sources.push({id:'zenless-3-4',name:'绝区零3.4正式版资源',path:names.media,priority:700});
}
const zenless=dates.games.find(g=>g.id==='zenless');
Object.assign(zenless,{nextVersion:'3.5',anchor:'2027-01-13',currentVersion:version,currentStart:releaseDate,
  basis:'3.4版本于2026-12-02更新，公告所列结束时间为2027-01-13 06:00。下一版本及后续日期按该基准和42天周期推算。',sources:[announcement]});
const update={id:'official-zenless-3.4-update',game:'zenless',version,kind:'update',title:'3.4 版本更新',time:'2026-12-02T06:00:00+08:00',
  sources:[announcement],basis:'官方公告所列维护开始时间。',checkedAt:releaseDate};
if(!dates.confirmed.some(e=>e.id===update.id))dates.confirmed.push(update);

const dbPath=path('data/library/wiki.sqlite');
const reader=new DatabaseSync(dbPath,{readOnly:true});
let rows;
try{
  rows=reader.prepare('SELECT payload,revision,updated_at FROM entries').all().map(
    e=>({...JSON.parse(e.payload),revision:e.revision,updatedAt:e.updated_at}));
}finally{reader.close();}
const originals=new Map(rows.map(e=>[e.id,e]));
const changes=rows.filter(e=>materialLinks.has(e.id)||enhancements.has(e.id))
  .map(old=>({old,next:patchEntry(old)})).filter(({old,next})=>JSON.stringify(old)!==JSON.stringify(next));
const newEntries=revisedAdditions.filter(e=>!originals.has(e.id));
const manifest={version,releaseDate,fetchedAt,entries:revisedAdditions.map(({id,name,releaseDate})=>({id,name,releaseDate})),
  profiles:Object.keys(profiles),materialRelations:materialLinks.size,enhanced:[...enhancements.keys()],
  skins:Object.values(skins).flat().map(s=>s.label),banners:phases,
  sources:{announcement,signal,preview,previewImage:batch+'/official-167399-slide-2.jpg',potentialSource,rebate}};
console.log(JSON.stringify({...manifest,inserted:newEntries.length,patched:changes.length,apply:process.argv.includes('--apply')},null,2));
if(process.argv.includes('--apply')){
  const stage=await createTestWorkspace('zenless-34');
  const updated=new Set();
  const put=(key,value)=>{
    const encoded=Buffer.isBuffer(value)?value:Buffer.from(JSON.stringify(value,null,key==='terms'||key==='channels'?0:2)+'\n');
    const temporary=join(stage,key+'.json');
    writeFileSync(temporary,encoded);
    renameSync(temporary,path(names[key]));updated.add(key);
  };
  const db=openLibrary(dbPath);
  try{
    const replacements=new Map(changes.map(({next})=>[next.id,next]));
    const leaves=rows.map(e=>replacements.get(e.id)??e).concat(newEntries)
      .sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
    const backup='data/backups/zenless-3.4-before-2026-12-02.json.gz';
    mkdirSync(path('data/backups'),{recursive:true});
    if(!existsSync(path(backup)))writeFileSync(path(backup),gzipSync(JSON.stringify({
      files:Object.fromEntries(Object.entries(stored).map(([key,bytes])=>[names[key],bytes?.toString('base64')??null])),
      entries:changes.map(c=>c.old),newIds:newEntries.map(e=>e.id)
    })),{flag:'wx'});
    db.db.exec('BEGIN IMMEDIATE');
    try{
      const personal=()=>JSON.stringify({favorites:db.favorites(),metadata:db.db.prepare('SELECT key,value FROM metadata ORDER BY key').all()});
      const before=personal();
      for(const e of newEntries)db.create(e);
      for(const {old,next} of changes)db.update(old.id,next,old.revision);
      for(const [key,value] of Object.entries({catalog,growth,archive,terms,channels,variants,media:{fetchedAt,records:media},mediaRegistry,dates,manifest})){
        put(key,value);
      }
      const artworkPath=join(stage,'artwork-candidate.json');
      const artwork=await buildArtworkIndex({sourceEntries:leaves,outputPath:artworkPath});
      put('artwork',readFileSync(artworkPath));
      assert.equal(personal(),before);
      db.db.exec('COMMIT');
      console.log(JSON.stringify({backup,artwork,personalDataUnchanged:true}));
    }catch(error){
      db.db.exec('ROLLBACK');
      for(const key of updated){
        if(stored[key])put(key,stored[key]);
        else unlinkSync(path(names[key]));
      }
      throw error;
    }
  }finally{db.close();await cleanupTestWorkspace(stage);}
}
