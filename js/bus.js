// The control screen and the output windows (projector, stage, livestream) talk over one channel.
const ch = new BroadcastChannel('gbm-present');
const handlers = new Set();
ch.onmessage = (e) => { for (const h of handlers) h(e.data); };
export const bus = {
  send(msg) { ch.postMessage(msg); },
  on(fn) { handlers.add(fn); return () => handlers.delete(fn); },
};
