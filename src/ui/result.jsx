// The result sheet on the camera screen and the recipe math it shares with the recipe card.
// Kept apart from screens.jsx so the camera screen loads without the other screens.
import { useMemo, useRef } from 'preact/hooks';
import { describe, parseHex, rgbToLab, toHex, labToRgb } from '../color.js';
import { nearestName } from '../named.js';
import { recipe } from '../recipe.js';
import { stockG } from '../format.js';
import { CLOSEST, chooseJars, chooseMix } from '../mix.js';
import { Sketch, Swatch, ROLE_SHORT, OwnMark, Icon } from './components.jsx';
import { ownLine, nearLine, autoLink, lightOf } from '../match.js';
import { hexOf } from '../owncolor.js';

export const jarName = (j) => `${j.number ? j.number + ' ' : ''}${j.name}`;

// jars and predicted are the mix in use: the best match, or the pick in settings.jars (src/pick.js).
export function useRecipe(hex, settings, shelf) {
  // Picks that are not among the closest mixes. They stay in the list for as long as the recipe is the same.
  const far = useRef({});
  const same = JSON.stringify([hex, settings.yarnG, settings.dosPct, settings.stockPct, settings.rounding, settings.k]);
  return useMemo(() => {
    const rgb = parseHex(hex);
    const lab = rgbToLab(rgb);
    const rec = recipe(rgb, settings);
    if (far.current.same !== same || far.current.shelf !== shelf) far.current = { same, shelf, picks: [] };
    const { picks } = far.current;
    const jars = chooseMix(rec, lab, shelf, settings.jars, picks);
    if (jars.at >= CLOSEST + picks.length) picks.push(settings.jars);
    const predicted = toHex(labToRgb(jars.predictedLab));
    return { rgb, lab, rec, jars, predicted, info: describe(rgb), name: nearestName(rgb) };
  }, [same, shelf, JSON.stringify(settings.jars)]);
}

// The mix line of a hex without the hook (add to bin of a color with no journal entry).
export function mixOfHex(hex, settings, shelf) {
  const rgb = parseHex(hex);
  return mixSummary({ jars: chooseJars(recipe(rgb, settings), rgbToLab(rgb), shelf) });
}
// One line of amounts: the lines of a pot, or the channels of a recipe.
export const mixLine = (lines) => lines.map((l) => `${ROLE_SHORT[l.role]} ${stockG(l.stockG)}`).join(' · ') || 'no dye';
export const mixSummary = (r) => mixLine(r.jars.lines);

export function ResultSheet({ color, settings, shelf, match = null, link = null, onLink, onName }) {
  const r = useRecipe(color.hex, settings, shelf);
  // Color: a pick the user just named, or tier own. Below high light the link is a chip.
  const conf = (color.conf && color.conf.level) || 'typed';
  const own = match && match.tier === 'own' ? match.color : null;
  const sure = own && autoLink(conf);
  const named = own && (sure || color.namedId === own.id);
  const nameLine = own ? ownLine(own.name, conf) : null;
  return (
    <section class="sheet" aria-label="Sampled color">
      <div class="who">
        <Swatch hex={color.hex} seed={color.hex} />
        <div class="meta">
          <span class="name-row">
            {own ? <OwnMark hex={hexOf(own)} /> : null}
            {onName ? (
              <button type="button" class="name name-btn" onClick={() => onName(named ? own : null)} aria-label={named ? `${own.name}. Rename this color` : `${r.name.name}. Name this color`} data-testid="name-btn">
                {named ? own.name : r.name.name}
                {Icon.quill()}
              </button>
            ) : (
              <span class="name">{r.name.name}</span>
            )}
          </span>
          {own && !named && <span class="own-line" data-testid="own-line">{nameLine}</span>}
          {!own && match && match.tier === 'near' && (
            <a class="own-line" href={`#/color/${match.color.id}`} data-testid="near-line">
              {nearLine(match, r.lab)}
            </a>
          )}
          <span class="hex-line">
            <span class="sr-only hex num" data-testid="hex">{color.hex}</span>
            {color.conf && (
              <span class={color.conf.level === 'high' ? 'conf sr-only num' : `conf ${color.conf.level} num`} style="font-size:var(--t-xs);font-weight:800" data-testid="conf">
                {color.conf.label}
              </span>
            )}
          </span>
        </div>
      </div>
      {own && !named && (
        <Sketch as="button" type="button" shape="pill" seed="own-chip" class="chip own-chip" aria-pressed={link ? 'true' : 'false'} onClick={() => onLink(link ? null : own.id)} data-testid="own-chip">
          {lightOf(conf) === 'likely' ? `It is my ${own.name}` : `Yes, it is my ${own.name}`}
        </Sketch>
      )}
      <div class="result-actions" data-testid="result-actions">
        <a class="btn primary big block" href={`#/recipe/${color.hex.slice(1)}`}>
          Get the recipe
        </a>
      </div>
    </section>
  );
}
