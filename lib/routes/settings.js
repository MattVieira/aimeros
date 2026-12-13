const { merge, effective, defaults } = require('../voice');

module.exports = (ctx) => {
  const { store } = ctx;
  // Record even an empty first boot, so later environment changes cannot re-enable voice.
  if (!store.state.settings) store.apply({ op: 'settings', settings: { voice: defaults(process.env) } });

  ctx.route('GET', '/api/settings', ({ url }) => ({ voice: effective(ctx, url) }));
  ctx.route('PATCH', '/api/settings', ({ body }) => {
    const voice = merge(store.state.settings.voice, body.voice);
    const { settings } = store.apply({ op: 'settings', settings: { ...store.state.settings, voice } });
    ctx.broadcast({ type: 'settings', settings });
    return settings;
  });
  ctx.route('PATCH', '/api/space/voice', ({ body }) => {
    const space = ctx.spaceFor(body);
    const voice = body.voice === null ? null : merge(space.voice || {}, body.voice);
    store.apply({ op: 'space.voice', space: space.id, voice });
    return { space: space.id, voice };
  });
};
