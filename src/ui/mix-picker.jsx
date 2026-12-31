// Other ways to mix the color of a recipe card: the best match and the other mixes of their
// shelf, to pick one, and the way back to the best match.
import { useLayoutEffect, useRef } from 'preact/hooks';
import { labToRgb, toHex } from '../color.js';
import { announce } from '../live.js';
import { deSentence, deWords } from '../format.js';
import { pickOfJars } from '../pick.js';
import { Swatch, ROLE_LABEL } from './components.jsx';
import { More } from './kit.jsx';
import { jarName } from './result.jsx';
import { Swap } from './swap.jsx';

const wordsOf = (m, i) => (i === 0 ? `best match · ${deWords(m.dE)}` : m.same ? 'same result as the best match' : deWords(m.dE));
const listOf = (jars) => jars.map(jarName).join(' and ');
const roleWords = (roles) => roles.map((r) => ROLE_LABEL[r].toLowerCase()).join(' and ');

// r: useRecipe. hex: their color. onPick(pick, best): src/ui/use-mix.js.
export function MixPicker({ r, hex, onPick }) {
  const { mixes, at, gone } = r.jars;
  const box = useRef(null);
  // What the user tapped stays under their finger. Each text of the pot keeps its place on a pick, so this does nothing then.
  const held = useRef(null);
  useLayoutEffect(() => {
    const h = held.current;
    held.current = null;
    const d = h ? h.el.getBoundingClientRect().top - h.top : 0;
    if (Math.abs(d) >= 1) window.scrollBy({ top: d, behavior: 'instant' });
  });
  const pick = (i, el) => {
    held.current = { el, top: el.getBoundingClientRect().top };
    announce(`In the pot now: ${mixes[i].jars.map(jarName).join(', ')}. ${deSentence(mixes[i].dE)}`);
    onPick(pickOfJars(mixes[i].jars), i === 0);
  };
  // The button goes away with its tap, so the focus moves to the fold.
  const best = () => {
    const to = box.current.querySelector('.fold') || box.current;
    pick(0, to);
    to.focus({ preventScroll: true });
  };
  const n = mixes.length - 1;
  if (n < 1 && !gone.length) return null;
  // A jar that each of them uses is in the note, not in the rows: a row shows only what the user chooses.
  const inAll = n > 0 ? mixes[0].jars.filter((j) => mixes.every((m) => m.jars.some((b) => b.id === j.id))) : [];
  return (
    <div class="mix-pick" ref={box} tabIndex={-1}>
      {n > 0 && (
        <More
          id="other-mixes"
          label="other ways to mix this color"
          under={
            <Swap
              on={at > 0 ? 'back' : 'more'}
              items={[
                { key: 'more', body: <p class="note mix-more">{n} more from your shelf</p> },
                {
                  key: 'back',
                  body: (
                    <button type="button" class="link" onClick={best}>
                      Back to the best match
                    </button>
                  ),
                },
              ]}
            />
          }
        >
          <p class="note">
            Same grams, other jars{inAll.length > 0 && ` (each one uses ${listOf(inAll)})`}. In each sample, your color is on the left and the result on white wool is on the right.
          </p>
          <div class="mixes" role="radiogroup" aria-label="Ways to mix this color">
            {mixes.map((m, i) => (
              <label class="mix-row" key={m.jars.map((j) => j.id).join()} data-testid="mix-row">
                <input type="radio" name="mix" checked={i === at} aria-label={`${m.jars.map(jarName).join(', ')}: ${wordsOf(m, i)}`} onChange={(e) => pick(i, e.currentTarget)} />
                <span class="mix-text">
                  <span class="mix-dyes">
                    {m.jars
                      .filter((j) => !inAll.includes(j))
                      .map((j) => (
                        <span class="mix-dye" key={j.id}>
                          <span class="dye-dot" style={`background:${j.hex}`} />
                          {jarName(j)}
                        </span>
                      ))}
                  </span>
                  <span class="note">{wordsOf(m, i)}</span>
                </span>
                <Swatch hex={hex} right={toHex(labToRgb(m.lab))} size={40} seed={`mix${i}`} />
              </label>
            ))}
          </div>
        </More>
      )}
      {/* Under the rows: it goes away with a pick, and the row that the user taps stays where it is. */}
      {gone.length > 0 && (
        <p class="note" data-testid="mix-gone">
          The {roleWords(gone)} {gone.length > 1 ? 'jars' : 'jar'} that you picked {gone.length > 1 ? 'are' : 'is'} not on your shelf now. This is the best match.{' '}
          <button type="button" class="link" onClick={best}>
            Keep the best match
          </button>
        </p>
      )}
    </div>
  );
}
