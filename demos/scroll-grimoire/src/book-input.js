import { canTurnBook, canDragBook, turnPlan, pointerTurnPlan, dragTurn, releaseMotion, trackPointer, pointerVelocity, gestureAxis } from './book-gesture.js';

// Only transient pointer/snap state lives here. Every visible page pose, including
// drag previews and cancellations, is read from the actual document scroll.
export function createBookInput({ surface, pick, scrollTo, cancelScroll, nudge, leafCount, getProgress }) {
  let enabled = true, available = false, heroEnd = 1, drag = null, settling = false, generation = 0, lastPick = -Infinity;
  const blocked = target => !!target?.closest('a,button,input,textarea,select,[contenteditable="true"],[role="textbox"]') || !!document.querySelector('dialog[open]');
  const eligible = () => enabled && available && !document.hidden && canDragBook(getProgress()) && !document.querySelector('dialog[open]');
  const cursor = value => { surface.style.cursor = value; document.body.classList.toggle('book-grabbing', value === 'grabbing'); };
  const clearDrag = () => {
    if (drag && surface.hasPointerCapture?.(drag.id)) surface.releasePointerCapture(drag.id);
    drag = null; cursor('');
  };
  const cancel = () => {
    const wasMoving = settling || drag?.axis === 'horizontal';
    generation++; settling = false; clearDrag();
    if (wasMoving) cancelScroll();
  };
  const settle = (progress, options = {}) => {
    const token = ++generation; settling = true;
    scrollTo(progress * heroEnd, { duration: .6, ...options, onComplete: () => { if (token === generation) settling = false; } });
  };
  const keyboardTurn = direction => {
    const plan = turnPlan(getProgress(), direction, leafCount);
    if (plan.boundary) nudge(direction); else settle(plan.destination);
  };
  const down = event => {
    if (!eligible() || blocked(event.target) || event.button !== 0 || event.isPrimary === false) return;
    if (drag) return;
    if (settling) cancel();
    const hit = pick(event.clientX, event.clientY);
    if (!hit) return;
    // Stop any remaining wheel inertia at the current position before scrubbing.
    cancelScroll();
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, time: performance.now(), axis: null,
      plan: pointerTurnPlan(getProgress(), hit.direction, leafCount),
      travel: Math.max(100, 2 * Math.max(hit.gripRadius ?? hit.pageWidth, hit.pageWidth * .5)), fraction: 0, samples: [] };
    trackPointer(drag.samples, event.clientX, performance.now());
    if (event.pointerType !== 'touch') event.preventDefault();
  };
  const move = event => {
    if (!drag) {
      if (event.target !== surface || event.pointerType === 'touch' || !eligible()) return;
      if (performance.now() - lastPick < 40) return;
      lastPick = performance.now(); cursor(pick(event.clientX, event.clientY) ? 'grab' : ''); return;
    }
    if (event.pointerId !== drag.id) return;
    if (!eligible()) { cancel(); return; }
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    trackPointer(drag.samples, event.clientX, performance.now());
    drag.axis ??= gestureAxis(dx, dy);
    if (drag.axis === 'vertical') { clearDrag(); return; } // Native pan-y remains untouched.
    if (drag.axis !== 'horizontal') return;
    if (!surface.hasPointerCapture?.(drag.id)) surface.setPointerCapture?.(drag.id);
    if (event.cancelable) event.preventDefault();
    cursor('grabbing');
    const turn = dragTurn(drag.plan, dx, drag.travel); drag.fraction = turn.fraction;
    if (!drag.plan.boundary) scrollTo(turn.progress * heroEnd, { immediate: true });
  };
  const up = event => {
    if (!drag || drag.id !== event.pointerId) return;
    const current = drag;
    trackPointer(current.samples, event.clientX, performance.now());
    clearDrag();
    if (!eligible()) return;
    if (current.axis === 'horizontal') {
      if (current.plan.boundary) nudge(current.plan.from === 0 ? -1 : 1);
      else {
        const turn = dragTurn(current.plan, event.clientX - current.x, current.travel);
        const velocity = -current.plan.direction * pointerVelocity(current.samples, performance.now()) / current.travel;
        const release = releaseMotion(current.plan, turn.fraction, velocity);
        settle(release.progress, { duration: release.duration, easing: release.easing });
      }
    }
    cursor(pick(event.clientX, event.clientY) ? 'grab' : '');
  };
  const key = event => {
    if (!eligible() || blocked(event.target) || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (['PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) { cancel(); return; }
    if (!canTurnBook(getProgress()) || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    event.preventDefault();
    if (!drag && !settling) keyboardTurn(event.key === 'ArrowRight' ? 1 : -1);
  };
  const leave = () => { if (!drag) cursor(''); };
  const visibility = () => { if (document.hidden) cancel(); };
  const pointerCancel = event => { if (drag?.id === event.pointerId) cancel(); };
  const outsideDown = event => { if (settling && event.target !== surface) cancel(); };
  surface.addEventListener('pointerdown', down);
  surface.addEventListener('pointerleave', leave);
  addEventListener('pointermove', move, { passive: false });
  addEventListener('pointerup', up);
  addEventListener('pointercancel', pointerCancel);
  addEventListener('pointerdown', outsideDown, true);
  addEventListener('wheel', cancel, { passive: true, capture: true });
  addEventListener('blur', cancel);
  addEventListener('resize', cancel);
  document.addEventListener('keydown', key);
  document.addEventListener('visibilitychange', visibility);
  return {
    isDragging: () => !!drag,
    update(progress, range, polygon) {
      heroEnd = range;
      const next = enabled && canDragBook(progress) && !document.hidden && !document.querySelector('dialog[open]');
      if (available && !next) cancel();
      available = next; surface.hidden = !next;
      if (next) surface.style.clipPath = polygon;
    },
    setEnabled(value) { enabled = value; cancel(); surface.hidden = true; available = false; },
    dispose() {
      cancel(); surface.removeEventListener('pointerdown', down); surface.removeEventListener('pointerleave', leave);
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', pointerCancel);
      removeEventListener('pointerdown', outsideDown, true);
      removeEventListener('wheel', cancel, true); removeEventListener('blur', cancel); removeEventListener('resize', cancel);
      document.removeEventListener('keydown', key); document.removeEventListener('visibilitychange', visibility); surface.remove();
    },
  };
}
