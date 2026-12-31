// The page asks the worker of the yarn preview, and each question gets its own answer (src/knit/client.js).
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { createClient } from '../src/knit/client.js';

const real = ['Worker', 'document'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
let worker;
beforeEach(() => {
  globalThis.Worker = class {
    constructor(url, opts) {
      Object.assign(this, { url, opts, sent: [], stopped: false });
      worker = this;
    }
    postMessage(m) { this.sent.push(m); }
    terminate() { this.stopped = true; }
    say(data) { this.onmessage({ data }); }
  };
});
afterAll(() => real.forEach(([k, was]) => (was ? Object.defineProperty(globalThis, k, was) : delete globalThis[k])));

test('it starts the worker that the build made, next to the page', () => {
  globalThis.document = { baseURI: 'https://x.test/a/' };
  const c = createClient();
  expect([String(worker.url), worker.opts]).toEqual(['https://x.test/a/knit-worker.js', { type: 'module' }]);
  c.free();
  expect(worker.stopped).toBe(true);
});
test('answers come by their number, also in another order', async () => {
  const c = createClient('w.js');
  const [a, b] = [c.ask({ item: 'beanie' }, ['rib']), c.menu([{ id: 'y1' }])];
  expect(worker.sent).toEqual([{ n: 1, wish: { item: 'beanie' }, have: ['rib'] }, { n: 2, shelf: [{ id: 'y1' }] }]);
  worker.say({ n: 2, made: 'list' });
  worker.say({ n: 1, made: 'hat' });
  expect(await Promise.all([a, b])).toEqual(['hat', 'list']);
});
test('the hairs come by themselves, without a question', async () => {
  const c = createClient('w.js');
  expect(worker.sent).toEqual([]);
  worker.say({ n: 0, made: { fiber: 1, fuzz: 2 } });
  expect(await c.hairs).toEqual({ fiber: 1, fuzz: 2 });
});
test('what is wrong with one question is an error for that one only', async () => {
  const c = createClient('w.js');
  const [bad, good] = [c.ask({}), c.ask({})];
  worker.say({ n: 1, wrong: 'no stitch "lost"' });
  await expect(bad).rejects.toThrow('no stitch "lost"');
  worker.say({ n: 2, made: 5 });
  expect(await good).toBe(5);
  expect(() => worker.say({ n: 9, made: 1 })).not.toThrow(); // nobody waits for it
  expect(() => worker.say({ n: 9, wrong: 'x' })).not.toThrow();
});
test('a worker that stops: an error to all who wait and to each later question, and the page can see it', async () => {
  const c = createClient('w.js');
  expect(c.stopped()).toBe(false);
  const all = [c.hairs, c.ask({}), c.menu([])];
  worker.onerror({ message: 'out of memory' });
  for (const p of all) await expect(p).rejects.toThrow('out of memory');
  expect(c.stopped()).toBe(true);
  await expect(c.menu([])).rejects.toThrow('out of memory');
  expect(worker.sent.length).toBe(2); // nobody asks a worker that is gone
  c.free();
  expect(worker.stopped).toBe(true);
  const other = createClient('w.js');
  const p = other.ask({});
  worker.onerror({}); // a file that did not come has no words
  await expect(p).rejects.toThrow('the worker stopped');
});
test('a phone that cannot start a worker: each question gets the error, and nothing throws', async () => {
  globalThis.Worker = class {
    constructor() {
      throw new Error('no workers here');
    }
  };
  const c = createClient('w.js');
  expect(c.stopped()).toBe(true);
  for (const p of [c.hairs, c.ask({}), c.menu([])]) await expect(p).rejects.toThrow('no workers here');
  expect(() => c.free()).not.toThrow();
});
