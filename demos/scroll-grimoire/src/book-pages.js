import * as THREE from 'three';
import { smooth, clamp } from './journey.js';

// A spread is lore on the left and its creature on the right. Turning the
// illustration reveals the NEXT creature's lore on the reverse of that leaf.
export const bookLeaves = (count) => Array.from({ length: Math.max(0, count - 1) }, (_, i) => ({ front: i, back: i + 1 }));
export function pageTurnWindow(index, leafCount = 5) {
  const interval = 0.525 / Math.max(1, leafCount);
  const start = 0.42 + index * interval;
  return { start, end: start + interval * (0.065 / 0.105), interval };
}
export const pageTurnAt = (progress, index, leafCount = 5) => {
  const { start, end } = pageTurnWindow(index, leafCount);
  return smooth((progress - start) / (end - start));
};

const coverOpeningAt = (progress) => clamp((progress - 0.12) / 0.28);
export function coverAngleAt(progress) {
  const t = coverOpeningAt(progress);
  const ease = t * t * t * (t * (t * 6 - 15) + 10);
  const settle = Math.sin(Math.PI * clamp((t - 0.72) / 0.28)) * 0.035;
  return -3.06 * ease - settle;
}

// Audio samples the same phases as the page geometry, in either direction.
export function bookMotionAt(progress, leafCount) {
  const pose = bookPoseAt(progress);
  return { progress, phases: [
    { id: 'cover-open', value: coverOpeningAt(pose.reading) },
    ...Array.from({ length: leafCount }, (_, i) => ({ id: `page-${i}`, value: pageTurnAt(pose.reading, i, leafCount) })),
    { id: 'cover-close', value: pose.closing },
  ] };
}

// Reserve the end of the scroll for a readable final spread, then close the
// right back cover over the resting left stack. Earlier leaves stay in place.
export function bookPoseAt(progress) {
  const reading = clamp(progress / 0.82);
  const closing = smooth((progress - 0.88) / 0.105);
  const openingAngle = coverAngleAt(reading);
  // Fade the opening instruction away early in the closing gesture.
  const hintOpacity = 1 - smooth(closing / 0.45);
  const backCoverAngle = -3.06 * closing;
  return { reading, closing, openingAngle, backCoverAngle, backCoverLift: .16 * closing,
    unfolding: clamp(-openingAngle / 3.06) * (1 - closing), hintOpacity };
}

// An arc preserves the length of the paper across its width. The outer edge
// trails the spine; a small diagonal curl lifts one corner before it settles.
export function pageSurface(x, y, width, height, turn, offset = 0) {
  const u = x / width, lift = Math.sin(Math.PI * clamp(turn));
  const bend = lift * (1.12 + 0.22 * Math.cos(Math.PI * turn));
  const angle = bend * u;
  const px = bend > 0.00001 ? width * Math.sin(angle) / bend : x;
  const pz = bend > 0.00001 ? -width * (1 - Math.cos(angle)) / bend : 0;
  const corner = lift * 0.15 * (y / height + 0.5) * u * u;
  return [px + Math.sin(angle) * offset, y, pz + corner + 0.028 * Math.sin(Math.PI * u) + Math.cos(angle) * offset];
}

export async function createBookTextures(creatures, spirits, vellum) {
  await document.fonts.load('24px "Noto Sans Thai"');
  const textures = [];
  const page = () => {
    const canvas = document.createElement('canvas'); canvas.width = 768; canvas.height = 1152;
    const ctx = canvas.getContext('2d'); ctx.drawImage(vellum.image, 0, 0, 768, 1152);
    ctx.fillStyle = '#443421'; ctx.strokeStyle = '#81673e'; ctx.textAlign = 'center';
    return { canvas, ctx };
  };
  const texture = (canvas) => {
    const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace;
    textures.push(map); return map;
  };
  const wrap = (ctx, text, x, y, maxWidth, lineHeight) => {
    // Thai segmentation keeps combining marks and words together on the page.
    const words = [...new Intl.Segmenter('th', { granularity: 'word' }).segment(text)].map((part) => part.segment);
    let line = '';
    for (const word of words) {
      if (line && ctx.measureText(line + word).width > maxWidth) { ctx.fillText(line.trim(), x, y); y += lineHeight; line = word; }
      else line += word;
    }
    if (line.trim()) { ctx.fillText(line.trim(), x, y); y += lineHeight; }
    return y;
  };
  const illustrations = [], legends = [];
  creatures.forEach((c, i) => {
    const number = String(i + 1).padStart(2, '0');
    const art = page(), a = art.ctx;
    const image = spirits[i].image, fit = Math.min(590 / image.width, 735 / image.height);
    const iw = image.width * fit, ih = image.height * fit;
    a.save(); a.globalCompositeOperation = 'multiply'; a.filter = 'sepia(1) saturate(.45) contrast(1.15)';
    a.drawImage(image, (768 - iw) / 2, 220 + (735 - ih) / 2, iw, ih); a.restore();
    a.font = '20px Georgia'; a.fillText(`BESTIARY / PLATE ${number}`, 384, 110);
    a.font = 'italic 38px Georgia'; a.fillText(`${c.name} ${c.epithet}`, 384, 175, 610);
    a.font = '22px "Noto Sans Thai"'; a.fillText(c.thai, 384, 1000, 590);
    a.font = '19px Georgia'; a.fillText(String(i * 2 + 2).padStart(2, '0'), 384, 1070);
    illustrations.push(texture(art.canvas));

    const lore = page(), l = lore.ctx;
    l.font = '20px Georgia'; l.fillText(`FIELD NOTES / CHAPTER ${number}`, 384, 110);
    l.font = 'italic 46px Georgia'; l.fillText(c.name, 384, 180);
    l.fillText(c.epithet, 384, 235);
    l.font = '25px "Noto Sans Thai"'; l.fillText(c.thai, 384, 298, 580);
    l.beginPath(); l.moveTo(110, 335); l.lineTo(658, 335); l.stroke();
    l.textAlign = 'left'; l.font = '22px "Noto Sans Thai"';
    let y = 382;
    for (const paragraph of c.lore) { y = wrap(l, paragraph, 112, y, 544, 38) + 23; }
    l.font = '20px "Noto Sans Thai"';
    l.fillText(`ถิ่นอาศัย: ${c.habitat}`, 112, 842, 544);
    l.fillText(`ธาตุ: ${c.element}`, 112, 880, 544);
    l.fillText(`ความหายาก: ${c.rarity}`, 112, 918, 544);
    l.font = 'italic 19px "Noto Sans Thai"'; wrap(l, `“${c.quote}”`, 112, 975, 544, 31);
    l.textAlign = 'center'; l.font = '19px Georgia'; l.fillText(String(i * 2 + 1).padStart(2, '0'), 384, 1070);
    legends.push(texture(lore.canvas));
  });
  return { illustrations, legends, textures };
}

// Back faces need reversed UVs so the reader sees normal, readable lettering.
export function pageGeometry(width, height, back = false) {
  const geometry = new THREE.PlaneGeometry(width, height, 40, 10);
  geometry.translate(width / 2, 0, 0);
  if (back) {
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
  }
  return geometry;
}
