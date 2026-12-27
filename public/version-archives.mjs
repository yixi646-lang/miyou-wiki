import {VERSION_SECTIONS,selectVersions,returneeGroups,versionAssociations} from '/shared/version-archive.mjs';
import {withBannerSchedules} from '/shared/banner-schedule.mjs';
import {groupBannerPeriods,bannerHistoryLayout} from '/shared/banner-history.mjs';
import {bannerPeriodHTML} from './banner-history.mjs';
import {isLocalImage} from '/shared/asset-image.mjs';
import {loadArtworkIndex} from './artwork-gallery.mjs';
import {columnOptions,layoutSetting,gridLayout} from './responsive-layout.mjs';
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cache=new Map();
const searchRequests=new Map();
export async function loadVersionArchive(game){
 if(cache.has(game))return cache.get(game);
 if(!searchRequests.has(game))searchRequests.set(game,load(game).finally(()=>searchRequests.delete(game)));
 return searchRequests.get(game);
}
const selectedDetailTabs=new Map();
const href=(game,version='',options={})=>{const q=new URLSearchParams({game,screen:'versions'});if(version)q.set('version',version);for(const [k,v] of Object.entries(options))if(v)q.set(k,v);return '/?'+q;};
const entryHref=e=>`/?game=${e.game}&entry=${encodeURIComponent(e.id)}`;
const labels={'official-notes':'官方更新说明','official-overview':'官方预告 + 社区索引','launch-index':'开服内容索引'};
async function load(game){
 const response=await fetch(`/api/versions/${game}`,{cache:'no-store',signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw Error('版本档案暂时无法读取，请重新启动 Wiki 后重试');
 const data=await response.json();cache.set(game,data);return data;
}
function outfitArtworks(item,game,index,entries){
 if(!index)return [];
 const title=String(item.name??'').trim(),quoted=[...title.matchAll(/[「『“"\[]([^」』”"\]]+)[」』”"\]]/g)].map(match=>match[1]);
 const characters=[...new Map([...entries,...index.entries??[]].filter(entry=>entry.game===game&&entry.category==='characters').map(entry=>[entry.id,entry])).values()];
 const owner=characters.find(entry=>['——','—','-','·'].some(mark=>title.startsWith(entry.name+mark)));
 const matches=[];
 for(const entry of characters){
  if(owner&&entry.id!==owner.id)continue;
  for(const choice of index.variants?.[entry.id]??[]){
   if(choice.type!=='skin'||!isLocalImage(choice.image))continue;
   const name=String(choice.label??'').replace(/^皮肤[·:：]\s*/,''),base=name.split('·')[0];
   const names=[name,base],matched=names.find(name=>quoted.length?quoted.includes(name):title===name||title.endsWith('·'+name)||title.endsWith(' · '+name));
   if(matched)matches.push({...choice,entryId:entry.id,alt:entry.name+' · '+name,variant:name===matched?'':name.slice(matched.length).replace(/^·/,'')});
  }
 }
 if(!owner&&new Set(matches.map(choice=>choice.entryId)).size>1)return [];
 return [...new Map(matches.map(choice=>[choice.image,choice])).values()];
}
function itemHTML(item,artworks,origin){
 const attributes=[...(item.explanation?[`<p class="version-explanation">${escape(item.explanation)}</p>`]:[]),...(item.times??[]).map(t=>`<div class="version-fact"><b>时间</b><span>${escape(t)}</span></div>`),...(item.requirements??[]).map(t=>`<div class="version-fact"><b>条件</b><span>${escape(t)}</span></div>`),...(item.facts??[]).map(t=>`<p>${escape(t)}</p>`)];
 if(item.values?.length)attributes.push(`<div class="version-fact"><b>公告数值</b><span>${escape(item.values.join(' · '))}</span></div>`);
 if(item.changes?.length)attributes.push(`<div class="version-fact"><b>调整值</b><span>${escape(item.changes.join(' · '))}</span></div>`);
 if(item.issueCount)attributes.push(`<p>公告列出 ${item.issueCount} 项修复${item.targets?.length?'，涉及：'+escape(item.targets.join(' / ')):''}。具体问题与修复条件以对应公告为准。</p>`);
 const artworkImages=Array.isArray(artworks)&&artworks.length?`<div class="version-outfit-artworks">${artworks.map(choice=>`<figure><img src="${escape(choice.image)}" alt="${escape(choice.alt)}" loading="lazy" decoding="async">${artworks.length>1?`<figcaption>${escape(choice.variant||choice.label.replace(/^皮肤·/,''))}</figcaption>`:''}</figure>`).join('')}</div>`:'';
 return `<article class="version-fact-card"><div class="version-item-title"><strong>${escape(item.name)}</strong>${origin?`<a class="version-item-origin" href="${href(origin.game,origin.version)}" title="${escape(origin.title)}">${escape(origin.alias??origin.version)} 版本 ↗</a>`:''}${item.availability?`<span class="tag">${item.availability==='permanent'?'永久开放':item.availability==='limited'?'限时内容':''}</span>`:''}</div>${item.group?`<small class="version-item-group">${escape(item.group)}</small>`:''}${item.sourceKind==='community'?'<small class="version-item-group">开服主要内容</small>':''}${attributes.join('')}${artworkImages}</article>`;
}
function sectionHTML(section,game,heading=false,artworkIndex=null,entries=[]){
 const key=`wiki-version-columns:${game}:${section.key}`;
 return `<section class="version-section version-tab-section" id="version-${section.key}">${heading?`<div class="version-section-header"><h3>${escape(section.label)}</h3></div>`:''}<div class="version-section-body"><div class="version-section-tools"><span class="version-item-count">${section.items.length} 项</span><label>每行 <select data-layout-key="${key}" aria-label="${escape(section.label)}每行数量">${columnOptions(layoutSetting(key),4)}</select></label></div>${section.key==='outfits'&&artworkIndex?.error?'<p class="version-note">立绘暂时无法读取，请刷新后重试。</p>':''}<div class="version-facts-grid" ${gridLayout(key,2,{max:4,minCell:270})}>${section.items.map(item=>itemHTML(item,section.key==='outfits'?outfitArtworks(item,game,artworkIndex,entries):[])).join('')}</div></div></section>`;
}
// 仅登记版本公告或本地版本档案已明确列出的调整，关联精确条目 ID。
const changes=[];
function record(game,version,ids,title,text,category='characters'){
 for(const id of ids)changes.push({game,version,id:`${game}-${category}-${id}`,title,text});
}
record('genshin','6.2',[22,29,38,41,31,43,20].map(n=>10000000+n),'魔女的课业','达到 70 级并完成对应课业可解锁额外天赋「魔女的前夜礼」。队伍编入至少两名魔导角色时可触发「魔导·秘仪」。');
record('genshin','6.7',[86,58,71,109,35,39,24].map(n=>10000000+n),'魔女的谕示','完成引导任务并达到 70 级后，可揭晓对应谕示，解锁「明解的谕示」强化效果。');
record('starrail','3.4',[1006,1205,1005,1212],'砺烁新辉','新获得和已有角色默认使用加强后的能力。');
record('starrail','4.0',[1306,1307],'砺烁新辉','列入 4.0 版本「砺烁新辉」加强角色名单。');
record('starrail','4.2',[1310,1217,1102,1004],'砺烁新辉','列入 4.2 版本「砺烁新辉」加强角色名单。');
record('starrail','4.7',[1308,1213,1204],'奇缘星魂','持有角色与对应的奇缘星魂道具即可解锁额外能力及主题插画，无普通星魂等级要求。');
record('starrail','4.7',[1501,1502,1503,1505,1506,1513,8009,8010],'欢愉命途升格','阿哈持有「欢愉万相」时，专属固有行迹生效，笑点与好活当赏升级为爽点与绝活共赏。');
function entryChanges(entry){return changes.filter(c=>c.id===entry.id).reverse()}
const supportsComparison=game=>game==='genshin'||game==='starrail';
const comparisonHref=c=>`${href(c.game)}#upgrade-${c.id}`;
let comparisonRequest;
function loadComparisons(){
 return comparisonRequest??=fetch('/character-changes.json').then(response=>{
  if(!response.ok)throw Error('无法读取强化资料');
  return response.json();
 }).catch(error=>{comparisonRequest=null;throw error});
}

// 对齐相同语句，只突出发生变化的片段，数字和百分号作为整体比较。
function compareText(before,after){
 const split=s=>s.match(/\d+(?:\.\d+)?%?|[A-Za-z]+|./gs)??[];
 const a=split(before),b=split(after);
 const table=Array.from({length:a.length+1},()=>new Uint16Array(b.length+1));
 for(let i=a.length-1;i>=0;i--)for(let j=b.length-1;j>=0;j--)
  table[i][j]=a[i]===b[j]?1+table[i+1][j+1]:Math.max(table[i+1][j],table[i][j+1]);
 const same=[new Set(),new Set()];
 for(let i=0,j=0;i<a.length&&j<b.length;){
  if(a[i]===b[j]){same[0].add(i++);same[1].add(j++)}
  else if(table[i+1][j]>=table[i][j+1])i++;
  else j++;
 }
 return [a,b].map((tokens,k)=>{
  const similar=table[0][0]>.55*Math.max(a.length,b.length);
  return tokens.map((t,i)=>{
   if(/^\d/.test(t)&&!same[k].has(i))return `<strong>${escape(t)}</strong>`;
   if(similar&&!same[k].has(i))return `<mark>${escape(t)}</mark>`;
   return escape(t);
  }).join('').replaceAll('</mark><mark>','');
 });
}
function comparisonHTML(c,rows){
 const title=`<header><h2><a href="${entryHref(c.entry)}">${escape(c.entry.name)}</a></h2><span>${escape(c.title)}</span><a href="${href(c.game,c.version)}">${c.version} 版本档案 ↗</a></header>`;
 const intro=c.title==='砺烁新辉'?'':`<p>${escape(c.text)}</p>`;
 return title+intro+rows.map(([label,before,after])=>{
  const [left,right]=compareText(before,after);
  const extra=label==='星神★阿哈 · 星魂 2';
  return `<section class="upgrade-row"><h3>${escape(label)}</h3><div class="upgrade-pair"><div><b>${extra?'升格后 · 阿哈未解锁星魂 2':'强化前'}</b>${left}</div><div><b>${extra?'升格后 · 阿哈已解锁星魂 2':'强化后'}</b>${right}</div></div></section>`;
 }).join('');
}
function bindArchiveViews(root,game,entries){
 const byId=new Map(entries.map(e=>[e.id,e]));
 const roster=changes.filter(c=>c.game===game&&byId.has(c.id)).map(c=>({...c,entry:byId.get(c.id)}))
  .sort((a,b)=>b.version.localeCompare(a.version,'zh',{numeric:true}));
 const view=root.querySelector('.upgrade-view'),tabs=root.querySelectorAll('[data-archive-view]');
 const archive=root.querySelector('.version-index-panel'),stats=root.querySelector('.version-overview');
 let selected=location.hash.slice('#upgrade-'.length),ready=false;
 function select(c){
  selected=c?.id;
  const url=new URL(location.href);
  url.hash=c?'upgrade-'+c.id:'upgrades';
  history.replaceState(history.state,'',url);
 }
 async function show(upgrades){
  for(const button of tabs)button.setAttribute('aria-pressed',String((button.dataset.archiveView==='upgrades')===upgrades));
  stats.hidden=archive.hidden=upgrades;
  view.hidden=!upgrades;
  if(!upgrades){
   if(location.hash.startsWith('#upgrade'))history.replaceState(history.state,'',location.pathname+location.search);
   return;
  }
  if(ready){select(roster.find(c=>c.id===selected));return}
  view.textContent='正在读取强化资料…';
  let data;
  try{data=await loadComparisons()}catch{view.innerHTML='<button type="button">重新加载强化资料</button>';view.querySelector('button').onclick=()=>show(true);return}
  if(ready||view.hidden||!root.isConnected)return;
  ready=true;
  const versions=[...new Set(roster.map(c=>c.version))];
  view.innerHTML=`<aside class="panel upgrade-picker"><div><input type="search" placeholder="搜索角色" aria-label="搜索强化角色"><select aria-label="强化版本"><option value="">全部版本</option>${versions.map(v=>`<option>${v}</option>`).join('')}</select></div><nav aria-label="强化角色"></nav></aside><article class="panel upgrade-content"></article>`;
  const search=view.querySelector('input'),version=view.querySelector('select'),nav=view.querySelector('nav'),article=view.querySelector('article');
  function detail(c){
   select(c);
   for(const button of nav.querySelectorAll('button'))button.setAttribute('aria-pressed',String(button.dataset.upgrade===selected));
   article.innerHTML=!c?'<p class="empty">没有符合条件的角色</p>':data[c.id]?comparisonHTML(c,data[c.id]):`<p>${escape(c.text)}</p>`;
  }
  function filter(){
   const matches=roster.filter(c=>(!version.value||version.value===c.version)&&c.entry.name.toLowerCase().includes(search.value.trim().toLowerCase()));
   nav.innerHTML=matches.map((c,i)=>`${matches[i-1]?.title===c.title&&matches[i-1].version===c.version?'':`<h3>${c.version} · ${escape(c.title)}</h3>`}<button type="button" data-upgrade="${c.id}">${isLocalImage(c.entry.image)?`<img src="${escape(c.entry.image)}" alt="">`:''}${escape(c.entry.name)}</button>`).join('');
   detail(matches.find(c=>c.id===selected)??matches[0]);
   const active=nav.querySelector('[aria-pressed="true"]');
   if(active)nav.scrollTop=Math.max(0,active.offsetTop-nav.clientHeight/2);
  }
  nav.onclick=event=>{
   const button=event.target.closest('[data-upgrade]');
   if(!button)return;
   detail(roster.find(c=>c.id===button.dataset.upgrade));
   if(article.getBoundingClientRect().top<0)root.scrollIntoView({block:'start'});
  };
  search.oninput=version.onchange=filter;
  filter();
 }
 for(const button of tabs)button.onclick=()=>show(button.dataset.archiveView==='upgrades');
 show(location.hash.startsWith('#upgrade'));
}
function changeHistoryHTML(entry){
 return entryChanges(entry).map(c=>`<p><a href="${href(c.game,c.version)}">${c.version} · ${escape(c.title)}</a>　${escape(c.text)}　<a href="${comparisonHref(c)}">强化对比</a></p>`).join('');
}
function changesHTML(game,entries,version){
 const byId=new Map(entries.map(x=>[x.id,x])),groups=new Map();
 for(const c of changes.toReversed()){
  if(c.game!==game||version&&c.version!==version||!byId.has(c.id))continue;
  const key=c.version+c.text;
  if(!groups.has(key))groups.set(key,{...c,links:[]});
  const entry=byId.get(c.id);
  groups.get(key).links.push(`<a href="${comparisonHref(c)}">${escape(entry.name)}</a>`);
 }
 if(!groups.size)return '';
 const rows=[...groups.values()].map(c=>`<div class="change-row"><b><a href="${href(game,c.version)}">${c.version} · ${escape(c.title)}</a></b><div>${c.links.reverse().join('　')}<p>${escape(c.text)}</p></div></div>`).join('');
 return `<section class="version-overview-section"><h3>本版调整</h3>${rows}</section>`;
}
export {entryChanges,changeHistoryHTML};
function associatedHTML(association){
 const cards=items=>items.map(e=>`<a class="version-entity" href="${entryHref(e)}">${e.image?`<img src="${escape(e.image)}" loading="lazy" alt="">`:''}<span>${escape(e.name)}<small>${escape([e.element,e.type].filter(Boolean).join(' · '))}${e.releaseDate?' · 首次可获取 '+escape(e.releaseDate):''}</small></span></a>`).join('');
 return [['characters','新增角色'],['equipment','新增装备与套装']].filter(([key])=>association[key].length).map(([key,label])=>`<section class="version-overview-section" id="version-linked-${key}"><div class="version-section-header"><h3>${label}</h3><small>${association[key].length} 条</small></div><div class="version-section-body version-linked-grid">${cards(association[key])}</div></section>`).join('');
}
function bannerHTML(banners,game,entries){
 if(!banners.length)return '<p class="version-note">当前资料库没有该版本的卡池记录。</p>';
 const periods=groupBannerPeriods(banners),policy=bannerHistoryLayout(banners),key=`wiki-version-columns:${game}:${policy.scope}`;
 const context={entries:new Map(entries.map(entry=>[`${entry.game}:${entry.id}`,entry])),escape,href:entryHref,asOf:new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Shanghai'})};
 return `<div class="version-section-tools"><span class="version-item-count">共 ${banners.length} 个卡池 · ${periods.length} 组安排</span><label>每行 <select data-layout-key="${key}" aria-label="卡池安排每行数量">${columnOptions(layoutSetting(key),2)}</select></label></div><div class="banner-history-grid version-banner-history" ${gridLayout(key,policy.base,{max:2,minCell:600})}>${periods.map(period=>bannerPeriodHTML(period,context)).join('')}</div>`;
}
function detailHTML(data,v,game,entries,listOptions,artworkIndex=null){
 const scheduledEntries=withBannerSchedules(entries),association=versionAssociations(v.version,scheduledEntries,game),index=data.versions.indexOf(v),next=data.versions[index-1],prev=data.versions[index+1];
 const timing=v.maintenance??{};
 const overview=`<section class="version-overview-section" id="version-maintenance"><div class="version-section-header"><h3>版本更新安排</h3></div><div class="version-timing"><div><small>更新 / 开服日</small><strong>${escape(v.releaseDate??'尚未核实')}</strong></div>${timing.start?`<div><small>维护开始 · ${escape(timing.timeZone)}</small><strong>${escape(timing.start)}</strong></div>`:''}${timing.estimatedHours?`<div><small>公告预计维护时长</small><strong>${timing.estimatedHours} 小时</strong></div>`:''}${timing.end?`<div><small>公告明示版本结束 · UTC+8</small><strong>${escape(timing.end)}</strong></div>`:''}</div></section>${associatedHTML(association)}${changesHTML(game,entries,v.version)}${v.sections.filter(s=>['characters','equipment'].includes(s.key)&&s.items.length).map(s=>sectionHTML(s,game,true)).join('')}`;
 const tabs=[{key:'overview',label:'版本概览',body:overview},
  {key:'banners',label:'卡池安排',body:`<div id="version-banners">${bannerHTML(association.banners,game,scheduledEntries)}</div>`},
  ...v.sections.filter(s=>!['characters','equipment'].includes(s.key)&&s.items.length).map(s=>({key:s.key,label:s.label,body:sectionHTML(s,game,false,artworkIndex,entries)})),
  ...(v.gaps?.length?[{key:'gaps',label:'待补齐项',body:`<ul id="version-gaps" class="version-gap-list">${v.gaps.map(t=>`<li>${escape(t)}</li>`).join('')}</ul>`}]:[])];
 return `<div class="version-navigation"><a class="detail-back" href="${href(game,'',listOptions)}">← 返回版本档案</a><div>${prev?`<a href="${href(game,prev.version,listOptions)}">← ${escape(prev.alias??prev.version)}</a>`:''}${next?`<a href="${href(game,next.version,listOptions)}">${escape(next.alias??next.version)} →</a>`:''}</div></div><div class="version-detail"><article class="panel article version-detail-article"><div class="version-detail-head"><h1>${escape(v.title)}</h1><div class="meta"><span>${escape(v.version)} 版本${v.alias?' · '+escape(v.alias):''}</span><span>${escape(v.releaseDate??'上线日期待核查')}</span><span>${labels[v.coverage]??'版本资料'}</span></div></div><div class="version-detail-tabs" role="tablist" aria-label="版本详情栏目" data-disclosure-ignore>${tabs.map((tab,i)=>`<button type="button" class="version-detail-tab ${i?'':'active'}" role="tab" id="version-tab-${escape(tab.key)}" data-version-tab="${escape(tab.key)}" aria-controls="version-panel-${escape(tab.key)}" aria-selected="${!i}" tabindex="${i?-1:0}">${escape(tab.label)}</button>`).join('')}</div>${tabs.map((tab,i)=>`<section class="version-tab-panel" role="tabpanel" id="version-panel-${escape(tab.key)}" data-version-panel="${escape(tab.key)}" aria-labelledby="version-tab-${escape(tab.key)}" tabindex="0" ${i?'hidden':''}>${tab.body}</section>`).join('')}</article></div>`;
}
function bindVersionTabs(root,{game,version,hash=location.hash}){
 const buttons=[...root.querySelectorAll('[data-version-tab]')],panels=[...root.querySelectorAll('[data-version-panel]')];
 if(!buttons.length)return ()=>null;
 const memoryKey=`${game}:${version}`;
 function select(key,{focus=false,updateHash=false}={}){
  const selected=buttons.find(button=>button.dataset.versionTab===key);if(!selected)return false;
  for(const button of buttons){const active=button===selected;button.classList.toggle('active',active);button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1;}
  for(const panel of panels)panel.hidden=panel.dataset.versionPanel!==key;
  selectedDetailTabs.set(memoryKey,key);
  if(focus)selected.focus({preventScroll:true});
  if(updateHash)history.replaceState(history.state,'',`#${selected.getAttribute('aria-controls')}`);
  return true;
 }
 function reveal(anchor){
  let id;try{id=decodeURIComponent(String(anchor).replace(/^#/,''));}catch{return null;}
  const target=[...root.querySelectorAll('[id]')].find(element=>element.id===id),panel=target?.closest('[data-version-panel]');
  if(panel)select(panel.dataset.versionPanel);return panel?target:null;
 }
 const target=reveal(hash);
 if(!target&&!select(selectedDetailTabs.get(memoryKey)))select('overview');
 if(target)requestAnimationFrame(()=>{if(root.isConnected)target.scrollIntoView({block:'start'});});
 root.addEventListener('click',event=>{const button=event.target.closest('[data-version-tab]');if(button&&root.contains(button))select(button.dataset.versionTab,{updateHash:true});});
 root.addEventListener('keydown',event=>{
  const button=event.target.closest('[data-version-tab]');if(!button||!root.contains(button))return;
  const index=buttons.indexOf(button),next=event.key==='ArrowRight'?(index+1)%buttons.length:event.key==='ArrowLeft'?(index+buttons.length-1)%buttons.length:event.key==='Home'?0:event.key==='End'?buttons.length-1:-1;
  if(next<0)return;event.preventDefault();select(buttons[next].dataset.versionTab,{focus:true,updateHash:true});
 });
 return reveal;
}
export function versionCardHTML(v,{game,entries=[],targetHref}={}){const linked=versionAssociations(v.version,entries,game);return `<a class="version-card" href="${targetHref??href(game,v.version)}"><div class="version-card-top"><strong>${escape(v.version)}</strong>${v.alias?`<span>${escape(v.alias)}</span>`:''}<time>${escape(v.releaseDate??'日期待核查')}</time></div><h2>${escape(v.title)}</h2><div class="version-card-tags">${v.sections.filter(section=>!['characters','equipment','fixes','collection','enemies'].includes(section.key)).map(section=>`<span>${escape(section.label)}</span>`).join('')}</div><div class="version-card-meta">新增 ${linked.characters.length} 角色 · ${linked.equipment.length} 装备 / 套装${changes.some(c=>c.game===game&&c.version===v.version)?' · 有调整':''} · ${linked.banners.length} 卡池记录</div>${v.gaps?.length?'<small>有待补齐项</small>':''}</a>`;}
function listHTML(data,game,gameName,entries,s){
 const options={search:s.search,major:s.archiveMajor,section:s.archiveSection,direction:s.direction,since:s.since,until:s.until};
 const selected=selectVersions(data.versions,options),majors=[...new Set(data.versions.map(v=>v.version.split('.')[0]))],keys=Object.keys(VERSION_SECTIONS).filter(k=>data.versions.some(v=>v.sections.some(section=>section.key===k)));
 const key=`wiki-version-columns:${game}:index`,notes=data.versions.filter(v=>v.coverage==='official-notes').length;
 const cards=selected.map(v=>versionCardHTML(v,{game,entries,targetHref:href(game,v.version,{q:s.search,major:s.archiveMajor,topic:s.archiveSection,direction:s.direction==='asc'?'asc':'',since:s.since,until:s.until})})).join('');
 const versionOptions=(value,empty)=>`<option value="">${empty}</option>`+data.versions.map(v=>`<option value="${v.version}" ${value===v.version?'selected':''}>${escape(v.alias?v.alias+'（'+v.version+'）':v.version)} · ${escape(v.title)}</option>`).join('');
 const returnees=s.since&&s.until?returneeGroups(data.versions,s.since,s.until):null;
 return `<div class="heading version-index-heading"><div>${supportsComparison(game)?`<h1 class="archive-views"><button type="button" data-archive-view="versions">版本档案</button><button type="button" data-archive-view="upgrades">角色强化</button></h1>`:'<h1>版本档案</h1>'}</div><div class="version-overview"><div><b>${data.versions.length}</b><span>历史版本</span></div><div><b>${notes}</b><span>有官方更新说明</span></div><div><b>${data.versions.filter(v=>v.gaps?.length).length}</b><span>有明确待补齐项</span></div></div></div>${supportsComparison(game)?'<div class="upgrade-view" hidden></div>':''}<div class="panel version-index-panel"><div class="version-filters" data-disclosure-ignore><label>大版本 <select id="archive-major"><option value="">全部</option>${majors.map(m=>`<option value="${m}" ${s.archiveMajor===m?'selected':''}>${m}.x${game==='genshin'&&m==='6'?' / 月之系列':''}</option>`).join('')}</select></label><label>内容 <select id="archive-topic"><option value="">全部内容</option>${keys.map(k=>`<option value="${k}" ${s.archiveSection===k?'selected':''}>${VERSION_SECTIONS[k]}</option>`).join('')}</select></label><label>排序 <select id="archive-direction"><option value="desc" ${s.direction!=='asc'?'selected':''}>最新在前</option><option value="asc" ${s.direction==='asc'?'selected':''}>最早在前</option></select></label><label>每行 <select data-layout-key="${key}" aria-label="版本档案每行数量">${columnOptions(layoutSetting(key),5)}</select></label><span class="version-result-count">${selected.length} / ${data.versions.length} 个版本</span></div><div class="version-returnee-controls" data-disclosure-ignore><strong>回坑补课</strong><label>上次玩到 <select id="archive-since" aria-label="上次玩到的版本">${versionOptions(s.since,'选择版本')}</select></label><label>查看到 <select id="archive-until" aria-label="回坑查看到的版本">${versionOptions(s.until,'选择版本')}</select></label>${s.since||s.until?'<button type="button" id="archive-reset-range" class="subtle-action">清空范围</button>':''}${returnees?'<div data-page-fold-target></div>':''}</div>${returnees?`<div class="version-returnee">${returnees.length?returnees.map(group=>`<details open class="version-section"><summary><span>${escape(group.label)}</span><small>${group.items.length} 项</small></summary><div class="version-section-body"><div class="version-facts-grid">${group.items.map(({item,...origin})=>itemHTML(item,null,{...origin,game})).join('')}</div></div></details>`).join(''):'<p class="version-note">所选范围内暂无常驻新增内容。</p>'}</div>`:''}<div class="version-card-grid" ${gridLayout(key,3,{max:5,minCell:280})}>${cards||'<p class="empty">没有符合条件的版本。</p>'}</div></div>`;
}
export async function mountVersionArchives({host,game,gameName,entries,state,navigate}){
 const marker=document.createElement('div');marker.className='version-archive-root';marker.innerHTML='<p class="panel empty">正在读取版本档案…</p>';host.replaceChildren(marker);
 try{
  const data=await load(game);if(!marker.isConnected)return;
  const v=state.archiveVersion?data.versions.find(v=>v.version===state.archiveVersion):null;
  const artworkIndex=v?.sections.some(section=>section.key==='outfits'&&section.items.length)?await loadArtworkIndex().catch(error=>({error:error.message})):null;
  if(!marker.isConnected)return;
  marker.innerHTML=state.archiveVersion?(v?detailHTML(data,v,game,entries,{q:state.search,major:state.archiveMajor,topic:state.archiveSection,direction:state.direction==='asc'?'asc':'',since:state.since,until:state.until},artworkIndex):`<div class="panel empty"><strong>未收录 ${escape(state.archiveVersion)} 版本</strong><p><a href="${href(game)}">返回版本档案</a></p></div>`):listHTML(data,game,gameName,entries,state);
  if(!state.archiveVersion&&supportsComparison(game))bindArchiveViews(marker,game,entries);
  const reveal=v?bindVersionTabs(marker,{game,version:v.version}):()=>null;
  marker.addEventListener('click',event=>{const link=event.target.closest('a[href^="#version-"]');if(!link)return;const target=reveal(link.getAttribute('href'));if(!target)return;event.preventDefault();history.replaceState(history.state,'',link.href);target.scrollIntoView({block:'start'});});
  marker.addEventListener('change',event=>{const fields={'archive-major':'archiveMajor','archive-topic':'archiveSection','archive-direction':'direction','archive-since':'since','archive-until':'until'},field=fields[event.target.id];if(!field)return;const patch={[field]:event.target.value};if(field==='since'&&!state.until)patch.until=data.versions[0].version;navigate(patch,{scroll:false});});
  marker.querySelector('#archive-reset-range')?.addEventListener('click',()=>navigate({since:'',until:''},{scroll:false}));
 }catch(error){if(marker.isConnected)marker.innerHTML=`<div class="panel empty"><strong>版本档案读取失败</strong><p>${escape(error.message)}</p></div>`;}
}
export async function mountVersionSources(host,game){
 try{const data=cache.get(game)??await load(game);if(!host.isConnected)return;
  host.innerHTML=`<label class="entry-source-search">版本 <select aria-label="查看版本来源">${data.versions.map(v=>`<option value="${v.version}">${escape(v.alias??v.version)} · ${escape(v.title)}</option>`).join('')}</select></label><div class="version-source-content"></div><p class="version-note">条目备份不含版本档案及来源快照。</p>`;
  const show=()=>{const v=data.versions.find(v=>v.version===host.querySelector('select').value);host.querySelector('.version-source-content').innerHTML=`<ul class="source-list source-compact">${v.sourceRefs.map(s=>`<li><a href="${escape(s.url)}" target="_blank" rel="noopener noreferrer">${escape(s.name)} ↗</a><small>${escape(s.language==='zh-tw'?'官方繁体原文 · 档案转简体':s.language==='zh-cn'?'官方简体资料':'英语社区版本索引')}${s.revision?' · 修订 '+s.revision:''}${s.sourceUpdatedAt?' · 来源修订时间 '+escape(s.sourceUpdatedAt):''}</small><code>${escape(s.snapshot)}</code></li>`).join('')}</ul><p class="version-note">${escape(v.dateBasis)}${v.gaps?.length?' · '+escape(v.gaps.join('；')):''}</p>`;};host.querySelector('select').addEventListener('change',show);show();
 }catch(error){if(host.isConnected)host.textContent=error.message;}
}
