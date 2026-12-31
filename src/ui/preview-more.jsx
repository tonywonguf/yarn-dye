// The closed part of the preview: where the light comes from, a gray background, buttons that turn the item for them who does
// not drag, and what the item is: its size, its gauge and a second color.
import { TURN } from '../knit/light.js';
import { hexOf } from '../owncolor.js';
import { Chip, More } from './kit.jsx';
import { Field } from './text-fields.jsx';

const MOVES = [['ArrowLeft', 'turn left'], ['ArrowRight', 'turn right'], ['ArrowUp', 'tilt up'], ['ArrowDown', 'tilt down'], ['+', 'closer'], ['-', 'farther'], ['Home', 'start view']];
const [LEAST, MOST] = [4, 60]; // stitches in 10 cm
const stepGauge = (n, d) => Math.min(MOST, Math.max(LEAST, Math.round(n) + d));

const Group = ({ label, children }) => (
  <div class="pv-group" role="group" aria-label={label}>
    <span class="k muted" aria-hidden="true">{label}</span>
    <div class="chips">{children}</div>
  </div>
);

// per10: the stitches in 10 cm of the item on the screen. others: the other mixes of their shelf, rival: the one next to theirs.
export function PreviewMore({ player, item, choice = {}, onChoice, gray, onGray, per10, onGauge, second, onSecond, colors, others, rival, onRival }) {
  const mine = colors.filter((c) => !c.gone);
  return (
    <More id="pv-more" label="more" sub="light, gauge, size, turn" class="pv">
      <label class="pv-group">
        <span class="k muted">light from the side</span>
        <input type="range" min={TURN.from} max={TURN.to} step="0.02" defaultValue={TURN.start} onInput={(e) => player.current?.set({ turn: Number(e.currentTarget.value) })} data-testid="pv-side" />
      </label>
      {others.length > 0 && (
        <label class="pv-group">
          <span class="k muted">compare your mix with</span>
          <select class="role-select wide" value={rival} onChange={(e) => onRival(e.currentTarget.value)} data-testid="pv-rival">
            <option value="">the color you want</option>
            <optgroup label="other mixes from your shelf">
              {others.map((o) => <option key={o.id} value={o.id}>with {o.name}</option>)}
            </optgroup>
          </select>
        </label>
      )}
      <Group label="background">
        <Chip pressed={!gray} onClick={() => onGray(false)}>paper</Chip>
        <Chip pressed={gray} onClick={() => onGray(true)}>neutral gray</Chip>
      </Group>
      <Group label="turn and zoom">
        {MOVES.map(([key, name]) => (
          <Chip key={key} onClick={() => player.current?.key(key)}>{name}</Chip>
        ))}
      </Group>
      {Object.entries(item?.options || {}).map(([id, o]) => (
        <Group label={o.label} key={id}>
          {o.list.map((x) => (
            <Chip key={x} pressed={(choice[id] ?? o.start) === x} onClick={() => onChoice({ [id]: x })}>
              {o.unit ? `${x} ${o.unit}` : o.names?.[x] || String(x)}
            </Chip>
          ))}
        </Group>
      ))}
      {item?.slots.length > 1 && mine.length > 0 && (
        <label class="pv-group">
          <span class="k muted">{item.slots[1]}</span>
          <select class="role-select wide" value={second} onChange={(e) => onSecond(e.currentTarget.value)} data-testid="pv-second">
            <option value="">the same color</option>
            {mine.map((c) => <option key={c.id} value={hexOf(c)}>{c.name}</option>)}
          </select>
        </label>
      )}
      {per10 && <Field id="pv-gauge" label="Your gauge" unit="stitches in 10 cm" value={per10} onChange={(n) => onGauge(Math.min(MOST, Math.max(LEAST, n)))} step={{ by: stepGauge, less: 'Fewer stitches in 10 cm', more: 'More stitches in 10 cm' }} />}
    </More>
  );
}
