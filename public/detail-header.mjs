export function detailHeader(entry, entries, artwork, {
  escape, categoryLabel, rarityLabel, rarityClass, tile, entryImage, elementBadge
}) {
    const isCharacter = entry.category === 'characters', isBanner = !!entry.banner;
    const details = entry.details ?? {};
    const attributes = [...new Set([entry.type,entry.region,details.facts?.所属,entry.kind].filter(Boolean))]
      .map(value => `<span>${escape(value)}</span>`).join('');
    const weapons = isCharacter ? entries.filter(w => w.game === entry.game && w.category === 'weapons' && w.signatureIds?.includes(entry.id)) : [];
    const signature = weapons.length ? `<div class="linked-weapons"><b>${({genshin:'专武',starrail:'专属光锥',zenless:'专属音擎'})[entry.game]}</b>${weapons.map(w => `<a href="/?game=${entry.game}&entry=${encodeURIComponent(w.id)}">${w.image ? `<img alt="" src="${escape(w.image)}">` : ''}${escape(w.name)}</a>`).join('')}</div>` : '';
    const visual = isBanner ? "" : `<div class="detail-visual ${rarityClass(entry)}" style="${tile(entry.game)}">${entryImage(entry, true)}</div>`;
    const rarityTag = isCharacter ? "" : `<span>${escape(rarityLabel(entry))}</span>`;
    const title = `<div class="article-title"><h1>${escape(entry.name)}</h1>${details.title ? `<div class="detail-subtitle">${escape(details.title)}</div>` : ""}${isBanner ? "" : `<div class="meta">${isCharacter ? "" : `<span>${escape(categoryLabel(entry.game, entry.category))}</span>`}${rarityTag}${entry.element ? `<span class="element-meta">${elementBadge(entry)}${escape(entry.element)}</span>` : ""}${isCharacter ? attributes : ""}</div>`}</div>`;
    const hasRelease = entry.category !== "materials" || entry.releaseVersion || entry.releaseDate;
    const release = hasRelease
      ? `<div class="release-strip">
          ${entry.category !== "materials" || entry.releaseVersion ? `<span><b>实装版本</b> ${escape(entry.releaseVersion ?? "待确认")}</span>` : ""}
          ${entry.category !== "materials" || entry.releaseDate ? `<span${entry.releaseDateBasis ? ` title="${escape(entry.releaseDateBasis)}"` : ""}><b>实装日期</b> ${escape(entry.releaseDate ?? "待确认")}</span>` : ""}
        </div>`
      : "";

    const intro = details.summary ? `<p class="detail-summary">${escape(details.summary)}</p>` : "";
    const header = isCharacter
      ? `<div class="article-intro"><div class="article-identity">${visual}${title}</div>${release}${signature}${intro}</div>${artwork}`
      : visual + title;
    return {header,release,intro};
}
