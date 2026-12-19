// Keep the laptop screen and the projector from going to sleep while GBM Present is open.
// Uses the browser's Screen Wake Lock (Chrome and Edge). The browser drops the lock when the window
// is minimised or hidden, so it is taken again when the window comes back.
let lock = null;
async function take() {
  if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
  try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); }
  catch (e) { /* not allowed right now (for example battery saver): try again on the next click */ }
}
export function keepAwake() {
  take();
  document.addEventListener('visibilitychange', () => { if (!lock) take(); });
  addEventListener('pointerdown', () => { if (!lock) take(); }, { passive: true });
  addEventListener('keydown', () => { if (!lock) take(); });
}
export const isAwake = () => !!lock;
