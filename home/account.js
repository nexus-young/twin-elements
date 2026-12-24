// Usernames and saved progress, for both games. The games know nothing of this: they keep saving in this browser as before,
// and this file copies those two saves to and from a small database under the player's username. There are no passwords.
{
  /** The address of the Firebase Realtime Database. Empty: no usernames, and progress stays in this browser. */
  const DB = window.TWIN_DB ?? 'https://twin-elements-efcf9-default-rtdb.firebaseio.com';
  const TWO = 'twin-elements-v1', THREE = 'twin-elements-3d:save-v1', USER = 'twin-elements-user', GUEST = 'twin-elements-guest';
  const NAME = /^[A-Za-z0-9_-]{3,20}$/;

  // ---------- This browser ----------
  const get = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
  const put = (key, text) => { try { if (text === null) localStorage.removeItem(key); else localStorage.setItem(key, text); } catch { /* private windows may refuse */ } };
  const parse = (text) => { try { const v = JSON.parse(text); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } };
  /** Text that is the same whenever the content is. */
  const plain = (v) => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([p], [q]) => (p < q ? -1 : 1))) : x));
  const same = (p, q) => plain(parse(p)) === plain(parse(q));
  const live = () => ({ a: get(TWO) ?? '{}', b: get(THREE) ?? '{}' });
  /** Who is logged in, with the save as the database last had it. */
  const user = () => { const u = parse(get(USER)); return typeof u.name === 'string' && NAME.test(u.name) ? u : null; };

  // ---------- Two saves of one player become one ----------
  const best = (p, q) => (p && q ? Math.min(p, q) : p || q);
  const two = (p, q) => {
    const x = parse(p), y = parse(q), out = { ...x, ...y };
    for (const k of Object.keys(out)) {
      const s = x[k], t = y[k];
      if (k === 'v') out.v = Math.max(s ?? 0, t ?? 0);
      else if (s && t) { const o = (out[k] = { ...s, ...t, stars: Math.max(s.stars || 0, t.stars || 0) }), b = best(s.best, t.best); if (b) o.best = b; }
    }
    return JSON.stringify(out);
  };
  /** Levels, powers and records add up. What can be spent comes from `mine` if it changed since the last copy, otherwise from the database. */
  const three = (theirs, mine, changed) => {
    const x = parse(theirs), y = parse(mine), top = changed || !x.progress ? y : x, p = x.progress ?? {}, q = y.progress ?? {}, levels = { ...p.levels, ...q.levels };
    if (!x.progress && !y.progress) return JSON.stringify(top);
    for (const k of Object.keys(levels)) {
      const s = p.levels?.[k], t = q.levels?.[k];
      if (s && t) levels[k] = { done: !!(s.done || t.done), best: best(s.best, t.best) || 0, gems: [...new Set([...(s.gems ?? []), ...(t.gems ?? [])])] };
    }
    return JSON.stringify({ ...top, pillars: Math.max(x.pillars || 0, y.pillars || 0), progress: { ...(top.progress ?? {}), levels, powers: [...new Set([...(p.powers ?? []), ...(q.powers ?? [])])] } });
  };

  // ---------- The database ----------
  const at = (name) => `${DB.replace(/\/+$/, '')}/players/${name}.json${window.TWIN_DB_QUERY ?? ''}`;
  const read = (v) => (v && typeof v === 'object' ? { a: v.a ?? '{}', b: v.b ?? '{}', n: v.n || 0 } : null);
  const ask = async (name, more = {}) => {
    const r = await fetch(at(name), { cache: 'no-store', signal: AbortSignal.timeout?.(12000), ...more });
    if (!r.ok && r.status !== 412) throw new Error(`Saves answered ${r.status}`);
    return { save: read(await r.json()), etag: r.headers.get('ETag'), late: r.status === 412 };
  };
  const load = (name) => ask(name, { headers: { 'X-Firebase-ETag': 'true' } });
  /** Writes only if nobody else wrote since `etag`. If somebody did, the answer is `late` and holds their save. */
  const write = (name, { a, b, n }, etag) => ask(name, { method: 'PUT', keepalive: a.length + b.length < 50000, headers: { 'if-match': etag, 'X-Firebase-ETag': 'true' }, body: JSON.stringify({ a, b, n, at: Date.now() }) });

  let state = '', busy = null, waiting = false;
  const listeners = [], say = (s) => { state = s; for (const f of listeners) f(); };
  const remember = (name, { a, b, n }, etag) => put(USER, JSON.stringify({ name, a, b, n, etag }));

  /** Whether nobody is in the middle of something, so that the page may start again. */
  const idle = () => {
    if (/join/.test(location.hash) || document.querySelector('dialog[open]')) return false;
    const world = document.querySelector('#front');
    if (world) return world.checkVisibility();
    return !document.querySelector('#gohome') || (document.querySelector('#home')?.hidden === false && !!document.querySelector('#play')?.hidden);
  };

  /** Browsers keep pages for some minutes. If the site has a newer one than this, fetch it and show it. */
  const update = async () => {
    try {
      const page = location.href.split('#')[0], r = await fetch(page, { method: 'HEAD', cache: 'no-store' });
      const theirs = Date.parse(r.headers.get('Last-Modified') ?? ''), mine = Date.parse(document.lastModified);
      // Files of one update can differ by some seconds. A page starts again only once for each update.
      if (!r.ok || !(theirs > mine + 30000) || sessionStorage.getItem('twin-elements-update') === String(theirs)) return;
      const files = [...document.querySelectorAll('script[src],link[rel=stylesheet]')].map((e) => e.src || e.href).filter((f) => f.startsWith(location.origin));
      await Promise.all([page, ...files].map((f) => fetch(f, { cache: 'reload' })));
      if (!idle()) return;
      sessionStorage.setItem('twin-elements-update', String(theirs)); location.reload();
    } catch { /* offline, or a file is missing: the page works as it is */ }
  };

  /** The save in this browser changed under the page. 3D World reads it again, and the 2D game starts again unless somebody is playing. */
  const changed = () => {
    waiting = false;
    if (!dispatchEvent(new CustomEvent('twin-save', { cancelable: true }))) return;
    if (!document.querySelector('#gohome')) return;
    if (idle()) location.reload(); else waiting = true;
  };
  const apply = ({ a, b }) => {
    const now = live(), news = !same(now.a, a) || !same(now.b, b);
    if (!same(now.a, a)) put(TWO, a);
    if (!same(now.b, b)) put(THREE, b);
    if (news) changed();
  };

  /** Brings the two copies together. `fresh` looks in the database first, otherwise it writes straight away if something is new here. */
  const sync = (fresh = false) => (busy ??= (async () => {
    try {
      let u = user();
      if (!DB || !u) return true;
      let base = { a: u.a, b: u.b, n: u.n }, theirs = base, etag = u.etag;
      if (fresh || !etag) { const r = await load(u.name); theirs = r.save ?? { a: '{}', b: '{}', n: base.n }; etag = r.etag; }
      for (let i = 0; i < 5; i++) {
        const now = live(), restarted = theirs.n > base.n;
        const next = restarted ? theirs : { a: two(theirs.a, now.a), b: three(theirs.b, now.b, !same(now.b, base.b)), n: Math.max(theirs.n, base.n) };
        if (!same(next.a, theirs.a) || !same(next.b, theirs.b)) {
          say('Saving…');
          const r = await write(u.name, next, etag);
          if (r.late) { theirs = r.save ?? { a: '{}', b: '{}', n: base.n }; etag = r.etag; continue; }
          etag = r.etag;
        }
        // Somebody may have logged out, or won something more, in the meantime.
        if (user()?.name !== u.name) return true;
        const later = live(), more = !same(later.a, now.a) || !same(later.b, now.b);
        remember(u.name, next, etag);
        if (!more) apply(next);
        say('Progress saved'); return true;
      }
      throw new Error('Too many writers');
    } catch { say('Can\'t reach the saves right now. Your progress is safe in this browser and is sent later.'); return false; } finally { busy = null; }
  })());
  const news = () => { const u = user(), now = live(); return !!u && (!same(u.a, now.a) || !same(u.b, now.b)); };

  // ---------- What a player can do ----------
  const TAKEN = 'That username is taken. If it is yours, press Log in.', AWAY = 'Can\'t reach the saves right now. Try again in a moment.';
  const wrong = (name) => (NAME.test(name) ? '' : 'Use 3 to 20 letters, numbers, - or _ with no spaces.');
  /** A new username takes the progress in this browser with it. */
  const create = async (name) => {
    if (wrong(name)) return wrong(name);
    try {
      const mine = { ...live(), n: 0 }, r = await write(name, mine, 'null_etag');
      if (r.late) return TAKEN;
      put(GUEST, null); remember(name, mine, r.etag); say('Progress saved'); return '';
    } catch { return AWAY; }
  };
  const login = async (name) => {
    if (wrong(name)) return wrong(name);
    try {
      const { save, etag } = await load(name);
      if (!save) return `There is no username “${name}”. Capital letters count, so check them too.`;
      put(GUEST, JSON.stringify(live())); remember(name, save, etag); apply(save); say('Progress saved'); return '';
    } catch { return AWAY; }
  };
  /** Whatever was played here before logging in comes back. */
  const logout = async () => {
    if (busy) await busy;
    if (news() && !(await sync())) return 'Your newest progress is not saved yet, and logging out would lose it. Try again when you are online.';
    const g = parse(get(GUEST)); put(USER, null); put(GUEST, null); apply({ a: g.a ?? '{}', b: g.b ?? '{}' }); say(''); return '';
  };
  /** Starts one game from the beginning, on every device. Keys and sound stay as they are. */
  const restart = async (game) => {
    if (busy) await busy;
    const u = user();
    if (u && !(await sync(true))) return AWAY;
    const now = live(), { bindings, sound } = parse(now.b), next = { a: game === 'two' ? '{"v":4}' : now.a, b: game === 'three' ? JSON.stringify({ bindings, sound }) : now.b };
    if (u) {
      const { n, etag } = user(), mine = { ...next, n: n + 1 };
      try { const r = await write(u.name, mine, etag); if (r.late) return AWAY; remember(u.name, mine, r.etag); } catch { return AWAY; }
    }
    apply(next); return '';
  };

  void update();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void update(); });
  if (DB) {
    if (user()) void sync(true);
    setInterval(() => { if (waiting) changed(); if (news()) void sync(); }, 5000);
    document.addEventListener('visibilitychange', () => { if (document.hidden ? news() : user()) void sync(!document.hidden); });
    addEventListener('pagehide', () => { if (news()) void sync(); });
    addEventListener('online', () => { if (user()) void sync(true); });
  }
  // Another tab logged in or out, restarted a game or brought in newer progress.
  addEventListener('storage', (e) => {
    if (e.key === USER) { const p = parse(e.oldValue), q = parse(e.newValue); if (document.querySelector('#account')) say(state); else if (p.name !== q.name || p.n !== q.n) location.reload(); }
    else if ((e.key === TWO || e.key === THREE) && !same(e.newValue, e.oldValue)) changed();
  });
  window.TwinAccount = { sync, create, login, logout, restart, user, news };

  // ---------- The button and window on the homepage ----------
  const button = document.querySelector('#account');
  if (button) {
    const $ = (q) => document.querySelector(q), box = $('#progress'), input = $('#username'), note = $('#note');
    let sure = null;
    const draw = () => {
      const u = DB ? user() : null;
      button.lastElementChild.textContent = u ? u.name : DB ? 'Log in' : 'Progress';
      $('#progresstitle').textContent = u ? u.name : DB ? 'Save your progress' : 'Your progress';
      $('#out').hidden = !DB || !!u; $('#in').hidden = !u; $('#state').textContent = state || 'Progress saved';
      $('#sure').hidden = !sure; $('#restarts').hidden = !!sure;
      if (sure) $('#suretext').textContent = sure === 'two' ? 'This clears every star and best time in Challenges for good.' : 'This clears every level, gem, coin, upgrade and record in 3D World for good.';
    };
    listeners.push(draw);
    const run = async (what) => { const all = box.querySelectorAll('button'); all.forEach((b) => { b.disabled = true; }); note.textContent = 'One moment…'; const bad = await what(); all.forEach((b) => { b.disabled = false; }); note.textContent = bad; draw(); return !bad; };
    button.addEventListener('click', () => { sure = null; note.textContent = ''; draw(); box.showModal(); if (!$('#out').hidden) input.focus(); });
    $('#out').addEventListener('submit', async (e) => { e.preventDefault(); if (await run(() => (e.submitter?.id === 'create' ? create : login)(input.value.trim()))) { note.textContent = `Hello, ${user().name}!`; $('#done').focus(); } });
    $('#logout').addEventListener('click', async () => { if (await run(logout)) { input.value = ''; note.textContent = 'You are logged out.'; } });
    for (const [id, game] of [['#restart2', 'two'], ['#restart3', 'three']]) $(id).addEventListener('click', () => { sure = game; note.textContent = ''; draw(); $('#no').focus(); });
    $('#no').addEventListener('click', () => { sure = null; draw(); });
    $('#yes').addEventListener('click', async () => { const game = sure; if (await run(() => restart(game))) { sure = null; draw(); note.textContent = game === 'two' ? 'Challenges starts from the beginning.' : '3D World starts from the beginning.'; } });
    $('#done').addEventListener('click', () => box.close());
    draw();
  }
}
