// The glass jar of the dye pot: the dyes stacked by amount, with a line from each layer to its dye line.
// The jar is a drawing only: each dye line says its grams as text. The glass has one size, from recipe-card.css. The
// layers and the lines come from src/jar.js. All motion is in recipe-card.css (FEEL.md 6c).
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { LEAD, jarLayers, leadAt } from '../jar.js';
import { INK } from '../ink.js';
import { ROLES } from '../recipe.js';
import { Tint } from './tint.jsx';

const LANE = 28; // px for the lines, between the jar and the dye lines
const NECK = 24; // px from the top of the drawing to the liquid
const MIN_LAYER = 8;
const SLIDE_MS = 600; // longer than a slide (--dur-crit)

// lines: [{ role, id, hex, amount, trace, body }], in the order of the roles. id: the dye. body: the content of the dye line.
export function DyeJar({ lines }) {
  const art = useRef(null);
  const list = useRef(null);
  const [size, setSize] = useState(null);
  const slid = useRef({});
  const roles = lines.map((l) => l.role).join();
  useLayoutEffect(() => {
    const ol = list.current;
    const measure = () => {
      const next = { w: art.current.clientWidth, h: art.current.clientHeight, centers: [...ol.children].map((li) => li.offsetTop + li.offsetHeight / 2) };
      setSize((s) => (JSON.stringify(s) === JSON.stringify(next) ? s : next));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    [ol, art.current, ...ol.children].forEach((e) => ro.observe(e));
    return () => ro.disconnect();
  }, [roles]);

  // Other shares slide to their place. A new screen width, text size or font does not.
  const shares = JSON.stringify([roles, lines.map((l) => l.amount)]);
  if (slid.current.shares !== shares) slid.current = { shares, t: performance.now() };
  const still = performance.now() - slid.current.t > SLIDE_MS;

  // With another number of dyes the drawing stays as it is until the new dye lines have their places.
  const drawing = useRef(null);
  if (size && size.centers.length === lines.length) {
    const { w, h } = size;
    const right = w - LANE;
    const glass = `M3 6C9 8 8 10 8 14V${h - 14}Q8 ${h - 3} 19 ${h - 3}H${right - 11}Q${right} ${h - 3} ${right} ${h - 14}V14C${right} 10 ${right - 1} 8 ${right + 5} 6`;
    // Each role has its layer and its line, also with no dye in it, so a dye that comes or goes slides too.
    const dyes = ROLES.map((role) => lines.findIndex((l) => l.role === role)).map((i) => (i < 0 ? { id: null, amount: 0 } : { ...lines[i], y: size.centers[i] }));
    const layers = jarLayers(dyes.map((d) => d.amount), { top: NECK, bottom: h - 4, min: MIN_LAYER });
    // The liquid from its border down, with a small wave on top.
    const liquid = `M0 0C${w * 0.3} -2 ${w * 0.7} 2 ${w} 0V${h}H0Z`;
    // The dot of a dye that is not in the pot waits at the next one.
    const dotY = (i) => (dyes.slice(i).find((d) => d.id) || dyes.findLast((d) => d.id)).y;
    drawing.current = (
      <svg class={still ? 'jar-art still' : 'jar-art'} width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
        <clipPath id="dye-glass">
          <path d={glass + 'Z'} />
        </clipPath>
        <g clip-path="url(#dye-glass)">
          {layers.map((l, i) => (
            <g key={ROLES[i]} class={dyes[i].id ? 'jar-layer slides' : 'slides'} style={`transform:translateY(${l.y}px)`} data-h={l.h}>
              <Tint id={dyes[i].id} hex={dyes[i].hex} shape={(p) => <path d={liquid} {...p} />} />
            </g>
          ))}
          <path class="jar-shine" d={`M15 ${NECK + 8}V${h - 20}`} />
        </g>
        <path class="jar-glass" d={glass} stroke={INK} />
        <path class="jar-glass" d={`M3 6Q${(right + 8) / 2} 2 ${right + 5} 6`} stroke={INK} />
        {layers.map((l, i) => (
          <g key={ROLES[i]} class={dyes[i].id ? 'jar-line' : 'jar-line out'}>
            <path class="jar-lead slides" d={LEAD} style={`transform:${leadAt(right, l.at, w - 7, dotY(i))}`} />
            <g class="slides" style={`transform:translate(${w - 7}px, ${dotY(i)}px)`}>
              <Tint id={dyes[i].id} hex={dyes[i].hex} shape={(p) => <circle r="5.5" {...p} />} />
              <circle r="5.5" stroke={INK} stroke-width="1.5" />
            </g>
          </g>
        ))}
      </svg>
    );
  }
  return (
    <div class="pour">
      <div class="jar-side" ref={art} aria-hidden="true">
        {drawing.current}
      </div>
      <ol class="dye-lines" ref={list} aria-label="Dyes in the pot">
        {lines.map((l) => (
          <li class={l.trace ? 'dye-line trace' : 'dye-line'} key={l.role} data-testid="pot-line">
            {l.body}
          </li>
        ))}
      </ol>
    </div>
  );
}
