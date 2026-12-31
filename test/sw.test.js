// The offline cache after an update (src/sw.template.js), with a fake Cache API, and
// the files that come only with the first use of the yarn preview (scripts/later-files.mjs).
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { laterFiles } from '../scripts/later-files.mjs';

const code = readFileSync(new URL('../src/sw.template.js', import.meta.url), 'utf8');
function env() {
  const store = new Map(); // cache name -> Map(path -> body), in the order that they were made
  const net = new Map();
  const copy = (r) => ({ ...r, clone: () => copy(r) });
  // e.full: the phone has no more room for this file.
  const full = (k) => {
    if (e.full === k) throw new Error('QuotaExceededError');
  };
  // e.lost: caches that lose each new file without an error, as in Safari after a try that did not finish.
  const wrap = (m) => ({
    match: async (k) => (m.has(k) ? copy({ body: m.get(k), text: async () => m.get(k) }) : undefined),
    keys: async () => [...m.keys()].map((k) => ({ url: 'https://x.test' + k })),
    put: async (k, r) => void (full(k) || e.breaks === k || e.lost.has(m) || m.set(k, r.status === 200 && r.text ? await r.text() : r.body)),
  });
  const caches = {
    open: async (n) => (store.has(n) || store.set(n, new Map()), wrap(store.get(n))),
    keys: async () => [...store.keys()],
    delete: async (n) => store.delete(n),
    match: async (k) => {
      for (const m of store.values()) if (m.has(k)) return copy({ body: m.get(k) });
    },
  };
  // As on Cloudflare Pages: a file that is not there comes as the page of the app, with 200.
  const type = (t) => ({ get: () => t });
  // e.hangs: files that the server never finishes.
  const never = (o) => new Promise((_, no) => o.signal.addEventListener('abort', () => no(new Error('stopped'))));
  const fetch = async (f, o) => (e.asked.push(f.url || f), e.hangs.has(f) ? never(o) : e.down ? { ok: false, status: 500, headers: type('text/plain'), body: '500' } : net.has(f.url || f) ? copy({ ok: true, headers: type(f === '/' ? 'text/html' : 'text/javascript'), body: net.get(f.url || f) }) : { ok: true, headers: type('text/html; charset=utf-8'), body: 'page' });
  // later: the files of the yarn preview.
  function start(version, files, more = {}, later = {}) {
    for (const [k, v] of Object.entries({ ...files, ...later })) net.set(k, v);
    Object.assign(files, more); // files that the host does not have
    const on = {};
    const self = { addEventListener: (n, f) => (on[n] = f), skipWaiting: async () => void e.log.push('skip ' + version), clients: { claim: async () => void e.log.push('claim ' + version) } };
    new Function('self', 'caches', 'fetch', 'location', 'Response', 'setTimeout', code.replace('__VERSION__', version).replace('__FILES__', JSON.stringify(Object.keys(files))).replace('__LATER__', JSON.stringify(Object.keys(later))))(self, caches, fetch, { origin: 'https://x.test' }, Response, (fn, ms) => void e.timers.push([ms, fn]));
    const fire = async (name) => {
      let p;
      on[name]({ waitUntil: (x) => (p = x) });
      await p;
    };
    const get = async (path, mode) => {
      let p;
      let rest;
      on.fetch({ request: { method: 'GET', mode, url: 'https://x.test' + path }, respondWith: (x) => (p = x), waitUntil: (x) => (rest = x) });
      const body = p ? (await p).body : 'network';
      await rest;
      return body;
    };
    return { update: async () => (await fire('install'), await fire('activate')), get };
  }
  const e = { store, net, start, log: [], asked: [], down: false, breaks: null, full: null, lost: new Set(), hangs: new Set(), timers: [] };
  return e;
}

test('an open page still gets the files of the version before; the page after a reload gets the new ones', async () => {
  const e = env();
  await e.start('1', { '/': 'one', '/c/a-1.js': 'a1' }).update();
  e.net.delete('/c/a-1.js');
  const two = e.start('2', { '/': 'two', '/c/a-2.js': 'a2' });
  await two.update();
  expect([await two.get('/', 'navigate'), await two.get('/c/a-1.js'), await two.get('/c/a-2.js')]).toEqual(['two', 'a1', 'a2']);
  // the third version keeps both older versions, the fourth one keeps two
  const three = e.start('3', { '/': 'three', '/c/a-3.js': 'a3' });
  e.net.delete('/c/a-2.js');
  await three.update();
  expect([await three.get('/', 'navigate'), await three.get('/'), await three.get('/c/a-2.js'), await three.get('/c/a-1.js')]).toEqual(['three', 'three', 'a2', 'a1']);
  const four = e.start('4', { '/': 'four' });
  await four.update();
  expect([...e.store.keys()]).toEqual(['yarn-dye-2', 'yarn-dye-3', 'yarn-dye-4']);
  expect(e.log).toEqual(['1', '2', '3', '4'].flatMap((v) => ['skip ' + v, 'claim ' + v]));
  expect([await three.get('/api/sync'), await three.get('/privacy/'), await three.get('/terms/')]).toEqual(['network', 'network', 'network']);
});
test('versions that the phone did not finish do not take the place of the version in use', async () => {
  const e = env();
  await e.start('1', { '/': 'one', '/c/a-1.js': 'a1' }).update();
  for (const v of ['2', '3', '4']) await expect(e.start(v, { '/': v }, { [`/c/a-${v}.js`]: '' }).update()).rejects.toThrow(`/c/a-${v}.js`);
  expect(e.log).toEqual(['skip 1', 'claim 1']); // the version in use goes on
  e.net.delete('/c/a-1.js');
  const five = e.start('5', { '/': 'five' });
  await five.update();
  expect(await five.get('/c/a-1.js')).toBe('a1');
  await e.start('6', { '/': 'six' }).update();
  expect([...e.store.keys()].sort()).toEqual(['yarn-dye-1', 'yarn-dye-5', 'yarn-dye-6']);
});
test('a server with a fault: the version is not complete', async () => {
  const e = env();
  e.down = true;
  await expect(e.start('1', { '/': 'one' }).update()).rejects.toThrow('/ 500');
});
test('a try that did not finish: the next try of the same version starts with a new cache and gets each file', async () => {
  const e = env();
  await e.start('1', { '/': 'one' }).update();
  const files = { '/': 'two', '/main.js': 'm2', '/c/a-2.js': 'a2' };
  await expect(e.start('2', { ...files }, { '/main.css': '' }).update()).rejects.toThrow('/main.css');
  for (const m of e.store.values()) if (!m.has('/__in-use')) e.lost.add(m);
  const two = e.start('2', { ...files, '/main.css': 's2' });
  await two.update();
  expect(await Promise.all(['/', '/main.js', '/c/a-2.js', '/main.css'].map((f) => two.get(f)))).toEqual(['two', 'm2', 'a2', 's2']);
  expect([...e.store.get('yarn-dye-2').keys()].length).toBe(5);
});
test('a file that is not in the cache after its put: the version does not take over', async () => {
  const e = env();
  e.breaks = '/main.js';
  await expect(e.start('1', { '/': 'one', '/main.js': 'm1' }).update()).rejects.toThrow('not complete');
  expect(e.log).toEqual([]);
});
test('a rollback to a version that is complete in the cache asks the server for nothing', async () => {
  const e = env();
  for (const v of ['1', '2']) await e.start(v, { '/': v, [`/c/a-${v}.js`]: 'a' + v }).update();
  e.asked.length = 0;
  const one = e.start('1', { '/': '1', '/c/a-1.js': 'a1' });
  await one.update();
  expect(e.asked).toEqual([]);
  expect([await one.get('/'), await one.get('/c/a-1.js')]).toEqual(['1', 'a1']);
});
test('after a rollback the version in use stays, also when its cache is the oldest one', async () => {
  const e = env();
  for (const v of ['1', '2', '3', '1']) await e.start(v, { '/': v, [`/c/a-${v}.js`]: 'a' + v }).update();
  e.net.delete('/c/a-1.js');
  const four = e.start('4', { '/': 'four' });
  await four.update();
  expect(await four.get('/c/a-1.js')).toBe('a1');
  expect([...e.store.keys()].sort()).toEqual(['yarn-dye-1', 'yarn-dye-3', 'yarn-dye-4']);
});
test('builds from before the mark stay until two versions have one', async () => {
  const e = env();
  for (const v of ['x', 'y']) e.store.set('yarn-dye-' + v, new Map([[`/c/a-${v}.js`, 'a' + v]]));
  await e.start('1', { '/': 'one' }).update();
  const two = e.start('2', { '/': 'two' });
  await two.update();
  expect([await two.get('/c/a-x.js'), await two.get('/c/a-y.js')]).toEqual(['ax', 'ay']);
  await e.start('3', { '/': 'three' }).update();
  expect([...e.store.keys()].sort()).toEqual(['yarn-dye-1', 'yarn-dye-2', 'yarn-dye-3']);
});
test('caches of another app on the same site stay', async () => {
  const e = env();
  e.store.set('other-1', new Map());
  await e.start('1', { '/': 'one' }).update();
  await e.start('2', { '/': 'two' }).update();
  await e.start('3', { '/': 'three' }).update();
  await e.start('4', { '/': 'four' }).update();
  expect([...e.store.keys()]).toEqual(['other-1', 'yarn-dye-2', 'yarn-dye-3', 'yarn-dye-4']);
});

const preview = (n) => [`/c/preview-${n}.js`, `/knit/deep-${n}.js`];
const later = (n) => Object.fromEntries(preview(n).map((f) => [f, f]));
test('the preview files are not in the install; the first open brings all of them one time, then they work offline', async () => {
  const e = env();
  const one = e.start('1', { '/': 'one' }, {}, later(1));
  await one.update();
  expect(e.asked).toEqual(['/']);
  expect(await one.get(preview(1)[0])).toBe(preview(1)[0]);
  expect(e.asked.slice(1).sort()).toEqual(preview(1).sort());
  e.net.clear();
  expect([await one.get(preview(1)[0]), await one.get(preview(1)[1])]).toEqual(preview(1));
});
test('an update brings the new preview files at once only when the user opened the preview before', async () => {
  const never = env();
  await never.start('1', { '/': 'one' }, {}, later(1)).update();
  await never.start('2', { '/': 'two' }, {}, later(2)).update();
  expect(never.asked).toEqual(['/', '/']);
  const e = env();
  const one = e.start('1', { '/': 'one' }, {}, later(1));
  await one.update();
  await one.get(preview(1)[0]);
  const two = e.start('2', { '/': 'two' }, {}, later(2));
  await two.update();
  const three = e.start('3', { '/': 'three' }, {}, later(3));
  await three.update();
  e.net.clear();
  expect([await three.get(preview(3)[1]), await three.get(preview(2)[0])]).toEqual([preview(3)[1], preview(2)[0]]);
});
test('a preview file that does not load leaves the app installed, and the next open tries again', async () => {
  const e = env();
  const one = e.start('1', { '/': 'one' }, {}, later(1));
  await one.update();
  e.net.delete(preview(1)[1]);
  expect(await one.get(preview(1)[0])).toBe(preview(1)[0]);
  await expect(one.get(preview(1)[1])).rejects.toThrow(preview(1)[1]);
  e.net.set(preview(1)[1], 'back');
  expect(await one.get(preview(1)[1])).toBe('back');
  const two = e.start('2', { '/': 'two' }, {}, later(2));
  e.net.delete(preview(2)[0]);
  await two.update();
  expect(await two.get('/', 'navigate')).toBe('two');
});
test('the download of a preview file stops: the version takes over after the time limit, and the next opening asks again', async () => {
  const e = env();
  const one = e.start('1', { '/': 'one' }, {}, later(1));
  await one.update();
  await one.get(preview(1)[0]);
  e.hangs.add(preview(2)[0]);
  const two = e.start('2', { '/': 'two' }, {}, later(2));
  e.timers.length = 0;
  const up = two.update();
  await Bun.sleep(5);
  expect(e.log).toEqual(['skip 1', 'claim 1']);
  expect(e.timers.map(([ms]) => ms)).toEqual([20000, 20000]);
  e.timers.forEach(([, fn]) => fn());
  await up;
  expect(e.log.slice(2)).toEqual(['skip 2', 'claim 2']);
  e.hangs.clear();
  expect(await two.get(preview(2)[0])).toBe(preview(2)[0]);
  expect(e.store.get('yarn-dye-2').has(preview(2)[0])).toBe(true);
});
test('two requests at once give one download', async () => {
  const e = env();
  const one = e.start('1', { '/': 'one' }, {}, later(1));
  await one.update();
  const [f] = preview(1);
  expect(await Promise.all([one.get(f), one.get(f), one.get(f)])).toEqual([f, f, f]);
  expect(e.asked.filter((x) => x === f)).toHaveLength(1);
});
test('an old page that asks for an old preview file still gets it after the update', async () => {
  const e = env();
  const one = e.start('1', { '/': 'one' }, {}, later(1));
  await one.update();
  await one.get(preview(1)[0]);
  const two = e.start('2', { '/': 'two' }, {}, later(2));
  preview(1).forEach((f) => e.net.delete(f));
  await two.update();
  expect(await two.get(preview(1)[1])).toBe(preview(1)[1]);
  expect([...e.store.keys()]).toEqual(['yarn-dye-1', 'yarn-dye-2']);
});
test('a full phone: the preview works with the network, and the version stays', async () => {
  const e = env();
  const one = e.start('1', { '/': 'one' }, {}, later(1));
  await one.update();
  e.full = preview(1)[0];
  expect(await one.get(preview(1)[0])).toBe(preview(1)[0]);
  expect(e.store.get('yarn-dye-1').has(preview(1)[0])).toBe(false);
  expect(await one.get('/', 'navigate')).toBe('one');
});
test('a rollback to a version from before their first look at the preview brings its preview files too', async () => {
  const e = env();
  await e.start('1', { '/': 'one' }, {}, later(1)).update();
  const two = e.start('2', { '/': 'two' }, {}, later(2));
  await two.update();
  await two.get(preview(2)[0]);
  const one = e.start('1', { '/': 'one' }, {}, later(1));
  await one.update();
  e.net.clear();
  expect(await one.get(preview(1)[1])).toBe(preview(1)[1]);
});

test('the files that only the lazy part needs, also the ones deeper in it, without the ones of the first load', () => {
  const js = { '/main.js': 'import("./c/a-1.js");import("./c/preview-1.js")', '/c/a-1.js': 'from"./both-1.js"', '/c/both-1.js': '', '/c/preview-1.js': 'from"./both-1.js";import("./deep-1.js")', '/c/deep-1.js': 'from"./preview-1.js";import"./last-1.js"', '/c/last-1.js': '', '/c/lost-1.js': '' };
  expect(laterFiles(js, '/main.js', /preview-/)).toEqual(['/c/deep-1.js', '/c/last-1.js', '/c/preview-1.js']);
  expect(laterFiles({ '/main.js': '' }, '/main.js', /preview-/)).toEqual([]);
});
test('two lazy parts that share a file name it one time', () => {
  const js = { '/main.js': 'import("./c/preview-1.js");import("./c/preview-2.js")', '/c/preview-1.js': 'from"./own-1.js"', '/c/preview-2.js': 'from"./own-1.js"', '/c/own-1.js': '' };
  expect(laterFiles(js, '/main.js', /preview-/)).toEqual(['/c/own-1.js', '/c/preview-1.js', '/c/preview-2.js']);
});
test('a name counts only as a full file name', () => {
  const js = { '/main.js': 'import("./c/preview-1.js")', '/c/preview-1.js': 'from"./zoom.js"', '/c/zoom.js': '', '/c/om.js': '' };
  expect(laterFiles(js, '/main.js', /preview-/)).toEqual(['/c/preview-1.js', '/c/zoom.js']);
});
