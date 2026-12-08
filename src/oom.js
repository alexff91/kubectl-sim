// Containers that our images declared OOM-killed. Webernetes does not model
// memory; an image that "uses" more than its limit calls markOOMKilled(ctx)
// and exits with 137, and the runtime status wrapper in sim.js reports
// reason "OOMKilled" for it, as containerd would.

const oomKilled = new WeakSet();

export function markOOMKilled(ctx) {
  if (ctx?.container) oomKilled.add(ctx.container);
}

export function isOOMKilled(container) {
  return container ? oomKilled.has(container) : false;
}
