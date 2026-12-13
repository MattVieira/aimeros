// The state, the themes and the aim line.
module.exports = (ctx) => {
  const bad = (message) => Object.assign(new Error(message), { status: 400 });

  ctx.route('GET', '/api/state', async () => ctx.model.state());

  ctx.route('POST', '/api/theme', async ({ body }) => {
    if (!body.theme || typeof body.theme !== 'string') throw bad('need theme');
    ctx.store.apply({ op: 'theme', theme: body.theme });
    return { ok: true };
  });

  ctx.route('POST', '/api/space/aim', async ({ body }) => {
    if (body.aim != null && typeof body.aim !== 'string') throw bad('aim is a line of text');
    const space = ctx.spaceFor(body);
    const state = ctx.store.apply({ op: 'space.aim', space: space.id, aim: body.aim || '' });
    const aim = (state.spaces[space.id] || {}).aim || '';
    ctx.act('space.aim', space.id, { by: body.terminal || 'user', aim });
    return { space: space.id, aim };
  });

  ctx.route('POST', '/api/space/theme', async ({ body }) => {
    if (body.theme != null && typeof body.theme !== 'string') throw bad('theme is a key, or null');
    const space = ctx.spaceFor(body);
    ctx.store.apply({ op: 'space.theme', space: space.id, theme: body.theme || null });
    return { ok: true };
  });

  ctx.route('GET', '/api/space/show', async ({ url }) => {
    const space = ctx.spaceFor({ space: url.searchParams.get('space'), terminal: url.searchParams.get('terminal') });
    // spaceFor read the state before; read it again so the reply is never older than the request.
    return ctx.model.state().spaces.find((s) => s.id === space.id);
  });
};
