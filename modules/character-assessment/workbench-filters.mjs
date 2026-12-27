import { equipmentLocation } from "./core/model.mjs";
import { filterArtifacts, matchesEquipment, sortWeapons } from "./core/inventory.mjs";
import { originMatches } from "./core/managed-inventory.mjs";
export function weaponMatches(key, m, source, filters) {
  const terms = (filters.search ?? "")
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean),
    text = [m.name, key, ...(Array.isArray(m.aliases) ? m.aliases : [])]
      .join(" ")
      .toLowerCase();
  return (
    (!filters.type || m.weaponType === filters.type) &&
    (!filters.rarity || m.rarity === Number(filters.rarity)) &&
    (!filters.stat || (source?.subStat?.type ?? "none") === filters.stat) &&
    terms.every((t) => text.includes(t))
  );
}
export function filterWeaponChoices(catalog, data, filters) {
  return Object.entries(catalog.weapons)
    .filter(
      ([key, m]) =>
        m.wikiId &&
        data.weapon.data[key] &&
        weaponMatches(key, m, data.weapon.data[key], filters),
    )
    .sort(
      (a, b) =>
        b[1].rarity - a[1].rarity ||
        a[1].name.localeCompare(b[1].name, "zh-CN"),
    );
}

export function filterTeamEquipment(
  good,
  member,
  kind,
  slot,
  catalog,
  data,
  filters,
  weights = {},
) {
  const location = equipmentLocation(member);
  if (kind === "artifacts")
    return filterArtifacts(
      good.artifacts,
      catalog,
      data,
      { ...filters, slot },
      weights,
      location,
    ).filter(({ a }) => originMatches(a, filters.origin));
  const items = good.weapons
    .map((item, i) => ({ item, i }))
    .filter(
      ({ item }) =>
        originMatches(item, filters.origin) &&
        weaponMatches(
          item.key,
          catalog.weapons[item.key] ?? { name: item.key },
          data.weapon.data[item.key],
          { ...filters, type: catalog.characters[member]?.weaponType },
        ) &&
        matchesEquipment(item, filters.status, filters.lock, location) &&
        (!filters.minLevel || item.level >= Number(filters.minLevel)) &&
        (!filters.maxLevel || item.level <= Number(filters.maxLevel)) &&
        (!filters.refinement || item.refinement >= Number(filters.refinement)),
    );
  return sortWeapons(items, catalog, data, filters.sort).map(({ item, i }) => ({
    a: item,
    i,
  }));
}

