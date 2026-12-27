// 针对固定发行提交的机制适配。保留上游源码原文，重建时应用并核对锚点。
export function patchEngineSource(filename,raw){
  const file=filename.replaceAll('\\','/');
  function replaceOnce(text,from,to){
    if(text.split(from).length!==2)throw Error('上游修复锚点变化：'+filename);
    return text.replace(from,()=>to);
  }
  // https://github.com/frzyc/genshin-optimizer/pull/3384
  if(file.endsWith('/libs/gi/solver/src/GOSolver/GOSolver.ts')){
    let text=raw.replaceAll('\r\n','\n');
    text=replaceOnce(text,
      `        oldThreshold =
          this.buildValues[topN - 1].val ?? Number.NEGATIVE_INFINITY

      this.buildValues.filter(({ w }) => w !== worker)
      this.buildValues.push(
        ...r.buildValues.map((val) => ({ w: worker!, val }))
      )`,
      `        oldThreshold =
          this.buildValues[topN - 1].val ?? Number.NEGATIVE_INFINITY

      this.buildValues = this.buildValues.filter(({ w }) => w !== worker)
      this.buildValues.push(
        ...r.buildValues.map((val) => ({ w: worker!, val }))
      )`);
    return text;
  }
  // https://github.com/frzyc/genshin-optimizer/pull/3387
  if(file.endsWith('/libs/gi/sheets/src/Characters/Anastasya/index.tsx')){
    let text=raw.replaceAll('\r\n','\n');
    text=replaceOnce(text,
      `)
const sealedSelf_eleMas = unequal(target.charKey, key, sealedSelf_eleMas_disp)

// Honor, the other members are Sealed: Anastasya gets all their Accolades
const otherAccolades = sum(partySize, -1)
const sealedTeam = accoladeBonuses(otherAccolades, (node) =>
  honorOnly(equal(condSealedTeam, 'on', node))
)
const sealedTeam_critDMG_ = sealedTeam.critDMG_
const sealedTeam_atk_ = sealedTeam.cryo_atk_

// C6 Honor: the extra Doom attack counts every member's Accolades, which
// Anastasya already holds if the other members are Sealed
const c6Doom = accoladeBonuses(otherAccolades, (node) =>
  unequal(condSealedTeam, 'on', node)
)
const c6DoomAccolades: Data = {
  premod: { critDMG_: c6Doom.critDMG_, atk_: c6Doom.cryo_atk_ },
}

// Ascension 4 passive: Stellar Swirl base reaction multiplier for the party`,
      `)
const sealedSelf_eleMas = unequal(target.charKey, key, sealedSelf_eleMas_disp)

// Under Honor, each shared Accolade keeps its original holder's C1 bonus.
// Anastasya's own Cryo Accolade is already applied by the team buff.
function teammateAccolades(guard: (node: NumNode) => NumNode) {
  const bonus = accoladeBonuses(one, guard)
  return {
    critDMG_: prod(sum(partySize, -1), bonus.critDMG_),
    atk_: prod(sum(tally.cryo, -1), bonus.cryo_atk_),
    eleMas: prod(sum(partySize, prod(-1, tally.cryo)), bonus.eleMas),
  }
}
const sealedTeam = teammateAccolades((node) =>
  honorOnly(equal(condSealedTeam, 'on', node))
)

// C6 Honor: the extra Doom attack counts every member's Accolades, which
// Anastasya already holds if the other members are Sealed
const c6DoomAccolades: Data = {
  premod: teammateAccolades((node) => unequal(condSealedTeam, 'on', node)),
}

// Ascension 4 passive: Stellar Swirl base reaction multiplier for the party`);
    text=replaceOnce(text,
      `    premod: {
      burstBoost: burstC3,
      skillBoost: skillC5,
      critDMG_: sealedTeam_critDMG_,
      atk_: sealedTeam_atk_,
      ...c6Honor_stellar_specialDmg_obj,
    },
    teamBuff: {`,
      `    premod: {
      burstBoost: burstC3,
      skillBoost: skillC5,
      ...sealedTeam,
      ...c6Honor_stellar_specialDmg_obj,
    },
    teamBuff: {`);
    text=replaceOnce(text,
      `        on: {
          fields: [
            {
              node: sealedTeam_critDMG_,
            },
            {
              node: sealedTeam_atk_,
            },
          ],
        },`,
      `        on: {
          fields: [
            {
              node: sealedTeam.critDMG_,
            },
            {
              node: sealedTeam.atk_,
            },
            {
              node: sealedTeam.eleMas,
            },
          ],
        },`);
    return text;
  }
  // 只标注最终输出类型，不改变公式；元素标记也用于护盾和增益，不能据此猜伤害。
  if(file.endsWith('/Characters/dataUtil.tsx')||file.endsWith('/gi/wr/src/reaction/special.ts')){
    let text=raw;
    const constructors=file.endsWith('/Characters/dataUtil.tsx')
      ?[['customDmgNode','damage'],['customHealNode','heal'],['customShieldNode','shield']]
      :[['specialReactionDmgNode','damage']];
    for(const [name,kind]of constructors){
      const anchor=`export function ${name}(`;
      if(text.split(anchor).length!==2)throw Error(`GO 输出类型标注锚点已变化：${name}`);
      text=text.replace(anchor,`function wiki_${name}(`);
      text+=`\nexport function ${name}(...args: Parameters<typeof wiki_${name}>) {\n  return infoMut(wiki_${name}(...args), {wikiResultType: '${kind}'} as any)\n}\n`;
    }
    return text;
  }
  if(file.endsWith('/gi/wr/src/optimization.ts')){
    const anchor='  // res copied from the code above';
    if(raw.split(anchor).length!==2)throw Error('GO 求解器解释执行适配锚点已变化');
    // 保留固定版本的公式和剪枝；将 Function 编译替换成一次预编译的指令表，兼容 Wiki CSP。
    return raw.replace(anchor,()=>`  const instructions: any[] = [], indices = new Map<any, number>();
  forEachNodes(formulas, () => {}, (node) => {
    indices.set(node, instructions.length);
    instructions.push({op: node.operation, value: node.value, key: node.operation === 'read' ? binding(node) : '', args: node.operands.map(n => indices.get(n)!)});
  });
  const output = formulas.map(n => indices.get(n)!);
  return (build: any) => {
    const values: number[] = [];
    for (const n of instructions) {
      if(n.op === 'const') values.push(n.value);
      else if(n.op === 'read') values.push((initial[n.key] ?? 0) + build.reduce((s: number, b: any) => s + (b.values[n.key] ?? 0), 0));
      else values.push(allOperations[n.op](n.args.map((i: number) => values[i])));
    }
    return output.map(i => values[i]);
  };
  // res copied from the code above`);
  }
  if(!/\/Characters\/(?:Vesna|Vodyanitsa)\/index\.tsx$/.test(file))return null;
  let text=raw.replaceAll('\r\n','\n');
  const replace=(from,to)=>{
    if(text.split(from).length!==2)throw Error(`GO 机制适配锚点已变化：${filename}`);
    text=text.replace(from,to);
  };
  if(file.endsWith('/Characters/Vesna/index.tsx')){
    // 二命强化依赖已解锁的一破天赋。
    replace(
      "equal(condA1Stacks, dm.passive1.maxStacks.toFixed(), dm.constellation2.atk_)",
      "greaterEq(input.asc, 1, equal(condA1Stacks, dm.passive1.maxStacks.toFixed(), dm.constellation2.atk_))"
    );
  }else{
    // 有流荡风旋时，领唱/重唱改为增益星扩散，不能同时增益普通水冰伤害。
    replace(
      "const [condA4LeadVocalPath, condA4LeadVocal] = cond(key, 'a4LeadVocal')",
      `const [condA4VortexPath, condA4Vortex] = cond(key, 'a4Vortex')
const [condA4LeadVocalPath, condA4LeadVocal] = cond(key, 'a4LeadVocal')`
    );
    for(const ele of ['hydro','cryo'])replace(
      `${ele}_dmgInc: sum(a4LeadVocal_${ele}_dmgInc, a4Chorus_${ele}_dmgInc),`,
      `${ele}_dmgInc: equal(condA4Vortex, undefined, sum(a4LeadVocal_${ele}_dmgInc, a4Chorus_${ele}_dmgInc)),`
    );
    replace(
      `stellarswirl_dmgInc: sum(\n        a4LeadVocal_stellarswirl_dmgInc,\n        a4Chorus_stellarswirl_dmgInc\n      ),`,
      `stellarswirl_dmgInc: equal(condA4Vortex, 'on', sum(a4LeadVocal_stellarswirl_dmgInc, a4Chorus_stellarswirl_dmgInc)),`
    );
    replace(
      "passive2: ct.talentTem('passive2', [",
      `passive2: ct.talentTem('passive2', [
    ct.condTem('passive2', {
      path: condA4VortexPath, value: condA4Vortex,
      name: ct.ch('a4VortexCond'), teamBuff: true,
      states: { on: { fields: [] } },
    }),`
    );
  }
  return text;
}
