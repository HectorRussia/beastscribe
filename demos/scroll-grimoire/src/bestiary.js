import { creatures } from './creatures.js';
const number = (i) => String(i).padStart(2, '0');
const roman = (value) => { let result = ''; for (const [n, glyph] of [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]) while (value >= n) { result += glyph; value -= n; } return result; };
export function renderBestiary() {
  const count = creatures.length, total = count + 2, added = creatures.filter(c => c.isNew).length;
  // Preserve the reading distance and add room for the final closing gesture.
  document.documentElement.style.setProperty('--book-hero-height', `${100 + (320 + Math.max(0, count - 6) * 50) / 0.82}svh`);
  document.documentElement.style.setProperty('--book-hero-mobile-height', `${100 + (260 + Math.max(0, count - 6) * 40) / 0.82}svh`);
  document.querySelector('#encounter').outerHTML = creatures.map((c, i) => `
    <section class="encounter story-scene creature-chapter" id="${c.id}" data-chapter="${number(i + 2)}" data-creature="${i}" style="--creature-accent:${c.color}">
      <div class="scene-stage beast-stage">
        <div class="creature-fallback"><img class="fallback-environment" src="/images/forest-depth.png" alt="" loading="lazy" /><img class="fallback-creature" src="${c.image}" alt="${c.thai}" loading="lazy" /></div>
        <div class="beast-shade"></div><div class="mist mist-two" aria-hidden="true"></div>
        <div class="beast-copy">
          <p class="eyebrow">FIELD NOTES / CREATURE NO. ${number(i + 1)}</p><span class="classification">${c.kind}</span>
          <h2>${c.name}<br /><em>${c.epithet}</em></h2><h3>${c.thai}</h3><p>${c.description}</p>
          <dl><div><dt>ถิ่นอาศัย</dt><dd>${c.habitat}</dd></div><div><dt>ธาตุ</dt><dd>${c.element}</dd></div><div><dt>ความหายาก</dt><dd>${c.rarity}</dd></div></dl>
          <button class="text-link" data-lore="${i}">อ่านบันทึกฉบับเต็ม <span aria-hidden="true">↗</span></button>
          <div class="page-turns">${i ? `<a href="#${creatures[i - 1].id}">← หน้าก่อน</a>` : '<a href="#whisper">← เปิดสมุด</a>'}<span>${number(i + 1)} / ${number(count)}</span>${i < creatures.length - 1 ? `<a href="#${creatures[i + 1].id}">หน้าถัดไป →</a>` : '<a href="#create">เขียนบทของคุณ →</a>'}</div>
        </div><p class="scene-footnote">BESTIARY VOLUME I · ${number(i + 1)} OF ${number(count)} · ${c.name.toUpperCase()} ${c.epithet.toUpperCase()}</p>
      </div>
    </section>`).join('');
  const creation = document.querySelector('#create'); creation.dataset.chapter = number(total); creation.querySelector('.chapter-roman').textContent = roman(total);
  document.querySelector('.chapter-rail').innerHTML = `<a href="#prologue" aria-label="บทนำ สมุดโบราณ">01</a>${creatures.map((c,i)=>`<a href="#${c.id}" title="${c.thai}" aria-label="บท ${i+2} ${c.thai}">${number(i+2)}</a>`).join('')}<a href="#create" aria-label="บท ${total} เขียนตำนาน">${number(total)}</a>`;
  document.querySelector('.chapter-indicator span:last-child').textContent = `/ ${number(total)}`;
  document.querySelector('header nav > a').outerHTML = `<button id="catalog-open" class="catalog-open">สารบัญ <span>${number(count)}</span></button>`;
  const dialog = document.createElement('dialog'); dialog.id = 'catalog-dialog'; dialog.setAttribute('aria-labelledby','catalog-heading'); dialog.setAttribute('data-lenis-prevent','');
  dialog.innerHTML = `<button class="close-dialog" data-close aria-label="ปิดสารบัญ">×</button><p class="eyebrow">BESTIARY / ${number(count)} CREATURES</p><h2 id="catalog-heading">สารบัญสัตว์อสูร</h2><p>${count} ชีวิต ${count} ตำนาน เลือกหน้าที่อยากเปิด</p><div class="catalog-filters" aria-label="กรองสารบัญ"><button data-catalog-filter="all" aria-pressed="true">ทั้งหมด ${count}</button><button data-catalog-filter="new" aria-pressed="false">เพิ่มใหม่ ${added}</button></div><div class="catalog-grid">${creatures.map((c,i)=>`<button class="catalog-card" data-new="${Boolean(c.isNew)}" data-visit="${c.id}" style="--creature-accent:${c.color}"><span class="catalog-number">${number(i+1)}</span>${c.isNew ? '<span class="catalog-new">NEW</span>' : ''}<img src="${c.image}" alt="" loading="lazy" /><strong>${c.short}</strong><span>${c.name} ${c.epithet}</span></button>`).join('')}</div>`;
  document.body.append(dialog);
  document.querySelector('#lore-dialog').innerHTML = '<button class="close-dialog" data-close aria-label="ปิดตำนาน">×</button><p class="eyebrow" id="lore-number"></p><h2 id="lore-heading"></h2><div id="lore-body"></div><blockquote id="lore-quote"></blockquote><p class="form-note">ตำนานตัวอย่างสำหรับเดโม Book Fantasy</p><button class="text-link" data-close>ปิดบันทึก ↗</button>';
}

export function fillLore(index) {
  const c = creatures[index]; if (!c) return;
  document.querySelector('#lore-number').textContent = `ARCHIVE / ${String(index + 1).padStart(3, '0')}`;
  document.querySelector('#lore-heading').textContent = c.thai;
  document.querySelector('#lore-quote').textContent = `“${c.quote}”`;
  const body = document.querySelector('#lore-body'); body.replaceChildren();
  c.lore.forEach((text) => { const p = document.createElement('p'); p.textContent = text; body.append(p); });
}
