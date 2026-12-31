// The safe moment for a new version of the app (src/update.js).
import { beforeEach, describe, expect, test } from 'bun:test';
import { calm, createChooser, createUpdater, held, holdWhen, photoHeld, track, unsaved, versionOf } from '../src/update.js';
import { ROUTES } from '../src/route.js';

describe('versionOf', () => {
  const page = (meta) => `<head>${meta}</head><body><div id="app"></div></body>`;
  test('the version of a build, and none for a build from before the change', () => {
    expect(versionOf(page('<meta name="version" content="1881a7fbd782">'))).toBe('1881a7fbd782');
    expect(versionOf(page('<title>x</title>'))).toBe('');
  });
  test('another page (a hotel network, an error page) has no version at all', () => {
    expect(versionOf('<title>Sign in to the network</title>')).toBe(null);
    expect(versionOf('')).toBe(null);
  });
});

test('only screens that keep nothing in memory are calm: never the recipe card and the forms', () => {
  expect(ROUTES.filter((name) => calm({ name }))).toEqual(['camera', 'journal', 'color', 'shelf', 'profile', 'guide']);
  expect(calm({ name: 'a-new-screen' })).toBe(false);
});

describe('unsaved', () => {
  // A field with the parents that closest() finds.
  const field = (value, ...parents) => ({ value, closest: (sel) => sel.split(', ').find((x) => parents.includes(x)) || null });
  const other = field('');
  test('text that is only in the field, or a field that the user is in', () => {
    expect(unsaved(field('#FF6F'), other)).toBe(true);
    const empty = field('');
    expect(unsaved(empty, empty)).toBe(true);
    const note = field('two dips', '[data-saved]');
    expect(unsaved(note, note)).toBe(true);
  });
  test('no text, text that saves by itself, and a sheet that is closed', () => {
    expect(unsaved(field(''), other)).toBe(false);
    expect(unsaved(field('two dips', '[data-saved]'), other)).toBe(false);
    expect(unsaved(field('Sea Glass', 'dialog'), other)).toBe(false);
  });
});

describe('the file chooser', () => {
  test('it holds until the browser says that it closed', () => {
    const c = createChooser(() => 0);
    expect(c.on()).toBe(false);
    c.open();
    expect(c.on()).toBe(true);
    c.close();
    expect(c.on()).toBe(false);
  });
  test('with no word from the browser, a touch of the page ends it, but not a double tap', () => {
    let t = 0;
    const c = createChooser(() => t);
    c.touch();
    expect(c.on()).toBe(false);
    c.open(); // at 0, which is a time as each other
    t = 1000;
    c.touch();
    expect(c.on()).toBe(true);
    t = 1001;
    expect(c.on()).toBe(true);
    c.touch();
    expect(c.on()).toBe(false);
    c.open();
    c.touch();
    expect(c.on()).toBe(true);
  });
});

describe('held', () => {
  test('a job holds until it ends, also when it fails', async () => {
    let ok, no;
    const a = track(new Promise((r) => (ok = r)));
    const b = track(new Promise((_, r) => (no = r)));
    expect(held()).toBe(true);
    ok(7);
    expect(await a).toBe(7);
    expect(held()).toBe(true);
    no(new Error('x'));
    await expect(b).rejects.toThrow('x');
    await Promise.resolve();
    expect(held()).toBe(false);
  });
  test('a part holds while it says so', () => {
    let mine = false;
    const off = holdWhen(() => mine);
    const off2 = holdWhen(() => false);
    expect(held()).toBe(false);
    mine = true;
    expect(held()).toBe(true);
    off();
    expect(held()).toBe(false);
    off2();
  });
  test('a photo holds while the camera screen is open, and for one hour after it', () => {
    const canvas = {};
    expect(photoHeld({ canvas: null, open: true, left: 0 }, 5)).toBe(false);
    expect(photoHeld({ canvas, open: true, left: 0 }, 9e9)).toBe(true);
    expect(photoHeld({ canvas, open: false, left: 1000 }, 1000 + 3599999)).toBe(true);
    expect(photoHeld({ canvas, open: false, left: 1000 }, 1000 + 3600000)).toBe(false);
    expect(photoHeld({ canvas, open: false, left: Date.now() })).toBe(true);
  });
});

describe('createUpdater', () => {
  let s;
  beforeEach(() => {
    s = { t: 1000, next: 'b', busy: false, loads: 0, asked: 0, checks: 0, pauses: 0, mem: null };
    // A page. Each load gives a new one.
    s.page = () => (s.up = createUpdater({
      version: 'a',
      next: async () => (s.asked++, s.during && s.during(), s.next),
      ask: async () => (s.checks++, s.server && s.server()),
      load: () => s.loads++,
      busy: () => s.busy,
      tried: { get: () => s.mem, set: (x) => !s.full && !!(s.mem = x) },
      now: () => s.t,
      pause: async () => (s.pauses++, s.waited && s.waited()),
    }));
    s.page();
  });

  test('back to the front: another version loads at once', async () => {
    expect(await s.up.front()).toBe(true);
    expect([s.loads, s.mem]).toEqual([1, { v: 'b', at: 1000 }]);
  });
  test('the same version, or no answer: nothing', async () => {
    for (const v of ['a', null]) {
      s.next = v;
      expect(await s.up.front()).toBe(false);
    }
    expect([s.loads, s.mem]).toEqual([0, null]);
  });
  test('an older build without a version is another build too', async () => {
    s.next = '';
    expect(await s.up.front()).toBe(true);
  });
  test('before the app says that it is in front, nothing loads', async () => {
    expect(await s.up.look()).toBe(false);
    expect(s.asked).toBe(0);
  });
  test('the new version comes in the first 5 seconds, not later', async () => {
    s.next = 'a';
    await s.up.front();
    s.next = 'b';
    s.t += 5001;
    expect(await s.up.look()).toBe(false);
    s.t -= 1;
    expect(await s.up.look()).toBe(true);
  });
  test('the user touched the screen: it waits for the next return', async () => {
    s.next = 'a';
    await s.up.front();
    s.up.touch();
    s.next = 'b';
    expect(await s.up.look()).toBe(false);
    expect(await s.up.front()).toBe(true);
  });
  test('something of theirs is only in memory: it waits for the next return', async () => {
    s.busy = true;
    expect(await s.up.front()).toBe(false);
    expect([s.loads, s.asked]).toEqual([0, 0]);
    s.busy = false;
    expect(await s.up.front()).toBe(true);
  });
  test('the user touches the screen, or opens something, while the page looks in the cache', async () => {
    for (const during of [() => s.up.touch(), () => (s.busy = true), () => (s.t += 6000)]) {
      s.busy = false;
      s.during = during;
      expect(await s.up.front()).toBe(false);
    }
    expect(s.loads).toBe(0);
  });
  test('no loop: the same version loads one time in a minute, another one at once', async () => {
    await s.up.front();
    s.t += 59999;
    expect(await s.page().front()).toBe(false);
    s.next = 'c';
    expect(await s.page().front()).toBe(true);
    s.next = 'b';
    expect(await s.page().front()).toBe(true); // a rollback to a version that this phone had before
    s.t += 60000;
    expect(await s.page().front()).toBe(true);
    expect(s.loads).toBe(4);
  });
  test('the browser does not keep the guard against a loop: no reload', async () => {
    s.full = true;
    expect(await s.up.front()).toBe(false);
    expect([s.loads, s.checks]).toEqual([0, 1]);
  });
  test('the version is in the cache already: it loads, and the page does not ask when it goes away', async () => {
    expect(await s.up.front()).toBe(true);
    s.next = 'c';
    s.t += 59999;
    expect([await s.up.front(), await s.up.check(() => s.checks++)]).toEqual([false, false]);
    expect([s.loads, s.checks]).toEqual([1, 0]);
    s.t += 1; // that load failed, so it can go on
    expect(await s.up.front()).toBe(true);
  });
  test('the server has it: the page asks, and looks again when the check ends', async () => {
    s.next = 'a';
    s.server = () => (s.next = 'b');
    expect(await s.up.front()).toBe(true);
    expect([s.checks, s.asked]).toEqual([1, 2]);
  });
  test('no load while a check runs, also when another one ended', async () => {
    s.next = 'a';
    await s.up.front();
    s.next = 'b';
    const ends = [];
    const jobs = [0, 1].map(() => s.up.check(() => new Promise((_, no) => ends.push(no))));
    expect([await s.up.look(), s.loads]).toEqual([false, 0]);
    ends[0](new Error('offline'));
    expect([await jobs[0], s.loads]).toEqual([false, 0]);
    ends[1](new Error('offline'));
    expect([await jobs[1], s.loads]).toEqual([true, 1]);
  });

  describe('a part of the app did not load', () => {
    const none = () => false;
    test('there is another version: it loads at once, also when the user touched the screen long ago', async () => {
      s.up.touch();
      expect(await s.up.mend(async () => 'b', none)).toBe(true);
      expect([s.loads, s.mem, s.pauses]).toEqual([1, { v: 'b', at: 1000 }, 0]);
      expect(await s.up.mend(async () => 'c', none)).toBe(false); // the page goes away already
      expect(s.loads).toBe(1);
    });
    test('the same version, or no answer: the message comes', async () => {
      expect([await s.up.mend(async () => 'a', none), await s.up.mend(async () => null, none), s.loads]).toEqual([false, false, 0]);
    });
    test('the new version does not load the part either: no loop', async () => {
      s.mem = { v: 'b', at: 1000 };
      s.t += 59999;
      expect(await s.up.mend(async () => 'b', none)).toBe(false);
      s.t += 1;
      expect(await s.up.mend(async () => 'b', none)).toBe(true);
    });
    test('something of theirs is only in memory, before or during the look: the page stays', async () => {
      let asked = 0;
      let mine = true;
      expect(await s.up.mend(async () => (asked++, 'b'), () => mine)).toBe(false);
      expect(asked).toBe(0);
      mine = false;
      expect(await s.up.mend(async () => ((mine = true), 'b'), () => mine)).toBe(false);
      expect(s.loads).toBe(0);
    });
    test('it waits for a check that runs, at most 30 times', async () => {
      let end;
      s.next = 'a';
      const job = s.up.check(() => new Promise((r) => (end = r)));
      expect(await s.up.mend(async () => 'b', none)).toBe(false);
      expect([s.pauses, s.loads]).toEqual([30, 0]);
      s.waited = () => s.pauses === 33 && (end(), job);
      expect(await s.up.mend(async () => 'b', none)).toBe(true);
      expect([s.pauses, s.loads]).toEqual([33, 1]);
    });
    test('without another clock it waits 0.1 s each time', async () => {
      const up = createUpdater({ version: 'a', next: async () => 'a', ask: async () => {}, load: () => s.loads++, busy: none, tried: { get: () => null, set: () => true } });
      const from = performance.now();
      up.check(() => new Promise((r) => setTimeout(r, 150)));
      expect(await up.mend(async () => 'b', none)).toBe(true);
      expect(performance.now() - from).toBeGreaterThan(149);
      expect(performance.now() - from).toBeLessThan(1000);
    });
  });
});
