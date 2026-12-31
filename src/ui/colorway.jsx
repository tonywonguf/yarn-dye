// Drawings of a colorway (hank, knitted swatch, mark in a sheet) and the card of a saved colorway.
// Logic and drawing math: src/colorway.js.
import { useMemo } from 'preact/hooks';
import { parseHex, rgbToLab } from '../color.js';
import { chooseMix } from '../mix.js';
import { stockG, dyeG, isTrace } from '../format.js';
import { isSolid, styleOf, hankShapes, knitShapes } from '../colorway.js';
import { Sketch, OwnMark } from './components.jsx';
import { InfoBtn, Jar } from './kit.jsx';
import { SHEET_MARK } from './sheet.jsx';
import { jarName } from './result.jsx';
import { Swap } from './swap.jsx';
import { INK } from '../ink.js';

const HANK = 'M14 43c0-20 30-30 61-30s61 10 61 30-30 30-61 30S14 63 14 43z';
let clipSeq = 0;

// The hank doodle in the colors of the colorway (the frame of the Skein doodle).
export function ColorwayHank({ cw, height = 86, detail = 1 }) {
  const id = useMemo(() => `cwc${++clipSeq}`, []);
  const h = hankShapes(cw.style, cw.parts, detail);
  return (
    <svg width="100%" height={height} viewBox="0 0 150 86" aria-hidden="true" style="filter:url(#boil)" class="cw-hank">
      <defs>
        <clipPath id={id}>
          <path d={HANK} />
        </clipPath>
      </defs>
      <g clip-path={`url(#${id})`}>
        <path d={HANK} fill={cw.parts[0].hex} />
        {h.segs.map((s, i) => (
          <path key={i} d={s.d} stroke={s.c} stroke-width={h.strandW} fill="none" />
        ))}
        {h.ticks.map((t, i) =>
          t.c ? <path key={'t' + i} d={t.d} stroke={t.c} stroke-width="2" stroke-linecap="round" fill="none" /> : <path key={'t' + i} d={t.d} stroke={INK} stroke-opacity="0.14" stroke-width="0.8" stroke-linecap="round" fill="none" />,
        )}
        {h.dots.map((d, i) => (
          <circle key={'d' + i} cx={d.x.toFixed(1)} cy={d.y.toFixed(1)} r={d.r.toFixed(2)} fill={d.c} />
        ))}
      </g>
      <path d={HANK} fill="none" stroke={INK} stroke-width="2.5" />
      <path d="M24 36c30-12 72-12 102 0M22 46c34-10 72-10 106 0M28 56c30-8 64-8 94 0" fill="none" stroke={INK} stroke-opacity="0.3" stroke-width="1.6" stroke-linecap="round" />
      <path d="M136 43c6 2 8 8 4 14" fill="none" stroke={INK} stroke-width="2" stroke-linecap="round" />
    </svg>
  );
}

// The mark of a color or a colorway in the head of a sheet (Sheet about): a ball, or a small hank for more colors.
export const colorMark = (cw) => (isSolid(cw) ? cw.parts[0].hex : <ColorwayHank cw={cw} height={SHEET_MARK} detail={0} />);

// A small knitted swatch: rows of V stitches in the colors along the yarn.
export function KnitSwatch({ cw, height = 86 }) {
  const k = knitShapes(cw.style, cw.parts);
  const W = 8;
  const H = 8;
  const w = k.cols * W;
  const hh = k.rows * H;
  return (
    <svg width="100%" height={height} viewBox={`-4 -4 ${w + 8} ${hh + 8}`} aria-hidden="true" style="filter:url(#boil)" class="cw-knit">
      <rect x="0" y="0" width={w} height={hh} rx="3" fill={cw.parts[0].hex} />
      {k.legs.map((l, i) => {
        // Row 0 is the bottom row.
        const x = l.c * W + W / 2;
        const y = (k.rows - 1 - l.r) * H + H / 2;
        return (
          <g key={i}>
            <ellipse cx={x - 1.9} cy={y} rx="2.3" ry="4.6" transform={`rotate(-28 ${x - 1.9} ${y})`} fill={l.a} stroke={INK} stroke-opacity="0.28" stroke-width="0.6" />
            <ellipse cx={x + 1.9} cy={y} rx="2.3" ry="4.6" transform={`rotate(28 ${x + 1.9} ${y})`} fill={l.b} stroke={INK} stroke-opacity="0.28" stroke-width="0.6" />
          </g>
        );
      })}
      {k.dots.map((d, i) => (
        <circle key={'d' + i} cx={d.x.toFixed(1)} cy={d.y.toFixed(1)} r={(d.r * 0.8).toFixed(2)} fill={d.c} />
      ))}
      <rect x="0" y="0" width={w} height={hh} rx="3" fill="none" stroke={INK} stroke-width="2.2" />
    </svg>
  );
}

// The preview: how it looks in the hank and knitted up.
export function ColorwaySwatch({ cw }) {
  return (
    <div class="cw-preview" role="img" aria-label={`${styleOf(cw.style).name}: ${cw.parts.map((p) => p.hex).join(', ')}`} data-testid="cw-preview" data-style={cw.style}>
      <figure>
        <ColorwayHank cw={cw} height={96} />
        <figcaption>in the hank</figcaption>
      </figure>
      <figure>
        <KnitSwatch cw={cw} height={96} />
        <figcaption>knitted</figcaption>
      </figure>
    </div>
  );
}

const partName = (cw, i) => (cw.style === 'speckled' ? (i === 0 ? 'base' : `speckle ${i}`) : `color ${i + 1}`);

// The colorway of a saved color, from the time before bins had styles. It shows the colors and the dye of each part.
// plans (src/partplans.js): per part the shown hex, their linked color and the dye recipe.
export function ColorwayCard({ cw, plans, settings, shelf, explain }) {
  const recs = useMemo(
    () => plans.map((r) => ({ ...r, jars: chooseMix(r.rec, rgbToLab(parseHex(r.part.hex)), shelf, r.pick) })),
    [plans, cw, settings.yarnG, settings.stockPct, settings.rounding, shelf],
  );
  const st = styleOf(cw.style);
  const many = cw.parts.length > 1;
  return (
    <Sketch class="card cw-card" seed="cw" radius="lg" data-testid="colorway">
      <div class="cw-head">
        <h2>colorway</h2>
        <span class="note" data-testid="cw-style-name">{st.name}</span>
        <InfoBtn label="What are colorway styles?" onClick={() => explain('colorway', st.name)} />
      </div>
      <ColorwaySwatch cw={cw} />
      <p class="note" data-testid="cw-readonly">Made before bins had styles. To change it, make a bin with a style.</p>
      <ol class="cw-parts" aria-label="Colors in this colorway">
        {recs.map((r, i) => {
          const p = r.part;
          const own = r.color;
          const name = own ? own.name : partName(cw, i); // a linked part is called by their name
          const total = r.jars.lines.reduce((a, l) => a + l.dyeG, 0);
          return (
            <li class="cw-part" key={p.id} data-part={p.id} data-testid="cw-part">
              <div class="cw-row">
                <span class="cw-dot" style={`background:${p.hex}`} aria-hidden="true" />
                <div class="cw-name">
                  <span class={own ? 'hand cw-own' : 'k muted'} data-testid="cw-label">
                    {own && <OwnMark hex={p.hex} size={16} />}
                    {name}
                  </span>
                </div>
              </div>
              <div class="cw-dyes" data-testid="cw-dyes">
                <p class="note num" data-testid="cw-grams">
                  {many ? `${p.share}% of the yarn: ${fmtG(r.yarnG)}` : `the whole skein: ${fmtG(r.yarnG)}`}
                  {` at ${p.dos}% depth`}
                </p>
                {r.rec.channels.length === 0 && <p class="note">White, no dye.</p>}
                {r.jars.lines.map((l, n) => (
                  <div class={`cw-dye${isTrace(l.dyeG, total) ? ' trace' : ''}`} key={l.role} data-testid="cw-dye">
                    <Jar hex={l.jar.hex} size={22} />
                    <Swap as="span" class="cw-jar" on={l.jar.id} items={r.jars.mixes.map(({ jars }) => ({ key: jars[n].id, body: jarName(jars[n]) }))} />
                    <span class="cw-amt">
                      <b class="num">{stockG(l.stockG)} stock</b>
                      <span class="num muted">{dyeG(l.dyeG)} dye</span>
                    </span>
                  </div>
                ))}
                {r.jars.missing.map((m) => (
                  <p class="warn-text" key={m}>
                    No {m} jar on your shelf.
                  </p>
                ))}
              </div>
            </li>
          );
        })}
      </ol>
    </Sketch>
  );
}
const fmtG = (g) => `${Math.round(g * 10) / 10} g`;
