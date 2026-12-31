// The picture of the preview: first a small picture in the right color, then the item that the user can turn. And the line between
// the wanted color and the mixed one.
import { useEffect, useRef, useState } from 'preact/hooks';
import PAPER from '../knit/data/paper.js';
import { linearHex } from '../knit/dye.js';
import { SIDE, boxOf, tint } from '../knit/first.js';
import { hexInLamp } from '../knit/light.js';
import { createPlayer } from '../knit/player.js';
import { meanHex } from '../knit/wish.js';
import { Icon } from './components.jsx';

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// The last pictures of this session: when the user opens the same item again, it is there at once as it was.
const KEEP = 3;
const seen = new Map(); // key -> canvas
const keyOf = (wish, el) => JSON.stringify([wish.item, wish.choice, wish.stitch10, wish.skeins, el.clientWidth, el.clientHeight]);
function remember(key, from, el) {
  const c = Object.assign(document.createElement('canvas'), { width: el.clientWidth, height: el.clientHeight });
  c.getContext('2d').drawImage(from, 0, 0, c.width, c.height);
  seen.delete(key);
  seen.set(key, c);
  if (seen.size > KEEP) seen.delete(seen.keys().next().value);
}
// Draws the first picture on el. colors: the hex of each yarn.
async function drawFirst(el, wish, colors) {
  const [w, h] = [el.clientWidth, el.clientHeight];
  const g = Object.assign(el, { width: w, height: h }).getContext('2d');
  g.fillStyle = PAPER.background;
  g.fillRect(0, 0, w, h);
  const old = seen.get(keyOf(wish, el));
  if (old) return void g.drawImage(old, 0, 0);
  const r = await fetch(`./knit/${wish.item}.webp`);
  if (!r.ok) return;
  const image = await createImageBitmap(await r.blob());
  const small = Object.assign(document.createElement('canvas'), { width: SIDE, height: SIDE * 3 });
  const s = small.getContext('2d', { willReadFrequently: true });
  s.drawImage(image, 0, 0);
  const px = tint(s.getImageData(0, 0, SIDE, SIDE * 3).data, colors.map(linearHex), linearHex(PAPER.background));
  s.putImageData(new ImageData(px, SIDE, SIDE), 0, 0);
  const { x, y, side } = boxOf(wish.item, w, h);
  g.drawImage(small, 0, 0, SIDE, SIDE, x, y, side, side);
}

// knit: the worker. wish: what to make, or null while their shelf is not read. show: { lamp, gray, compare }. player: gets the
// player. chips: the plain colors at the top, 'want' and 'mix', always with their names: the user must see which one the item has.
// onFacts: gets what is true for the item on the screen, like its gauge. onEnd: the user closed the sheet, or left the page.
export function Stage({ knit, item, wish, look, chips, second, show, player, label, wrong, onWrong, onFacts, onEnd }) {
  const first = useRef(null);
  const live = useRef(null);
  const now = useRef(null); // the wish on the screen
  const [ready, setReady] = useState(false);
  const [plain, setPlain] = useState(false); // this phone cannot turn it: the user has the first picture
  const away = useRef(false);
  useEffect(() => {
    const p = createPlayer(live.current, {
      ask: knit.ask,
      hairs: knit.hairs,
      reduced,
      on: {
        ready: () => setReady(true),
        lost: () => setReady(false),
        broken: () => (setReady(false), setPlain(true)),
        away: (yes) => (away.current = yes),
        still: (canvas) => !away.current && now.current?.plain && remember(now.current.key, canvas, live.current),
      },
    });
    if (!p) setPlain(true);
    player.current = p;
    // The sheet keeps its last content while it is closed, so the engine goes with the dialog, not with the page.
    const dialog = live.current.closest('dialog');
    let on = true;
    const end = () => {
      if (!on) return;
      on = false;
      setReady(false); // a canvas without its engine can show a broken picture
      player.current = null;
      p?.free();
      onEnd();
    };
    dialog.addEventListener('close', end);
    return () => {
      dialog.removeEventListener('close', end);
      end();
    };
  }, []);
  const text = JSON.stringify(wish);
  const mix = meanHex(look);
  useEffect(() => {
    if (!ready) drawFirst(first.current, wish || { item }, [mix, second || mix]).catch(() => {}); // offline before the first use: the paper stays
  }, [item, ready]);
  useEffect(() => {
    if (!wish || !player.current) return;
    player.current.show(wish).then((facts) => facts && onFacts(facts), onWrong);
  }, [text]);
  const { lamp, gray, compare } = show;
  if (wish) now.current = { key: live.current && keyOf(wish, live.current), plain: lamp === 'daylight' && !gray && !compare };
  useEffect(() => player.current?.set({ lamp, gray, split: compare ? 0.5 : -1 }), [lamp, gray, compare]);
  return (
    <div class="pv-stage" data-testid="pv-stage" data-ready={ready ? 'yes' : plain ? 'plain' : 'no'}>
      <canvas ref={first} class="pv-first" aria-hidden="true" />
      <canvas ref={live} class={ready ? 'pv-live on' : 'pv-live'} role="img" tabIndex={plain ? -1 : 0} aria-label={`${label}. Arrow keys turn it, plus and minus zoom.`} data-testid="pv-live" />
      {compare && !plain && <Line player={player} sides={look.sides} />}
      {chips.includes('want') && <Tag side="left" id="wanted" name={look.sides[0]} fill={bands(look, 'want', lamp)} />}
      {chips.includes('mix') && <Tag side="right" id="mixed" name={look.sides[1]} fill={bands(look, 'mix', lamp)} />}
      {(wrong || plain) && <p class="pv-says note" role="status">{wrong ? 'The preview stopped. Close it and open it again.' : 'This phone shows a picture that does not turn.'}</p>}
    </div>
  );
}

// The plain colors of the look next to each other, in this lamp.
function bands(look, which, lamp) {
  let at = 0;
  const all = look.parts.reduce((a, p) => a + p.share, 0);
  const stops = look.parts.map((p) => `${hexInLamp(lamp, p[which])} ${(at / all) * 100}% ${((at += p.share) / all) * 100}%`);
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}
const Tag = ({ side, id, name, fill }) => (
  <span class={`pv-tag ${side}`} data-testid={`pv-${id}`}>
    <i style={{ background: fill }} />
    {name}
  </span>
);

// The line that the user drags: left of it the wanted color, right of it the mixed one. It moves with their finger, without a new draw
// of the page.
function Line({ player, sides }) {
  const el = useRef(null);
  const at = useRef(0.5);
  const grab = useRef(null);
  const put = (k) => {
    at.current = Math.min(0.96, Math.max(0.04, k));
    const w = el.current.parentElement.clientWidth;
    el.current.style.transform = `translateX(${at.current * w}px)`;
    el.current.setAttribute('aria-valuenow', String(Math.round(at.current * 100)));
    player.current?.set({ split: at.current });
  };
  useEffect(() => {
    put(at.current);
    const o = new ResizeObserver(() => put(at.current));
    o.observe(el.current.parentElement);
    return () => o.disconnect();
  }, []);
  const down = (e) => {
    grab.current = { id: e.pointerId, off: at.current * el.current.parentElement.clientWidth - e.clientX };
    el.current.setPointerCapture?.(e.pointerId);
  };
  const move = (e) => grab.current?.id === e.pointerId && put((e.clientX + grab.current.off) / el.current.parentElement.clientWidth);
  const up = () => (grab.current = null);
  const key = (e) => {
    const d = { ArrowLeft: -0.05, ArrowRight: 0.05 }[e.key];
    if (!d) return;
    e.preventDefault();
    put(at.current + d);
  };
  return (
    <div ref={el} class="pv-line" role="slider" tabIndex={0} aria-label={`Line between ${sides.join(' and ')}`} aria-valuemin={4} aria-valuemax={96} aria-valuenow={50} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key} data-testid="pv-line">
      <b>{Icon.grip()}</b>
    </div>
  );
}
