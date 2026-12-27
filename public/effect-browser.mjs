import { escapeHTML as esc } from './ui-controls.mjs';
import { effectNames, effectFacts } from '/shared/effect-index.mjs';
import { categoryLabel } from '/shared/catalog.mjs';
import { isLocalImage } from '/shared/asset-image.mjs';

export async function mountEffects({host,game,api,entries,query}) {
  const root=document.createElement('section');
  root.className='mechanisms-page effect-browser';
  root.textContent='正在读取技能效果…';
  host.replaceChildren(root);
  const data=await api('effect-index?game='+game);
  if(!root.isConnected)return;
  const sources={skills:'技能与天赋',upgrades:({genshin:'命之座',starrail:'星魂',zenless:'影画'})[game],
    weapons:categoryLabel(game,'weapons'),sets:categoryLabel(game,'sets')};
  const catalog=new Map(entries.map(e=>[e.id,e]));
  const rows=data.filter(row=>catalog.has(row.id)).map(row=>{
    const entry=catalog.get(row.id);
    const text=[entry.name,...(entry.aliases||[]),row.name,row.label,row.description,...row.specs,...Object.keys(row.hits)].join(' ').toLowerCase();
    return {...row,entry,text};
  });
 const key='wiki-effect-filters:'+game,compareKey='wiki-effect-compare:'+game;
 const groups={
  effect:['效果',effectNames.filter(n=>rows.some(row=>row.hits[n]))],
  match:['多选条件',['满足任一','同时满足']],
  target:['作用对象',['自身增益','单体队友','全队增益','敌方减益','对象未明']],
  mode:['生效条件',['常驻','条件触发','解锁效果','条件未明']],
  source:['来源',Object.keys(sources)],
  element:['元素 / 属性',[...new Set(rows.map(row=>row.element).filter(Boolean))]]
 };
 const fresh=()=>({effect:[],match:'满足任一',target:'',mode:'',source:'',element:'',order:''});
 let filters=fresh(),compared=new Set(),limit=36,composing=false;
 rows.forEach((row,i)=>{
  row.index=i;
  row.key=JSON.stringify([row.href,row.name,row.label]);
  row.facts=Object.fromEntries(Object.keys(row.hits).map(tag=>[tag,effectFacts(row,tag,row.entry.name)]));
 });
 const byLink=new Map(rows.map(row=>[row.key,row]));
 try{
  const saved=JSON.parse(sessionStorage.getItem(key));
  if(!query&&saved){
   for(const [k,[,values]] of Object.entries(groups)){
    if(k==='effect')filters.effect=values.filter(v=>[saved.effect].flat().includes(v));
    else if(values.includes(saved[k]))filters[k]=saved[k];
   }
   query=typeof saved.query==='string'?saved.query:'';
   if(filters.effect.length===1&&['%','点'].includes(saved.order))filters.order=saved.order;
  }
  const ids=JSON.parse(sessionStorage.getItem(compareKey));
  if(Array.isArray(ids))compared=new Set(ids.filter(k=>byLink.has(k)).slice(0,4));
 }catch{}
 root.innerHTML=`<div class="heading mechanisms-heading"><h1>技能效果反查</h1>
   <input type="search" class="mechanisms-search" aria-label="搜索技能效果" placeholder="角色、装备、技能、效果或触发条件" value="${esc(query||'')}"></div>
   <section class="panel mechanisms-panel"><div class="filters mechanism-controls">
   ${Object.entries(groups).map(([id,[title,values]])=>`<div class="facet-row" data-group="${id}"><div class="facet-label">${title}</div><div class="facet-options">
   ${(id==='match'?values:['',...values]).map(value=>`<button class="chip" data-filter="${id}" data-value="${esc(value)}">${esc(sources[value]||value||'全部')}</button>`).join('')}</div></div>`).join('')}
   </div><div class="result-meta"><span data-total title="按原文识别，数值取所示等级"></span><label title="单选效果可按同单位数值排序，其他结果排在后面">排序 <select data-order><option value="">默认顺序</option><option value="%">百分比从高到低</option><option value="点">固定点数从高到低</option></select></label><button class="subtle-action" data-reset>清空筛选</button></div>
   
   <div class="effect-comparison"></div><div class="effect-rows"></div></section>`;
 const input=root.querySelector('input'),out=root.querySelector('.effect-rows'),order=root.querySelector('[data-order]'),tray=root.querySelector('.effect-comparison');
 const active=(id,value)=>id==='effect'?value?filters.effect.includes(value):!filters.effect.length:filters[id]===value;
 function tagsFor(row){
  const candidates=filters.effect.length?filters.effect:Object.keys(row.hits);
  return candidates.filter(tag=>{
   const f=row.facts[tag];
   return f&&(!filters.target||f.targets.includes(filters.target))&&(!filters.mode||f.modes.includes(filters.mode));
  });
 }
 function renderCompare(){
  const items=[...compared].map(h=>byLink.get(h));
  tray.innerHTML=items.length?`<div class="compare-head"><b>临时对比 · ${items.length} / 4</b><button class="subtle-action" data-clear>清空对比</button></div>
   <div class="compare-items" style="--compare-count:${items.length}">${items.map(row=>`<article>
   <button class="subtle-action" data-compare="${row.index}">移除</button><b>${esc(row.entry.name)}</b>
   <a href="${esc(row.href)}">${esc(row.name)} ↗</a><small>${esc([sources[row.source],row.label].filter(Boolean).join(' · '))}</small>
   ${Object.entries(row.facts).map(([tag,f])=>`<div>${esc(tag)} ${f.amount?`<b>${f.amount.value}${f.amount.unit}</b>`:''} · ${esc([...f.targets,...f.modes].join(' / '))}</div>`).join('')}
   <p>${esc(row.description)}</p>${row.specs.length?`<small>${esc(row.specs.join(' · '))}</small>`:''}</article>`).join('')}</div>`:'';
  for(const b of out.querySelectorAll('[data-compare]')){
   const chosen=compared.has(rows[b.dataset.compare].key);
   b.textContent=chosen?'已加入对比':'加入对比';
   b.disabled=!chosen&&compared.size>=4;b.setAttribute('aria-pressed',String(chosen));
  }
  try{sessionStorage.setItem(compareKey,JSON.stringify([...compared]))}catch{}
 }
 function draw(){
  const words=input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const terms=[...new Set([...words,...filters.effect])].sort((a,b)=>b.length-a.length);
  const pattern=terms.length?new RegExp('('+terms.map(t=>t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')+')','gi'):null;
  const highlight=s=>pattern?String(s).split(pattern).map((part,i)=>i%2?`<mark>${esc(part)}</mark>`:esc(part)).join(''):esc(s);
  const selected=rows.filter(row=>{
   if(filters.source&&row.source!==filters.source||filters.element&&row.element!==filters.element||!words.every(w=>row.text.includes(w)))return false;
   const tags=tagsFor(row);
   if(filters.effect.length&&filters.match==='同时满足')return tags.length===filters.effect.length;
   if(!tags.length&&filters.mode==='解锁效果'&&row.source==='upgrades'&&!filters.target&&!filters.effect.length)return true;
   return !!tags.length||!!words.length&&!filters.effect.length&&!filters.target&&!filters.mode;
  });
  for(const b of root.querySelectorAll('[data-filter]')){
   const on=active(b.dataset.filter,b.dataset.value);
   b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));
  }
  root.querySelector('[data-group=match]').hidden=filters.effect.length<2;
  order.disabled=filters.effect.length!==1;
  if(order.disabled)filters.order='';
  order.value=filters.order;
  const amount=row=>row.facts[filters.effect[0]]?.amount;
  const amountValue=row=>amount(row)?.unit===filters.order?amount(row).value:-1;
  if(filters.order)selected.sort((a,b)=>amountValue(b)-amountValue(a));
  root.querySelector('[data-total]').textContent=selected.length+' 条'+(filters.order?' · 可排序 '+selected.filter(r=>amountValue(r)>=0).length+' 条':'');
  out.innerHTML=selected.slice(0,limit).map(row=>{
   const e=row.entry,tags=Object.keys(row.hits),matches=tagsFor(row);
   const evidence=filters.effect.length?[...new Set(matches.map(t=>row.hits[t]))].join('。\n'):words.length?row.description:row.hits[matches[0]]||row.description;
   const facts=matches.map(t=>row.facts[t]);
   const labels=[...new Set(facts.flatMap(f=>[...f.targets,...f.modes]))].filter(v=>!v.endsWith('未明'));
   if(row.source==='upgrades'&&!labels.includes('解锁效果'))labels.push('解锁效果');
   const specs=row.specs.filter(s=>s!==evidence&&(/持续时间|冷却时间/.test(s)||terms.some(t=>s.includes(t))));
   return `<article class="effect-row">
    <a class="effect-owner" href="${esc(row.href)}">${isLocalImage(e.image)?`<img loading="lazy" alt="" src="${esc(e.image)}">`:''}<span><strong>${highlight(e.name)}</strong><small>${esc([row.element,sources[row.source]].filter(Boolean).join(' · '))}</small></span></a>
    <div><a class="effect-title" href="${esc(row.href)}">${highlight(row.name)} ↗</a> <small>${esc(row.label)}</small>
    ${filters.order&&amountValue(row)>=0?`<b class="effect-value">${amountValue(row)}${filters.order}</b>`:''}
    <p>${highlight(evidence)}</p>${labels.length?`<small>${esc(labels.join(' · '))}</small> `:''}${specs.length?`<small>${highlight(specs.join(' · '))}</small>`:''}
    ${row.description!==evidence||row.specs.length?`<details><summary>条件与数值</summary><p>${highlight([row.description,...row.specs].join('\n'))}</p></details>`:''}</div>
    <div class="effect-tags">${tags.map(tag=>`<button class="chip" data-filter="effect" data-value="${esc(tag)}" aria-pressed="${active('effect',tag)}">${esc(tag)}</button>`).join('')}<button class="subtle-action" data-compare="${row.index}">加入对比</button></div></article>`;
  }).join('')||'<p class="empty">没有匹配的效果。</p>';
  if(selected.length>limit)out.insertAdjacentHTML('beforeend','<button class="button-secondary" data-more>显示更多</button>');
  renderCompare();
  try{sessionStorage.setItem(key,JSON.stringify({...filters,query:input.value}))}catch{}
 }
 input.oncompositionstart=()=>{composing=true};
 input.oncompositionend=()=>{composing=false;limit=36;draw()};
 input.oninput=()=>{if(!composing){limit=36;draw()}};
 order.onchange=()=>{filters.order=order.value;limit=36;draw()};
 root.addEventListener('click',event=>{
  const b=event.target.closest('button');if(!b)return;
  if(b.hasAttribute('data-more')){limit+=36;draw();return}
  if(b.hasAttribute('data-clear')){compared.clear();renderCompare();return}
  if(b.hasAttribute('data-compare')){
   const link=rows[b.dataset.compare].key;
   if(compared.has(link))compared.delete(link);else if(compared.size<4)compared.add(link);
   renderCompare();return;
  }
  const {filter:id,value}=b.dataset;
  if(b.hasAttribute('data-reset')){input.value='';filters=fresh()}
  else if(id==='effect')filters.effect=!value?[]:active(id,value)?filters.effect.filter(v=>v!==value):[...filters.effect,value];
  else if(id)filters[id]=value;
  else return;
  limit=36;draw();
 });
 draw();
}
