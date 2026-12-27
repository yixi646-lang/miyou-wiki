import {isLocalImage} from '/shared/asset-image.mjs';

export function artworkFigure(entry,escape,variants=[]){
 const image=entry.details?.artwork?.image;
 if(entry.category!=='characters'||!isLocalImage(image))return '';
 const lindverne=variants.find(choice=>choice.key==='lindverne');
 const dracaene=variants.find(choice=>choice.key==='dracaene');
 if(isLocalImage(lindverne?.image)&&isLocalImage(dracaene?.image)){
  const figures=[lindverne,{image,label:'艾尔妲·挽昼'},dracaene].map(choice=>
   `<figure><img src="${escape(choice.image)}" alt="${escape(choice.label)}" loading="lazy" decoding="async"><figcaption>${escape(choice.label.split('·')[0])}</figcaption></figure>`
  );
  return `<div class="character-artwork character-artwork-trio" role="group" aria-label="挽昼常服立绘">${figures.join('')}</div>`;
 }
 return `<figure class="character-artwork"><img src="${escape(image)}" alt="${escape(entry.name)}完整立绘" loading="lazy" decoding="async"></figure>`;
}

const partTypes={HEAD:'头部',HAND:'手部',BODY:'躯干',FOOT:'脚部',NECK:'位面球',OBJECT:'连结绳'};
export function setPartsHTML(parts,escape){
 return `<div class="set-part-grid">${parts.map(part=>`<figure class="set-part-card">${isLocalImage(part.image)?`<img src="${escape(part.image)}" alt="${escape(part.name)}" loading="lazy" decoding="async">`:''}<figcaption><strong>${escape(part.name)}</strong>${part.type?`<span>${escape(partTypes[part.type]??part.type)}</span>`:''}</figcaption></figure>`).join('')}</div>`;
}

export const homeCovers={
  genshin:{file:'cover-7.3-hd.png',alt:'原神 7.3 版本宣传图'},
  starrail:{file:'cover-4.7-hd.png',alt:'星穹铁道 4.7 版本宣传图'},
  zenless:{file:'cover-3.4-hd.png',alt:'绝区零 3.4 版本宣传图'}
 };
export function gameMediaHTML(game){
 const cover=homeCovers[game];
 return `<div class="game-card-media"><img class="game-card-cover" src="/assets/${game}/branding/${cover.file}" alt="${cover.alt}" decoding="async"></div>`;
}
export const gameLogoHTML=game=>`<img class="game-card-logo" src="/assets/${game}/branding/logo.webp" alt="" decoding="async">`;
