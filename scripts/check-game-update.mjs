// 默认只读核对本地更新批次，候选文件采用 data/catalog 的 entries 格式。
import {writeFileSync,mkdirSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,existsSync,readdirSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,join,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {auditLibrary} from '../lib/content-audit.mjs';
import {loadMediaRegistry} from '../lib/media-registry.mjs';
import {catalogConfirmed} from '../shared/key-dates.mjs';
import {withBannerSchedules} from '../shared/banner-schedule.mjs';
import {validateEntry,isExcludedEntry} from '../shared/catalog.mjs';
import {isDeepStrictEqual} from 'node:util';

const root=fileURLToPath(new URL('../',import.meta.url));
const read=file=>JSON.parse(readFileSync(resolve(root,file),'utf8').replace(/^\uFEFF/,''));
const args=process.argv.slice(2);
const option=name=>args.find(x=>x.startsWith('--'+name+'='))?.split('=').slice(1).join('=');
const game=option('game'),games=['genshin','starrail','zenless'];
if(game&&!games.includes(game))throw Error('游戏编号无效');
const db=new DatabaseSync(join(root,'data/library/wiki.sqlite'),{readOnly:true});
let rows;
try{rows=db.prepare('SELECT payload FROM entries').all().map(x=>JSON.parse(x.payload))}finally{db.close()}
const byId=new Map(rows.map(e=>[e.id,e])),changes=[],errors=[],notes=[];
const candidate=option('candidate');
const batch=candidate?read(candidate).entries:[];
const before=rows.filter(e=>e.game===game);
const prepare=args.includes('--prepare');
if(prepare&&(!game||!candidate))throw Error('备份前须指定 --game 和 --candidate');
if(!Array.isArray(batch)||candidate&&!batch.length)throw Error('候选资料必须包含非空 entries');
const seen=new Set();
for(const e of batch){
  if(game&&e.game!==game)throw Error('候选包含其他游戏 '+e.id);
  if(seen.has(e.id)||isExcludedEntry(e))throw Error('重复或排除的条目 '+e.id);
  validateEntry(e);seen.add(e.id);
  const original=byId.get(e.id);
  if(!isDeepStrictEqual(original,e))changes.push({id:e.id,name:e.name,action:original?'修改':'新增',
    fields:original?[...new Set([...Object.keys(original),...Object.keys(e)])].filter(k=>!isDeepStrictEqual(original[k],e[k])):[]});
  byId.set(e.id,e);
}
rows=[...byId.values()];
const seed=new Set();
for(const file of readdirSync(join(root,'data/catalog')).filter(x=>x.endsWith('.json'))){
 for(const e of read('data/catalog/'+file).entries){
   if(game&&e.game!==game||isExcludedEntry(e))continue;
   if(seed.has(e.id))errors.push('初始资料重复 '+e.id);
   if(!byId.has(e.id))errors.push('本地库缺少 '+e.id);
   seed.add(e.id);
 }
}
const audit=await auditLibrary({root,entries:rows});
const dates=read('public/key-dates-data.json'),art=read('public/character-artwork-index.json');
const media=await loadMediaRegistry({rootDirectory:root}),versions={};
const inScope=e=>!game||e.game===game;
for(const id of games.filter(id=>!game||game===id)){
 const items=rows.filter(e=>e.game===id),growth=read('data/growth/'+id+'.json');
 const archive=read('data/versions/'+id+'.json').versions[0],rule=dates.games.find(x=>x.id===id);
 const version=audit.coverage.wiki[id];
 versions[id]={version,archive:archive.version,growth:growth.version,calendar:rule.currentVersion,
   additions:items.filter(x=>x.releaseVersion===version).map(x=>x.name)};
 if([archive.version,growth.version,rule.currentVersion].some(v=>v!==version)||rule.currentStart!==archive.releaseDate)errors.push(id+' 版本或起点不一致');
 if(!archive.sourceRefs?.length)errors.push(id+' 缺少版本来源');
 for(const ref of archive.sourceRefs??[])if(ref.snapshot&&!existsSync(resolve(root,ref.snapshot)))errors.push(id+' 缺少来源快照 '+ref.snapshot);
 const confirmed=new Set(catalogConfirmed(items).flatMap(x=>x.entryIds));
 for(const e of withBannerSchedules(items)){
  if(e.banner?.schedule?.key==='lower'&&!confirmed.has(e.id))errors.push('下半时间无法解析 '+e.id);
  if(e.category==='characters'&&(!art.images[e.id]||e.details?.artwork?.image!==art.images[e.id]))errors.push('立绘索引 '+e.id);
  for(const key of e.signatureIds??[]){
   const target=byId.get(key);
   if(target?.category!=='characters'||target.game!==id)errors.push('专武关联 '+e.id+' '+key);
  }
  if(['characters','weapons'].includes(e.category)){
    const variants=Object.keys(e.details?.traveler?.elements??{});
    for(const key of variants.length?variants.map(x=>e.id+'-'+x):[e.id]){
      const p=growth.profiles[key];
      if(!p){errors.push('养成配置 '+key);continue}
      for(const m of [...p.ascensions.flat(),...p.tracks.flatMap(t=>t.steps.flat())]){
        if(m.id&&!growth.materials[m.id])errors.push('材料缺失 '+key+' '+m.id);
      }
    }
  }
 }
}
for(const item of audit.issues.filter(inScope)){
 if(['图片缺失','关联缺失','字段缺失'].includes(item.type))errors.push(item);else notes.push(item);
}
function inspectImages(){
 const referenced=new Set(),temporary=[],legacy=[],unlisted=[],missing=[],duplicates=[],groups=new Map();
 function collect(obj){
   if(typeof obj==='string'&&obj.startsWith('/assets/'))referenced.add(obj.split('?')[0]);
   else if(obj&&typeof obj==='object')for(const value of Object.values(obj))collect(value);
 }
 collect(rows.filter(inScope));collect(art);collect(read('data/character-artwork-variants.json'));
 for(const e of media.entries.filter(inScope))for(const resource of e.resources){
   const current=resource.selected;
   if(current.temporary)temporary.push(current.image);
   for(const c of resource.candidates){if(c.image!==current.image)legacy.push(c.image);collect(c.image)}
 }
 for(const id of Object.keys(versions)){
   collect(read('data/growth/'+id+'.json'));collect(read('data/versions/'+id+'.json'));
   for(const f of readdirSync(join(root,'assets',id),{recursive:true,withFileTypes:true})){
    if(!f.isFile()||!/[.](png|webp|jpe?g|gif|avif|svg)$/i.test(f.name))continue;
    const path=join(f.parentPath,f.name),url='/'+relative(root,path).replaceAll('\\','/');
    if(!referenced.has(url)&&!/\/(branding|elements|paths|types)\//.test(url))unlisted.push(url);
    const bytes=statSync(path).size;
    if(!groups.has(bytes))groups.set(bytes,[]);
    groups.get(bytes).push(url);
   }
 }
 for(const url of referenced)if((!game||url.startsWith('/assets/'+game+'/'))&&!existsSync(join(root,url)))missing.push(url);
 for(const [bytes,paths] of groups){
   if(paths.length<2)continue;
   const hashes=new Map();
   for(const url of paths){
    const hash=createHash('sha256').update(readFileSync(join(root,url))).digest('hex');
    if(!hashes.has(hash))hashes.set(hash,[]);
    hashes.get(hash).push(url);
   }
   for(const images of hashes.values())if(images.length>1)duplicates.push({bytes,images});
 }
 return {missing,temporary,legacy,unlisted,duplicates};
}
const images=args.includes('--media')?inspectImages():undefined;
if(images?.missing.length)errors.push('媒体引用缺失 '+images.missing.length);
let backup;
if(prepare){
  const list=['public/key-dates-data.json','public/character-artwork-index.json','shared/skill-term-data.json',
    'shared/weapon-channel-data.json','data/sources/media-registry.json','data/character-artwork-variants.json',
    'data/versions/'+game+'.json','data/growth/'+game+'.json',
    ...readdirSync(join(root,'data/catalog')).filter(x=>x.endsWith('.json')).map(x=>'data/catalog/'+x)];
  const files=Object.fromEntries(list.map(p=>[p,readFileSync(join(root,p)).toString('base64')]));
  const stamp=new Date().toISOString().replace(/[-:.]/g,'');
  backup='data/backups/'+game+'-before-'+stamp+'.json.gz';
  mkdirSync(join(root,'data/backups'),{recursive:true});
  writeFileSync(join(root,backup),gzipSync(JSON.stringify({game,files,entries:before.filter(e=>seen.has(e.id)),
    newIds:changes.filter(c=>c.action==='新增').map(c=>c.id),changes})),{flag:'wx'});
}
const report={versions,changes,errors,notes,images,backup};
if(args.includes('--json'))console.log(JSON.stringify(report,null,2));
else{
 console.table(Object.entries(versions).map(([game,{additions,...fields}])=>({game,...fields,count:additions.length})));
 if(backup)console.log('更新前备份',backup);
 console.log('候选变化',changes.length,'异常',errors.length,'待核查',notes.length);
 console.log(errors.slice(0,10));if(changes.length)console.table(changes);
 if(images)console.table(Object.fromEntries(Object.entries(images).map(([k,v])=>[k,v.length])));
}
if(errors.length)process.exitCode=1;
