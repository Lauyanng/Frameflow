// 速度感应滑动条拖拽工具：按指针移动速度动态调节灵敏度（慢速高精微调、常速跟手、快速横扫）；
// 轻点（位移 < 3px）在松手时跳转到点击位置，避免拖拽起手误跳。

export function decimalsOf(n) {
  const s = String(n);
  if (s.includes('e-')) return Number(s.split('e-')[1]) || 0;
  const i = s.indexOf('.');
  return i >= 0 ? s.length - i - 1 : 0;
}

export function snapToStep(value, min, max, step) {
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  const st = Math.abs(Number(step)) || 0.01;
  const c = Math.min(hi, Math.max(lo, Number(value) || 0));
  const snapped = lo + Math.round((c - lo) / st) * st;
  const places = Math.min(10, decimalsOf(st) + 4);
  return Number(Math.min(hi, Math.max(lo, snapped)).toFixed(places));
}

/** 根据拖拽瞬时速度（px/s）返回灵敏度倍率：慢速降至 0.18x，常速 ~1.0x，快速升至 2.0x */
export function velocityGain(pxPerSec, shiftKey = false) {
  const s = Math.max(0, Number(pxPerSec) || 0);
  let gain;
  if (s <= 90) {
    gain = 0.18 + (0.55 - 0.18) * (s / 90);
  } else if (s <= 320) {
    gain = 0.55 + (1.0 - 0.55) * ((s - 90) / 230);
  } else {
    gain = 1.0 + (2.0 - 1.0) * Math.min(1, (s - 320) / 580);
  }
  if (shiftKey) gain = Math.max(0.05, gain * 0.25);
  return gain;
}

export function scrubMode(gain, shiftKey = false) {
  if (shiftKey || gain < 0.65) return 'fine';
  if (gain > 1.25) return 'fast';
  return 'normal';
}

/**
 * 在 range input 上启动速度感应相对拖拽。返回清理函数。
 */
export function startVelocityScrub(e, { min, max, step, value, onStart, onMove, onEnd, isCancelled }) {
  const el = e.currentTarget;
  if (!el) return () => {};
  e.preventDefault();

  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  const span = hi - lo;
  const st = Math.abs(Number(step)) || 0.01;
  const rect = el.getBoundingClientRect();
  const width = Math.max(40, rect.width || 120);

  const startX = e.clientX;
  let lastX = startX;
  let lastT = performance.now();
  let emaSpeed = 200;
  let moved = false;
  let raw = Math.min(hi, Math.max(lo, Number(value) || 0));

  el.classList.add('is-dragging');
  el.dataset.drag = 'normal';
  try { el.setPointerCapture(e.pointerId); } catch {}
  if (onStart) onStart();

  let done = false;
  const cleanup = () => {
    if (done) return;
    done = true;
    window.removeEventListener('pointermove', onPointerMove, true);
    window.removeEventListener('pointerup', onPointerUp, true);
    window.removeEventListener('pointercancel', onPointerCancel, true);
    el.classList.remove('is-dragging');
    delete el.dataset.drag;
    try { if (el.hasPointerCapture && el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId); } catch {}
  };

  const onPointerMove = (ev) => {
    if (ev.pointerId !== undefined && e.pointerId !== undefined && ev.pointerId !== e.pointerId) return;
    if (isCancelled && isCancelled()) return;
    const totalDx = Math.abs(ev.clientX - startX);
    if (!moved && totalDx < 3) return;
    const now = performance.now();
    const dt = Math.max(4, Math.min(80, now - lastT));
    const dx = moved ? (ev.clientX - lastX) : (ev.clientX - startX);
    moved = true;
    lastX = ev.clientX;
    lastT = now;

    const instSpeed = (Math.abs(dx) / dt) * 1000;
    emaSpeed = emaSpeed * 0.62 + instSpeed * 0.38;
    const gain = velocityGain(emaSpeed, ev.shiftKey);
    el.dataset.drag = scrubMode(gain, ev.shiftKey);

    if (span > 0) {
      raw = Math.min(hi, Math.max(lo, raw + (dx / width) * span * gain));
      const next = snapToStep(raw, lo, hi, st);
      if (onMove) onMove(next);
    }
  };

  const finish = (ev, cancelledBySystem) => {
    if (ev.pointerId !== undefined && e.pointerId !== undefined && ev.pointerId !== e.pointerId) return;
    cleanup();
    if (!cancelledBySystem && !moved && !(isCancelled && isCancelled()) && span > 0) {
      const ratio = Math.min(1, Math.max(0, (ev.clientX - rect.left) / width));
      const tapped = snapToStep(lo + ratio * span, lo, hi, st);
      if (onMove) onMove(tapped);
    }
    if (onEnd) onEnd();
  };

  const onPointerUp = (ev) => finish(ev, false);
  const onPointerCancel = (ev) => finish(ev, true);

  window.addEventListener('pointermove', onPointerMove, true);
  window.addEventListener('pointerup', onPointerUp, true);
  window.addEventListener('pointercancel', onPointerCancel, true);
  return cleanup;
}
