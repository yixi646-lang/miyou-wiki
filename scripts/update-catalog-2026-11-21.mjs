import assert from 'node:assert/strict';
import {existsSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {gzipSync, gunzipSync} from 'node:zlib';
import {openLibrary} from '../lib/database.mjs';

const read = path => JSON.parse(readFileSync(path, 'utf8'));
const write = (path, data) => {
  const next = path + '.next';
  writeFileSync(next, JSON.stringify(data, null, 2) + '\n');
  renameSync(next, path);
};
const fetchedAt = new Date().toISOString();
const genshinSource = {name: '原神官网 · 7.2版本活动祈愿公告第二期', url: 'https://genshin.hoyoverse.com/zh-tw/news/detail/167370'};
const zenlessSource = {name: '绝区零官网 · 3.3版本限时频段（下期）', url: 'https://zzz.mihoyo.com/news/167288'};
const shopSource = {name: '星穹铁道官方 · 4.7版本商店上新', url: 'https://news.yksbyzc.com/bhxqtd/zixun/m/1016587.html'};
const zenlessFullSource = {name: '绝区零官方 · 3.3版本限时频段（下期）完整公告', url: 'https://a.4399.cn/gl/54593358_235905.html'};
const genshinTimes = ['2026-11-24 18:00:00', '2026-12-15 14:59:00'];
const zenlessTimes = ['2026-11-11 12:00:00', '2026-12-01 14:59:00'];
const zenlessCatalogPath = 'data/catalog/zenless.json';
const starrailCatalogPath = 'data/catalog/starrail.json';
const archivePath = 'data/versions/genshin.json';
const sourcePath = 'data/sources/banner-updates-2026-11-21.json.gz';
const batchPath = 'data/catalog/banner-updates-2026-11-21.json';
const lookupOnly = process.argv.includes('--dry-run');
const library = openLibrary(process.env.WIKI_CATALOG_UPDATE_DB ?? 'data/library/wiki.sqlite');

function addSource(entry, source) {
  entry.sources ??= [];
  if (!entry.sources.some(previous => previous.url === source.url)) entry.sources.push(source);
}

try {
  const rows = library.all();
  const byName = new Map(rows.map(entry => [[entry.game, entry.category, entry.name].join('/'), entry]));
  function group(game, category, rarity, names, {role = 'up', key, label} = {}) {
    const items = names.map(name => {
      const entry = byName.get([game, category, name].join('/'));
      assert(entry, `未找到 ${game}/${category}/${name}`);
      assert.equal(entry.rarity, rarity, name);
      return {id: entry.id, name: entry.name, rarity, category};
    });
    const kind = category === 'characters' ? 'character' : 'weapon';
    return {name: label ?? rarity + (category === 'characters' ? ' 星 角色' : ' 星 武器'),
      sourceKey: key ?? `${kind}_${rarity}${role === 'up' ? '_F' : ''}`, role, items};
  }
  const groupGI = (category, stars, names, options) => group('genshin', category, stars, names, options);
  const banners = [];
  function addBanner({game, sourceId, title, spotlight, type, sourceType, groups, mode = 'event', note}) {
    const genshin = game === 'genshin';
    const [start, end] = genshin ? genshinTimes : zenlessTimes;
    const source = genshin ? genshinSource : zenlessSource;
    banners.push({
      id: `${game}-banners-${sourceId}`, sourceId, game, category: 'banners',
      name: spotlight ? `${title} · ${spotlight}` : title, aliases: [], rarity: null, type,
      releaseVersion: genshin ? '7.2' : '3.3', releaseDate: start.slice(0, 10), fetchedAt, origin: 'snapshot',
      sources: [{...source, note: '已核对的名单与时段见 ' + sourcePath}, ...(genshin ? [] : [zenlessFullSource])],
      details: {title, facts: {卡池类型: type}},
      banner: {mode, sourceType, start, end, timeZone: genshin ? '国服 UTC+8' : '服务器时间',
        timePrecision: 'minute', groups, note,
        schedule: {key: 'lower', label: '下半', basis: '官方第二期公告所列时段。', derived: false}}
    });
  }
  const lowerFourStars = groupGI('characters', 4, ['叶洛亚', '爱诺', '凝光']);
  for (const [suffix, title, name] of [['1', '华黍由仪', '兹白'], ['2', '呀吼吼博物志', '莉奈娅']]) {
    addBanner({game: 'genshin', sourceId: 'official-167370-' + suffix, title, spotlight: name,
      type: '角色活动祈愿', sourceType: 'Character Event', groups: [groupGI('characters', 5, [name]), lowerFourStars]});
  }
  addBanner({game: 'genshin', sourceId: 'official-167370-3', title: '神铸赋形', spotlight: '朏魄含光 / 霜结的誓金枝',
    type: '武器活动祈愿', sourceType: 'Weapon Event', groups: [
      groupGI('weapons', 5, ['朏魄含光', '霜结的誓金枝']),
      groupGI('weapons', 4, ['便携动力锯', '测距规', '祭礼剑', '西风长枪', '昭心'])
    ]});
  addBanner({game: 'genshin', sourceId: 'official-167370-4', title: '炎天铸名', spotlight: '纳塔集录',
    type: '集录祈愿', sourceType: 'Chronicled', mode: 'selection',
    note: '可定轨一名五星角色或一件五星武器；集录祈愿与溯光祈愿共享保底。',
    groups: [
      groupGI('characters', 5, ['瓦雷莎', '恰斯卡', '希诺宁', '玛拉妮', '基尼奇'], {role: 'selectable'}),
      groupGI('characters', 4, ['伊法', '伊安珊', '欧洛伦', '卡齐娜'], {role: 'pool'}),
      groupGI('weapons', 5, ['溢彩心念', '星鹫赤羽', '岩峰巡歌', '冲浪时光', '山王长牙'], {role: 'selectable'}),
      groupGI('weapons', 4, ['缀花之翎', '乘浪的回旋', '镇山之钉', '硕果钩', '弥坚骨', '弓藏', '祭礼弓', '绝弦', '西风猎弓', '昭心', '祭礼残章', '流浪乐章', '西风秘典', '西风长枪', '匣里灭辰', '雨裁', '祭礼大剑', '钟剑', '西风大剑', '匣里龙吟', '祭礼剑', '笛剑', '西风剑'], {role: 'pool'})
    ]});
  const frequencies = [
    ['答案在风中', '赛维里安', 'characters'],
    ['禁罪囚笼', '禁罪囚笼', 'weapons'],
    ['天才不等式', '诺姆', 'characters'],
    ['首席跟班', '首席跟班', 'weapons']
  ];
  for (const [i, [title, name, category]] of frequencies.entries()) {
    const isAgent = category === 'characters';
    addBanner({game: 'zenless', sourceId: 'official-167288-' + (i + 1), title, spotlight: name,
      type: isAgent ? '独家频道' : '音擎频道', sourceType: isAgent ? 'Exclusive Channel' : 'W-Engine Channel',
      groups: [group('zenless', category, 5, [name], {key: isAgent ? 'agent_S_F' : 'w-engine_S_F', label: isAgent ? 'S 级 代理人' : 'S 级 音擎'})],
      note: 'A级概率提升信号可自选2项。公告未列默认A级名单。'});
  }
  const dates = new Map([
    ['zenless-characters-1631', '答案在风中'],
    ['zenless-weapons-14163', '禁罪囚笼']
  ]);
  const shop = new Map([
    ['starrail-characters-1218', '聚灵铸星商店 · 使用旅伴金灵兑换（4.7版本起）'],
    ['starrail-weapons-23029', '聚灵铸星商店 · 使用光锥碎忆兑换（4.7版本起）']
  ]);
  const mediaPath = 'data/sources/catalog-media-2026-11-21.json';
  const media = read(mediaPath);
  const avatars = new Map(media.records.map(({id, avatar}) => [id, avatar]));
  const eidolons = media.eidolons ?? {};
  const allChangedIds = new Set([...dates.keys(), ...shop.keys(), ...avatars.keys(), ...Object.keys(eidolons)]);
  function patch(entry) {
    const result = structuredClone(entry);
    const {id} = result;
    if (dates.has(id)) {
      const date = zenlessTimes[0].slice(0, 10);
      assert(!result.releaseDate || result.releaseDate === date, id + ' 日期冲突');
      result.releaseDate = date;
      result.releaseDateBasis = '官方3.3版本下期调频公告，「' + dates.get(id) + '」于2026-11-11 12:00（服务器时间）首次开启。';
      addSource(result, zenlessSource);
    }
    if (shop.has(id)) {
      const text = shop.get(id);
      result.details.acquisition ??= [];
      if (!result.details.acquisition.includes(text)) result.details.acquisition.push(text);
      addSource(result, shopSource);
    }
    if (avatars.has(id)) {
      const {image, sourceName, url, sourceUrl} = avatars.get(id);
      assert(existsSync('.' + image), image);
      result.image = image;
      result.imageRemote = url;
      addSource(result, {name: sourceName, url: sourceUrl, note: '原生方形透明头像'});
    }
    if (eidolons[id]) {
      const {image, source, width, height} = eidolons[id];
      assert(existsSync('.' + image), image);
      const upgrade = result.details.upgrades.find(item => item.type === '奇缘星魂');
      assert(upgrade, id + ' 缺奇缘星魂');
      upgrade.artwork = {image, width, height, source};
      addSource(result, source);
    }
    return result;
  }
  const archive = read(archivePath);
  const version = archive.versions.find(entry => entry.version === '7.2');
  assert(version);
  version.gaps = version.gaps.filter(gap => !gap.includes('下半已公布兹白'));
  if (!version.sourceRefs.some(source => source.url === genshinSource.url)) {
    version.sourceRefs.push({...genshinSource, kind: 'official', language: 'zh-tw', snapshot: sourcePath});
  }
  const originals = rows.filter(row => allChangedIds.has(row.id));
  assert.equal(originals.length, allChangedIds.size);
  const additions = banners.filter(entry => !library.get(entry.id));
  const changes = originals.map(patch).filter((entry, index) => JSON.stringify(entry) !== JSON.stringify(originals[index]));
  if (!lookupOnly) {
    const favorites = library.favorites();
    const backup = 'data/backups/wiki-before-catalog-2026-11-21.json.gz';
    const previous = existsSync(backup)
      ? JSON.parse(gunzipSync(readFileSync(backup)))
      : {entries: [], newIds: additions.map(entry => entry.id)};
    const unrecorded = originals.filter(entry => !previous.entries.some(saved => saved.id === entry.id));
    if (unrecorded.length) {
      const backupNext = backup + '.next';
      writeFileSync(backupNext, gzipSync(JSON.stringify({...previous, entries: [...previous.entries, ...unrecorded]})), {flag: 'wx'});
      renameSync(backupNext, backup);
    }
    if (!existsSync(sourcePath)) {
      const zenlessRules = {customFourStarSignals: 2, customStandardFiveStarSignals: 6};
      writeFileSync(sourcePath, gzipSync(JSON.stringify({
        fetchedAt, sources: [genshinSource, zenlessSource, zenlessFullSource, shopSource], zenlessRules,
        banners: banners.map(({id, details, banner}) => ({id, title: details.title, ...banner})),
        dates: Object.fromEntries(dates), shop: Object.fromEntries(shop)
      })), {flag: 'wx'});
    }
    library.db.exec('BEGIN IMMEDIATE');
    try {
      for (const entry of additions) library.create(entry);
      for (const entry of changes) library.update(entry.id, entry, entry.revision);
      assert.deepEqual(library.favorites(), favorites);
      library.db.exec('COMMIT');
    } catch (error) {
      library.db.exec('ROLLBACK');
      throw error;
    }
    for (const path of [zenlessCatalogPath, starrailCatalogPath]) {
      const catalog = read(path);
      const set = new Set(catalog.entries.map(entry => entry.id));
      const before = JSON.stringify(catalog.entries);
      catalog.entries = catalog.entries.map(entry => allChangedIds.has(entry.id) ? patch(entry) : entry);
      for (const entry of changes) {
        if (path === starrailCatalogPath && entry.game === 'starrail' && !set.has(entry.id)) throw Error(entry.id + ' 缺初始目录条目');
      }
      if (JSON.stringify(catalog.entries) !== before) write(path, catalog);
    }
    if (!existsSync(batchPath)) write(batchPath, {fetchedAt, sourceSnapshot: sourcePath, entries: banners});
    if (JSON.stringify(archive) !== JSON.stringify(read(archivePath))) {
      archive.updatedAt = fetchedAt;
      write(archivePath, archive);
    }
  }
  console.log(JSON.stringify({added: additions.map(entry => entry.id), updated: changes.map(entry => entry.id), dryRun: lookupOnly}, null, 2));
} finally {
  library.close();
}
