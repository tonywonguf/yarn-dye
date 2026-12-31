// Two notes under the total of the dye pot: the grams for one skein, and more dye for black and dark navy.
// Most cards show none of them.
import { DEEP_G, deepHint } from '../deep.js';
import { stockG } from '../format.js';
import { announce } from '../live.js';
import { skeinsOf } from '../skeins.js';
import { Icon, Sketch } from './components.jsx';
import { Swap } from './swap.jsx';

const and = (list) => list.flatMap((x, i) => [i === 0 ? '' : i === list.length - 1 ? ' and ' : ', ', x]);

// jars: r.jars, the mix in use and the other ones. Each mix has the same grams.
export function SkeinShare({ jars: { lines, mixes, at }, yarn, settings, setSettings }) {
  const { n, ask } = skeinsOf(settings, yarn.find((y) => y.id === settings.yarnId));
  const set = (k) => setSettings({ ...settings, skeins: k });
  if (!lines.length || (n < 2 && !ask)) return null;
  return (
    <div class="skein-share" data-testid="skein-share">
      {ask && (
        <div class="stepper" role="group" aria-label="Skeins in the pot">
          <Sketch as="button" type="button" shape="circle" seed="pminus" class="step-btn" aria-label="One skein less" disabled={n <= 1} onClick={() => set(n - 1)}>
            {Icon.minus()}
          </Sketch>
          <span class="num" aria-live="polite">
            {n} {n === 1 ? 'skein' : 'skeins'}
          </span>
          <Sketch as="button" type="button" shape="circle" seed="pplus" class="step-btn" aria-label="One skein more" onClick={() => set(n + 1)}>
            {Icon.plus()}
          </Sketch>
        </div>
      )}
      {n > 1 && (
        <Swap
          on={at}
          items={mixes.map(({ jars }, m) => ({
            key: m,
            body: (on) => (
              <p class="note num" data-testid={on ? 'each-skein' : undefined}>
                Stock for each of {n} skeins: {and(lines.map((l, i) => <b key={l.role}>{stockG(l.stockG / n)} {jars[i].name}</b>))}.
              </p>
            ),
          }))}
        />
      )}
    </div>
  );
}

// rest: what shows when there is no hint.
export function DeepHint({ hex, rec, settings, setSettings, rest }) {
  const hint = deepHint(hex, rec);
  if (!hint) return rest;
  const deeper = (e) => {
    // The button goes away with its tap, so the focus moves to the head of its fold.
    e.currentTarget.closest('.more').querySelector('.fold').focus({ preventScroll: true });
    setSettings({ ...settings, dosPct: hint.depth });
    announce(`Depth of shade ${hint.depth}%.`);
  };
  return (
    <p class="note num" data-testid="deep-hint">
      For {hint.name}, dye makers use about {DEEP_G} g of dye for 100 g of yarn, and this recipe uses {hint.has.toFixed(1)} g.{' '}
      <button type="button" class="link" onClick={deeper}>
        Set the depth to {hint.depth}%
      </button>
    </p>
  );
}
