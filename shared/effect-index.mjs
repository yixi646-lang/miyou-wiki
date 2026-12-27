// 只在同一分句中匹配属性与动作，展示出处供核对。条件与实际收益分开。
const positive = stat => new RegExp('(?:'+stat+')(?:属性|数值|加成|额外|将|进一步|会|都|得到|获得|百分比|效果|的)*(?:增加|提高|提升|上升)|(?:增加|提高|提升|获得|额外提供)[0-9.％%点层的额外]*(?:'+stat+')|(?<![%％])(?:'+stat+')\\+');
const rules = {
  '减抗': /(?:元素|物理|全属性|属性|伤害|异常|冰|风|火|雷|虚数|量子|电|以太)?抗性(?:额外|分别|将|会|进一步)*(?:降低|下降|减少)|(?:降低|减少|削减)[^，。；]{0,16}抗性/,
  '抗性穿透': /抗性穿透(?:提高|提升|增加|\+)|(?:获得|提高|提升)[^，。；]{0,16}抗性穿透|无视[^，。；]{0,16}抗性/,
  '减防': /防御力?(?:额外|将|会|进一步)*(?:降低|下降|减少)|(?:降低|减少|削减)[^，。；]{0,14}防御力/,
  '无视防御': /(?:无视|忽略)[^，。；]{0,22}防御/,
  '增伤': /(?:造成的?[^，。；]{0,16}伤害|(?<!受到的|承受的)(?:的|元素|物理|属性|攻击|技能)伤害|伤害加成|伤害增幅)(?:额外|将|会|进一步|分别|均)*(?:提升|增加|提高|\+)|(?:获得|提升|提高)[^，。；]{0,14}伤害加成/,
  '易伤': /(?:受到|承受)的?[^，。；]{0,16}伤害(?:额外|将|会)*(?:提高|提升|增加)|陷入[^，。；]{0,8}易伤/,
  '攻击力': positive('攻击力'),
  '暴击率': positive('暴击率|暴击几率'),
  '暴击伤害': positive('暴击伤害|暴伤'),
  '元素精通': positive('元素精通'),
  '击破特攻': positive('击破特攻'),
  '异常精通': positive('异常精通|异常掌控'),
  '速度': positive('速度|攻击速度|移动速度'),
  '能量回复': /(?:恢复|回复|回退|返还|获得)[^，。；]{0,13}(?:元素)?能量|能量(?:恢复|回复)效率(?:提高|提升)/,
  '治疗': /(?:恢复|回复|回復)[^，。；]{0,22}生命值?(?!上限)|(?:进行|提供|产生|持续|受到一次)治疗|治疗量[:：]/,
  '护盾': /(?:生成|获得|提供|形成|施加|赋予|制造|展开|产生)[^，。；]{0,18}护盾(?!强效|加成|保护下|庇护下|持续时间|吸收量|效果提升|存在期间|状态下)|护盾(?:吸收量|值)[:：]/,
  '协同攻击': /(?:发动|进行|触发|发起|施放|执行)[^，。；]{0,12}(?:协同攻击|协同打击)/,
  '追加攻击': /(?:发动|进行|触发|发起|施放|执行)[^，。；]{0,12}(?:追加攻击|追击)/,
  '星烁强化': /星(?:烁|超导|扩散)[^，。；]{0,16}(?:提高|提升|增加)|(?:提高|提升)[^，。；]{0,18}星(?:烁|超导|扩散)/,
};
export const effectNames = Object.keys(rules);
const clean = value => String(value??'').replace(/<[^>]*>|\*{2}|\{LAYOUT[^}]+\}/g,'').trim();
export function matchEffects(text) {
  const hits = new Map();
  for (const sentence of text.split(/[。\n；]/)) {
    for(const part of sentence.split(/[，,]/)){
      if(/(?:后|时|期间|前提下|之后|状态下)$/.test(part.trim()))continue;
      for(const name of effectNames){
        if(name==='护盾'&&/(?:处于|受到|拥有|存在|持有).{0,12}护盾.{0,8}(?:下|时|期间|保护)/.test(part))continue;
        if(name==='增伤'&&/(?:受到|承受)的?.{0,15}伤害/.test(part))continue;
        if(!hits.has(name)&&rules[name].test(part))hits.set(name,sentence.trim());
      }
    }
  }
  return Object.fromEntries(hits);
}
export function buildEffects(entries){
 const rows=[];
 for(const entry of entries){
  if(!['characters','weapons','sets'].includes(entry.category))continue;
  function collect(details,element=''){
   for(const key of ['skills','upgrades','effects']){
    for(const [i,item] of (details?.[key]??[]).entries()){
      if(entry.category==='weapons'&&i&&item.rank&&item.name===details[key][0].name)continue;
      const level=item.levels?.[0], specs=(level?.specs??[]).map(s=>clean(s.name)+'：'+clean(s.value));
      const description=clean(level?.description||item.description);
      const hits=matchEffects(description);
      for(const spec of specs){
        for(const tag of Object.keys(matchEffects(spec.split('：')[0]+'：'))) hits[tag]??=spec;
      }
      for(const spec of specs){
        const [key]=spec.split('：');
        for(const name of ['攻击力','暴击率','暴击伤害','元素精通','击破特攻','速度']){
          if(key.includes(name)&&/(加成|提高|提升|增加)/.test(key)&&!key.includes('伤害加成')&&!hits[name])hits[name]=spec;
        }
      }
      if(!description&&!specs.length)continue;
      const params=new URLSearchParams({game:entry.game,entry:entry.id});
      if(element)params.set('element',element);
      if(item.rank)params.set('effectRank',item.rank);
      const anchor=key==='effects'?'effects':'entry-'+key+'-'+i;
      const type=item.type||(key==='upgrades'?({genshin:'命之座',starrail:'星魂',zenless:'影画'})[entry.game]+' '+(i+1):'');
      const label=[type,item.rank?({genshin:'精炼 ',starrail:'叠影 ',zenless:'星级 '})[entry.game]+item.rank:level?.level?'Lv.'+level.level:''].filter(Boolean).join(' · ');
      rows.push({id:entry.id,source:key==='effects'?entry.category:key,element:element||entry.element||'',name:clean(item.name),label,hits,description,specs,href:'/?'+params+'#'+anchor});
    }
   }
  }
  collect(entry.details);
  for(const [element,variant] of Object.entries(entry.details?.traveler?.elements??{}))collect(variant,element);
 }
 return rows;
}

// 只读取命中效果的分句。无法分辨受益方、换算比例或叠层上限时保留原文。
const effectStat={
 '暴击率':'暴击率|暴击几率','暴击伤害':'暴击伤害|暴伤','攻击力':'攻击力','元素精通':'元素精通',
 '异常精通':'异常精通','击破特攻':'击破特攻','速度':'速度','减防':'防御力','减抗':'(?:元素|全属性|物理|冰|火|雷|风|量子|虚数)?抗性',
 '易伤':'受到的伤害','增伤':'造成的伤害|伤害加成','抗性穿透':'抗性穿透','能量回复':'能量恢复效率|元素充能效率'
};
function effectFacts(row,tag,owner=''){
 const sentence=row.hits[tag]||'';
 const parts=sentence.split(/[，,]/);
 const relevant=parts.filter(p=>rules[tag]?.test(p));
 const part=relevant[0]||sentence;
 const targets=[];
 if(/敌方|敌人|怪物|攻击目标|命中的目标/.test(part)&&['减抗','减防','易伤'].includes(tag))targets.push('敌方减益');
 else if(/我方全体|全体我方|队伍中所有|全队|所有队友|全体队友|全队角色|队伍中附近的所有|队伍内所有|全体角色/.test(part))targets.push('全队增益');
 else if(/我方单体|指定我方|我方指定单体|单个队友|一名队友|一名我方|指定的我方|我方目标单体/.test(part))targets.push('单体队友');
 else if(/自身|自己|装备者|佩戴者|携带者/.test(part)||owner&&part.startsWith(owner+'的'))targets.push('自身增益');
 const modes=[];
 if(row.source==='upgrades')modes.push('解锁效果');
 if(/(?:时|后|期间|状态下|触发|持续|每当|每次|若|当|如果|叠加|施放|释放|发动|入场|回合开始|命中|拥有|处于)/.test(sentence))modes.push('条件触发');
 else if(/常驻|永久|始终/.test(sentence)||(['weapons','sets'].includes(row.source)&&row.description.startsWith(sentence)&&!/[，,：:]/.test(sentence)&&/(?:提高|提升|增加|\+)\s*\d+(?:\.\d+)?[%％点]?$/.test(sentence)))modes.push('常驻');
 let amount=null;
 const stat=effectStat[tag];
 if(stat&&relevant.length===1&&!/每层|至多|最多|上限|基于|相当于|等同于|按照|转化|额外提高至|提升至|叠加|分别|每有|每满|每拥有|每获得|每达到/.test(sentence)&&!/[~～/]|[0-9][%％]?\s*[-至]/.test(part)){
  const op=['减抗','减防'].includes(tag)?'降低|减少|下降':'提升|提高|增加|上升|\\+';
  const hit=part.match(new RegExp('(?:'+stat+')\\s*(?:'+op+')\\s*(\\d+(?:\\.\\d+)?)\\s*([%％点])'));
  if(hit&&!/攻击力|防御力|生命值|的|倍/.test(part.slice(hit.index+hit[0].length).trim().slice(0,4))&&!/攻击速度|移动速度/.test(part)){
   amount={value:Number(hit[1]),unit:hit[2]==='点'?'点':'%'};
  }
 }
 return {targets:targets.length?targets:['对象未明'],modes:modes.length?modes:['条件未明'],amount};
}
export {effectFacts};
