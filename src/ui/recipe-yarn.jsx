// The yarn on a recipe card: pick it from their shelf, keep their recipe for it, and mark its skeins as dyed.
import { useEffect, useState } from 'preact/hooks';
import { Btn, Icon, Sketch, ROLE_LABEL } from './components.jsx';
import { InfoBtn } from './kit.jsx';
import { Swap } from './swap.jsx';
import { samePick } from '../pick.js';
import { yarnTitle } from '../yarn.js';
import { dyeWarnings, yarnGrams, uptake } from '../yarn-view.js';
import { recipeFor, stepK, kWords, basesOf, uptakeClass, uptakeLine, K_MIN, K_MAX } from '../recipes.js';

// Recipe for their color on the yarn of this card: depth, a factor per dye line,
// the mix (jars, src/pick.js; null: the best match), one button to keep it, and a copy from another base of the same color.
export function BaseRecipe({ own, yarn, baseKey, recipes, settings, setSettings, k, setK, jars, copied, setCopied, roles, onKeep }) {
  if (!yarn.length) return null;
  const y = baseKey ? yarn.find((x) => x.id === baseKey) : null;
  if (!y) return <p class="note" data-testid="base-recipe-hint">Pick a yarn from your shelf to keep a {own.name} recipe for it.</p>;
  const title = yarnTitle(y);
  const stored = recipeFor(own.id, baseKey, recipes, settings);
  const changed = !stored.stored || stored.dos !== settings.dosPct || JSON.stringify(stored.k) !== JSON.stringify(k) || !samePick(stored.jars, jars);
  const others = basesOf(own.id, recipes, baseKey);
  const classOf = (key) => {
    const yy = yarn.find((x) => x.id === key);
    return yy ? uptakeClass(uptake(yy.fibers || [])) : null;
  };
  const copy = (id) => {
    const from = others.find((x) => x.id === id);
    if (!from) return;
    setK({ ...from.k });
    setSettings({ ...settings, dosPct: from.dos, jars: from.jars });
    setCopied(from);
  };
  const line = copied && classOf(copied.baseKey) ? uptakeLine(classOf(copied.baseKey), classOf(baseKey), title) : '';
  return (
    <Sketch class="card" seed="brecipe" radius="lg" data-testid="base-recipe">
      <h2>
        your recipe for <span class="hand-inline">{title}</span>
      </h2>
      <Swap
        class="note"
        on={copied ? 'copied' : stored.stored ? 'kept' : 'new'}
        items={[
          { key: 'new', body: 'New: the method as it is. Change a dye line, then keep it.' },
          { key: 'kept', body: `${own.name} on this yarn: depth ${stored.stored ? stored.dos : settings.dosPct}%.` },
          ...(copied ? [{ key: 'copied', body: `Copied from ${copied.base || 'another yarn'}. Keep it to use it on this yarn.` }] : []),
        ]}
      />
      {roles.map((role) => {
        const f = k[role] ?? 1;
        return (
          <div class="k-row" key={role} data-testid="k-row">
            <span class="k-role">{ROLE_LABEL[role].toLowerCase()}</span>
            <span class="note num" aria-live="polite" data-testid={'k-' + role}>
              {kWords(f) || 'as the method'}
            </span>
            <div class="stepper" role="group" aria-label={ROLE_LABEL[role]}>
              <Sketch as="button" type="button" shape="circle" seed={'kl' + role} class="step-btn" aria-label={`Less ${ROLE_LABEL[role].toLowerCase()}`} disabled={f <= K_MIN} onClick={() => setK(stepK(k, role, -1))}>
                {Icon.minus()}
              </Sketch>
              <Sketch as="button" type="button" shape="circle" seed={'km' + role} class="step-btn" aria-label={`More ${ROLE_LABEL[role].toLowerCase()}`} disabled={f >= K_MAX} onClick={() => setK(stepK(k, role, 1))}>
                {Icon.plus()}
              </Sketch>
            </div>
          </div>
        );
      })}
      {others.length > 0 && (
        <>
          <label class="k muted" for="copy-from">
            Copy the recipe from…
          </label>
          <select id="copy-from" class="role-select wide" value="" onChange={(e) => copy(e.currentTarget.value)}>
            <option value="">choose a yarn base</option>
            {others.map((o) => (
              <option value={o.id} key={o.id}>
                {o.base || 'a yarn that left the shelf'} · depth {o.dos}%
              </option>
            ))}
          </select>
        </>
      )}
      {line && (
        <p class="note" role="status" data-testid="uptake-line">
          {line}
        </p>
      )}
      <button type="button" class="btn primary block" aria-disabled={changed ? undefined : 'true'} onClick={() => changed && onKeep({ colorId: own.id, baseKey, base: title, dos: settings.dosPct, k, jars })}>
        <Swap
          as="span"
          on={changed}
          items={[
            { key: true, body: `Keep as the ${own.name} recipe for ${title}` },
            {
              key: false,
              body: (
                <>
                  {Icon.check()}
                  {`This is your ${own.name} recipe for ${title}`}
                </>
              ),
            },
          ]}
        />
      </button>
    </Sketch>
  );
}

// Yarn from their yarn shelf: fills the grams and warns about fibers.
export function YarnPick({ yarn, settings, setSettings, explain }) {
  const y = settings.yarnId ? yarn.find((x) => x.id === settings.yarnId) : null;
  const n = settings.skeins > 0 ? settings.skeins : 1;
  const pick = (id) => {
    const next = id ? yarn.find((x) => x.id === id) : null;
    if (!next) return setSettings({ ...settings, yarnId: undefined, skeins: undefined });
    setSettings({ ...settings, yarnId: id, skeins: n, yarnG: yarnGrams(next, n) ?? settings.yarnG });
  };
  const setN = (k) => {
    if (!(k > 0)) return;
    setSettings({ ...settings, skeins: k, yarnG: yarnGrams(y, k) ?? settings.yarnG });
  };
  if (!yarn.length)
    return (
      <p class="note yarn-pick-empty">
        Keep undyed yarn on your <a href="#/shelf/yarn">yarn shelf</a> to pick it here.
      </p>
    );
  return (
    <div class="yarn-pick" data-soft data-testid="yarn-pick">
      <div class="field">
        <div class="field-k">
          <label for="ypick">From my yarn shelf</label>
          <InfoBtn label="Which yarn takes acid dye?" onClick={() => explain('fiber', y && yarnTitle(y))} />
        </div>
        <select id="ypick" class="role-select wide" value={y ? y.id : ''} onChange={(e) => pick(e.currentTarget.value)}>
          <option value="">no yarn picked</option>
          {yarn.map((x) => (
            <option value={x.id} key={x.id}>
              {yarnTitle(x)} · {x.skeins} left
            </option>
          ))}
        </select>
      </div>
      {y && (
        <>
          <div class="stepper" role="group" aria-label="Skeins to dye">
            <Sketch as="button" type="button" shape="circle" seed="rminus" class="step-btn" aria-label="One skein less" disabled={n <= 1} onClick={() => setN(n - 1)}>
              {Icon.minus()}
            </Sketch>
            <span class="step-val num" data-testid="dye-skeins" aria-live="polite">
              {n}
            </span>
            <Sketch as="button" type="button" shape="circle" seed="rplus" class="step-btn" aria-label="One skein more" onClick={() => setN(n + 1)}>
              {Icon.plus()}
            </Sketch>
            <span class="note num" data-testid="yarn-grams">
              {y.g ? `${n} × ${y.g} g = ${yarnGrams(y, n)} g` : 'Add the skein weight on the yarn shelf to fill the grams.'}
            </span>
          </div>
          {n > y.skeins && <p class="note">You have {y.skeins} on the shelf.</p>}
          {dyeWarnings(y.fibers).filter((w) => w.level === 'fast').map((w) => (
            <p class="note" key={w.level} data-testid={'fiber-' + w.level}>
              {w.text}
            </p>
          ))}
        </>
      )}
    </div>
  );
}

// A fiber of their yarn that does not take the dye well. It stays open on the card, not in the fold "more".
export function FiberWarnings({ yarn, settings }) {
  const y = settings.yarnId ? yarn.find((x) => x.id === settings.yarnId) : null;
  if (!y) return null;
  return dyeWarnings(y.fibers)
    .filter((w) => w.level !== 'fast')
    .map((w) => (
      <p class="warn-text" key={w.level} data-testid={'fiber-' + w.level}>
        {w.text}
      </p>
    ));
}

// After the dye pot: the user dyed the skeins, so they leave the yarn shelf.
export function MarkDyed({ yarn, settings, onDyed }) {
  const y = settings.yarnId ? yarn.find((x) => x.id === settings.yarnId) : null;
  const n = settings.skeins > 0 ? settings.skeins : 1;
  const [dyed, setDyed] = useState(null);
  useEffect(() => setDyed(null), [settings.yarnId]);
  if (!y) return null;
  if (dyed && dyed.left === y.skeins)
    return (
      <p class="note dyed-note" role="status" data-testid="dyed-note">
        Marked {dyed.n} {dyed.n === 1 ? 'skein' : 'skeins'} as dyed. {y.skeins} left.
      </p>
    );
  return (
    <Btn type="button" seed="dyed" class="block" disabled={y.skeins <= 0} onClick={() => onDyed && onDyed(y.id, n) && setDyed({ n, left: Math.round(Math.max(0, y.skeins - n) * 100) / 100 })}>
      {y.skeins <= 0 ? 'None left on the shelf' : `Mark ${n} ${n === 1 ? 'skein' : 'skeins'} as dyed`}
    </Btn>
  );
}
