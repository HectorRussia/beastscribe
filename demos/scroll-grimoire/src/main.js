import './style.css';
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import './cinematic.css';
import { createAmbience } from './sound.js';
import { renderBestiary, fillLore } from './bestiary.js';
import './bestiary.css';

renderBestiary();
gsap.registerPlugin(ScrollTrigger);
const $ = (selector) => document.querySelector(selector);
const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const storage = { get(key) { try { return localStorage.getItem(key); } catch { return null; } }, set(key, value) { try { localStorage.setItem(key, value); return true; } catch { return false; } } };
let reduced = motionQuery.matches || storage.get('bf-demo-motion') === 'reduced';
let lenis;
let animationContext;
let entry;
let toastTimer;
let dialogOpener;
let world;
let worldPending = false;
let worldFailed = false;
const ambience = createAmbience($('#sound'));
const tick = (time) => { lenis?.raf(time * 1000); world?.frame(time); };
gsap.ticker.add(tick);

async function enableWorld() {
  if (world) { world.setEnabled(!reduced); return; }
  if (worldPending || worldFailed || reduced) return;
  worldPending = true;
  try {
    const { createWorld } = await import('./world.js');
    world = await createWorld($('#world'), ambience, {
      scrollTo: (position, options) => { if (!reduced) lenis?.scrollTo(position, options); },
      cancelScroll: () => { if (lenis && !lenis.isStopped) lenis.reset(); },
    });
    world.setEnabled(!reduced);
  }
  catch (error) { worldFailed = true; $('#world').hidden = true; console.warn('Immersive scene unavailable; using the illustrated experience.', error); }
  finally { worldPending = false; }
}

function configureMotion(preservePosition = false) {
  const section = preservePosition ? [...document.querySelectorAll('main > section')].reverse().find((item) => item.offsetTop <= scrollY + 1) : null;
  const sectionProgress = section ? Math.min(1, Math.max(0, (scrollY - section.offsetTop) / section.offsetHeight)) : 0;
  animationContext?.revert();
  lenis?.destroy();
  lenis = null;
  document.body.classList.toggle('reduced-motion', reduced);
  ambience.setMotionEnabled(!reduced);
  world?.setEnabled(!reduced);
  $('#motion').setAttribute('aria-pressed', String(reduced));
  $('#motion').textContent = reduced ? 'แอนิเมชัน: ลดแล้ว' : 'ลดแอนิเมชัน';
  if (!reduced) {
    lenis = new Lenis({ lerp: 0.075, smoothWheel: true, syncTouch: false });
    lenis.on('scroll', ScrollTrigger.update);
    animationContext = gsap.context(() => {
      gsap.to('.hero-image', { scale: 1.5, yPercent: 5, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom bottom', scrub: 1 } });
      gsap.to('.hero-copy', { y: -100, opacity: 0, filter: 'blur(8px)', ease: 'none', scrollTrigger: { trigger: '.hero', start: '10% top', end: '22% top', scrub: true } });
      gsap.utils.toArray('.creature-chapter').forEach((chapter) => {
        gsap.fromTo(chapter.querySelector('.beast-copy'), { opacity: 0, y: 55, filter: 'blur(6px)' }, { opacity: 1, y: 0, filter: 'blur(0px)', ease: 'none', scrollTrigger: { trigger: chapter, start: 'top 65%', end: 'top 5%', scrub: true } });
      });
      gsap.to('.whisper-stage', { opacity: 0, scale: 1.1, filter: 'blur(9px)', scrollTrigger: { trigger: '.whisper', start: '50% top', end: 'bottom 25%', scrub: true } });
      gsap.utils.toArray('.reveal').forEach((element) => gsap.from(element, { y: 22, opacity: 0, duration: 1, ease: 'power2.out', scrollTrigger: { trigger: element, start: 'top 92%', toggleActions: 'play none none reverse' } }));
    });
  }
  enableWorld();
  ScrollTrigger.refresh();
  if (section) { const destination = section.offsetTop + sectionProgress * section.offsetHeight; if (lenis) lenis.scrollTo(destination, { immediate: true }); else window.scrollTo({ top: destination, behavior: 'instant' }); }
  updateProgress();
  world?.resize();
}

$('#awaken').addEventListener('click', () => { world?.pulse(); ambience.chime(); $('#awaken').textContent = 'แสงตื่นขึ้นแล้ว — เลื่อนเพื่อก้าวผ่าน'; setTimeout(() => { $('#awaken').innerHTML = 'ปลุกแสงในสมุด <span aria-hidden="true">↗</span>'; }, 2800); });

function updateProgress() {
  const available = document.documentElement.scrollHeight - innerHeight;
  $('.reading-progress').style.transform = `scaleX(${available > 0 ? scrollY / available : 0})`;
  let current = '01';
  document.querySelectorAll('[data-chapter]').forEach((section) => { if (section.getBoundingClientRect().top <= innerHeight * 0.5) current = section.dataset.chapter; });
  $('#chapter-number').textContent = current;
  document.querySelectorAll('.chapter-rail a').forEach((link) => { const active = link.textContent === current; link.classList.toggle('active', active); if (active) link.setAttribute('aria-current', 'location'); else link.removeAttribute('aria-current'); });
}
addEventListener('scroll', updateProgress, { passive: true });
addEventListener('resize', updateProgress);

function goTo(target) {
  if (lenis) lenis.scrollTo(target, { duration: 1.8, offset: 0 });
  else target.scrollIntoView({ behavior: 'instant', block: 'start' });
}
document.querySelectorAll('a[href^="#"]').forEach((link) => link.addEventListener('click', (event) => {
  const target = document.querySelector(link.getAttribute('href'));
  if (!target) return;
  event.preventDefault();
  goTo(target);
  history.replaceState(null, '', link.getAttribute('href'));
  if (link.classList.contains('skip')) { target.tabIndex = -1; target.focus({ preventScroll: true }); }
}));
$('#motion').addEventListener('click', () => { reduced = !reduced; storage.set('bf-demo-motion', reduced ? 'reduced' : 'full'); configureMotion(true); });
motionQuery.addEventListener('change', (event) => { reduced = event.matches || storage.get('bf-demo-motion') === 'reduced'; configureMotion(true); });

function openDialog(dialog, opener) {
  dialogOpener = opener;
  lenis?.stop();
  document.body.style.overflow = 'hidden';
  dialog.showModal();
}
document.querySelectorAll('[data-open]').forEach((button) => button.addEventListener('click', () => {
  $('#creature-name').value = entry?.name || '';
  $('#creature-story').value = entry?.story || '';
  $('#form-error').textContent = '';
  openDialog($('#entry-dialog'), button);
}));
document.querySelectorAll('[data-lore]').forEach((button) => button.addEventListener('click', () => { fillLore(Number(button.dataset.lore)); openDialog($('#lore-dialog'), button); }));
$('#catalog-open').addEventListener('click', (event) => openDialog($('#catalog-dialog'), event.currentTarget));
document.querySelectorAll('[data-catalog-filter]').forEach((button) => button.addEventListener('click', () => {
  const newOnly = button.dataset.catalogFilter === 'new';
  document.querySelectorAll('.catalog-card').forEach((card) => { card.hidden = newOnly && card.dataset.new !== 'true'; });
  document.querySelectorAll('[data-catalog-filter]').forEach((filter) => filter.setAttribute('aria-pressed', String(filter === button)));
}));
document.querySelectorAll('[data-visit]').forEach((button) => button.addEventListener('click', () => {
  const target = document.getElementById(button.dataset.visit);
  $('#catalog-dialog').close();
  // Native dialog close fires asynchronously; resume scrolling before navigation.
  lenis?.start();
  goTo(target);
  history.replaceState(null, '', `#${target.id}`);
}));
document.querySelectorAll('dialog').forEach((dialog) => {
  dialog.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', () => dialog.close()));
  dialog.addEventListener('click', (event) => { if (event.target === dialog) { const rect = dialog.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close(); } });
  dialog.addEventListener('close', () => { document.body.style.overflow = ''; lenis?.start(); dialogOpener?.focus({ preventScroll: true }); });
});

function renderEntry() {
  if (!entry) return;
  $('#saved-name').textContent = entry.name;
  $('#saved-description').textContent = entry.story;
  $('#saved-entry').hidden = false;
  ScrollTrigger.refresh();
  lenis?.resize();
}
$('#entry-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const name = $('#creature-name').value.trim();
  const story = $('#creature-story').value.trim();
  if (!name || !story) { $('#form-error').textContent = 'เติมชื่อและเรื่องราวก่อนจารึกลงในสมุด'; return; }
  entry = { name, story };
  const saved = storage.set('bf-demo-entry', JSON.stringify(entry));
  renderEntry();
  $('#entry-dialog').close();
  goTo($('#saved-entry'));
  $('.toast').textContent = saved ? 'จารึกตำนานแล้ว — เก็บไว้ในเบราว์เซอร์นี้' : 'แสดงบันทึกแล้ว — เบราว์เซอร์ไม่อนุญาตให้เก็บถาวร';
  $('.toast').classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('.toast').classList.remove('visible'), 4200);
});
try { const saved = JSON.parse(storage.get('bf-demo-entry')); if (saved && typeof saved.name === 'string' && typeof saved.story === 'string') entry = { name: saved.name.slice(0, 80), story: saved.story.slice(0, 1200) }; } catch { /* Invalid local demo data is ignored. */ }
configureMotion();
renderEntry();
document.fonts.ready.then(() => ScrollTrigger.refresh());
document.querySelectorAll('.scene-image').forEach((img) => img.addEventListener('load', () => ScrollTrigger.refresh()));
