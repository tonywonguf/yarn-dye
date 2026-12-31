// The dye pot of the recipe card: the jar with its dyes and a check for each dye, and in the fold "more" the stock
// strength, the other ways to mix the color, the grams for one skein and the skeins to mark as dyed. The dye steps.
import { stockG, dyeG, isTrace } from '../format.js';
import { roundingName } from '../explain.js';
import { pickOfJars } from '../pick.js';
import { STEPS, bath, showDyeMethod } from '../dye-steps.js';
import { Icon, Sketch, ROLE_LABEL } from './components.jsx';
import { Chip, InfoBtn, More } from './kit.jsx';
import { Field } from './text-fields.jsx';
import { DyeJar } from './dye-jar.jsx';
import { MixPicker } from './mix-picker.jsx';
import { DeepHint, SkeinShare } from './pot-notes.jsx';
import { Swap } from './swap.jsx';
import { jarName } from './result.jsx';
import { MarkDyed } from './recipe-yarn.jsx';

// Open on the card: the jar with the grams and the checks. The rest of the pot is PotMore, in the fold "more".
export function DyePot({ r, hex, settings, onPick, checks: [inPot, setInPot] }) {
  const c = r.rec;
  const { water, acid } = bath(settings.yarnG);
  const keyOf = (jar) => `${hex} ${jar.role} ${jar.id}`;
  const lines = r.jars.lines.map((l, i) => {
    const key = keyOf(l.jar);
    const grams = stockG(l.stockG);
    const trace = isTrace(l.dyeG, c.dyeG);
    const done = !!inPot[key] && inPot[key].grams === grams;
    const body = (
      <>
        <div class="who2">
          <b class="grams num" data-testid={'stock-' + l.role}>
            {grams}
            <small> stock</small>
          </b>
          <Swap
            class="dye-what"
            on={l.jar.id}
            items={r.jars.mixes.map(({ jars }) => ({
              key: jars[i].id,
              body: (on) => (
                <>
                  <b class="dye-name">{jarName(jars[i])}</b>
                  <span class="sr-only">
                    {jars[i].brand} · {ROLE_LABEL[l.role].toLowerCase()}
                    {jars[i].fluorescent ? ' · fluorescent' : ''} ·{' '}
                    <span class="num" data-testid={on ? 'dye-g' : undefined}>
                      {dyeG(l.dyeG)} dye
                    </span>
                  </span>
                </>
              ),
            }))}
          />
          {trace && <span class="pinch">a pinch, optional</span>}
        </div>
        <button type="button" class="dye-tick" aria-pressed={done ? 'true' : 'false'} aria-label={`In the pot: ${grams} stock of ${jarName(l.jar)}`} onClick={() => setInPot({ ...inPot, [key]: done ? null : { grams, name: jarName(l.jar) } })}>
          <span class="tick-ring">{Icon.check()}</span>
        </button>
      </>
    );
    return { role: l.role, id: l.jar.id, hex: l.jar.hex, amount: l.stockG, trace, body };
  });
  // The dyes that the user checked and that are not in this mix, in words.
  const alsoIn = ({ jars }) => {
    const names = Object.keys(inPot).filter((key) => inPot[key] && key.startsWith(`${hex} `) && !jars.some((j) => keyOf(j) === key)).map((key) => inPot[key].name);
    return names.length > 0 && `Also in the pot: ${names.join(', ')}.`;
  };
  const also = r.jars.mixes.map(alsoIn);
  return (
    <Sketch class="card pot-card" seed="pot" radius="lg">
      <h2 class="sr-only">your dye pot</h2>
      {lines.length === 0 && c.channels.length === 0 && <p class="note">White yarn, no dye.</p>}
      {lines.length > 0 && <DyeJar lines={lines} />}
      {r.jars.missing.map((m) => (
        <p class="warn-text" key={m}>
          No {m} jar on your shelf. Add one for this color.
        </p>
      ))}
      {lines.length > 0 && (
        <Swap
          on={also[r.jars.at] || 'none'}
          items={[
            { key: 'none', body: null },
            ...also.filter(Boolean).map((words) => ({ key: words, body: (on) => <p class="warn-text" data-testid={on ? 'in-pot' : undefined}>{words}</p> })),
          ]}
        />
      )}
      {showDyeMethod() && (
        <div class="bath" data-testid="bath">
          <p>
            <b class="num">{water}</b> water
          </p>
          <p>
            <b class="num">{acid}</b> citric acid
          </p>
        </div>
      )}
    </Sketch>
  );
}

// In the fold "more": the stock strength and rounding, the other ways to mix, the total, the grams for one skein,
// the depth hint, and the skeins to mark as dyed.
export function PotMore({ r, hex, settings, setSettings, yarn, onDyed, onPick, explain }) {
  const c = r.rec;
  // The card keeps the mix that the user dyed with, also when a closer jar comes to the shelf later.
  const dyed = (id, n) => {
    const ok = onDyed(id, n);
    if (ok) onPick(pickOfJars(r.jars.lines.map((l) => l.jar)));
    return ok;
  };
  const set = (k) => (n) => setSettings({ ...settings, [k]: n });
  return (
    <>
      <More id="recipe-settings" label="recipe settings" sub={`${settings.stockPct}% stock · ${roundingName(settings)}`}>
        <div class="fields two">
          <Field id="stock" label="Stock" unit="%" value={settings.stockPct} onChange={set('stockPct')} explain={{ label: 'What is stock solution?', onClick: () => explain('stock', `${settings.stockPct}%`) }} />
        </div>
        <p class="note">When you mix the powder: wear a dust mask, and use the pot and spoons only for dyeing.</p>
        <div class="toggle" role="group" aria-label="Rounding">
          <Chip pressed={settings.rounding === 'notebook'} onClick={() => setSettings({ ...settings, rounding: 'notebook' })}>
            notebook
          </Chip>
          <Chip pressed={settings.rounding === 'precise'} onClick={() => setSettings({ ...settings, rounding: 'precise' })}>
            precise
          </Chip>
          <InfoBtn label="What is notebook or precise?" onClick={() => explain('rounding', roundingName(settings))} />
        </div>
      </More>
      {r.jars.lines.map(
        (l) =>
          isTrace(l.dyeG, c.dyeG) && (
            <p class="note" key={l.jar.id}>
              {jarName(l.jar)}: a pinch{' '}
              <InfoBtn label={`What is a pinch of ${jarName(l.jar)}?`} onClick={() => explain('pinch', `${jarName(l.jar)} · ${stockG(l.stockG)}`)} />
            </p>
          ),
      )}
      <MixPicker r={r} hex={hex} onPick={onPick} />
      {c.channels.length > 0 && (
        <p class="note num">
          {settings.stockPct}% stock: {stockG(c.stockG)} of stock holds {dyeG(c.dyeG)} of dye.
        </p>
      )}
      <SkeinShare jars={r.jars} yarn={yarn} settings={settings} setSettings={setSettings} />
      <DeepHint
        hex={hex}
        rec={c}
        settings={settings}
        setSettings={setSettings}
        rest={
          c.greyAdjusted && c.channels.some((x) => x.role === 'black' && !isTrace(x.dyeG, c.dyeG)) ? (
            <p class="note" data-testid="grey-note">
              Grey in this color: black keeps the full dye load, so greys still get dye.
            </p>
          ) : null
        }
      />
      <MarkDyed yarn={yarn} settings={settings} onDyed={dyed} />
    </>
  );
}

// The steps on a thread. The thread takes the color from the step where the dye goes in.
export function DyeSteps({ hex }) {
  return (
    <section class="dye-steps" aria-labelledby="steps-h">
      <h2 id="steps-h">then dye the yarn</h2>
      <ol style={`--yarn:${hex}`}>
        {STEPS.map((s, i) => (
          <li key={s.text}>
            <span class="step-n" aria-hidden="true">
              {i + 1}
            </span>
            <p>
              {s.text}
              {s.time && <span>{s.time}</span>}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
