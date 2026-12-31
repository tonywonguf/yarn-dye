// The text and number fields of the app, and the text that saves by itself.
import { useEffect, useRef, useState } from 'preact/hooks';
import { parseAmount } from '../format.js';
import { Icon, Sketch } from './components.jsx';
import { announce } from '../live.js';
import { textProps } from '../textfield.js';
import { createDraft } from '../draft.js';
import { InfoBtn } from './kit.jsx';

const badAmount = (max) => (max ? `Type a number above 0, up to ${max}` : 'Type a number above 0');

// The one text field of the app (src/textfield.js): no contact autofill, a done key, no auto caps unless asked.
// `inputRef` gets the element.
export function TextInput({ inputRef, ...p }) {
  return <input ref={inputRef} {...textProps(p)} />;
}
export function TextArea({ inputRef, ...p }) {
  return <textarea ref={inputRef} {...textProps(p, true)} />;
}

// Text that is saved while the user types (src/draft.js): a moment after the last key (wait 0: not then), on blur, when
// the field goes away, and before the page goes to the background. Spread the result on a TextInput or TextArea.
export function useDraft(value, save, wait) {
  const [text, setText] = useState(null); // null: show the stored value
  const ref = useRef(null);
  const d = (ref.current ||= createDraft(save, { wait }));
  d.save = (t) => t !== value && save(t);
  const done = () => {
    d.flush();
    setText(null);
  };
  useEffect(() => {
    const hide = () => document.visibilityState === 'hidden' && d.flush();
    // Capture: before the page-leave sync in use-account.js reads the lists.
    addEventListener('pagehide', d.flush, true);
    addEventListener('visibilitychange', hide, true);
    return () => {
      removeEventListener('pagehide', d.flush, true);
      removeEventListener('visibilitychange', hide, true);
      d.flush();
    };
  }, []);
  return {
    'data-saved': '', // it is saved when the user leaves the field or the app (src/update.js)
    value: text ?? value,
    onInput: (e) => {
      setText(e.currentTarget.value);
      d.input(e.currentTarget.value);
    },
    onBlur: done,
  };
}

// Amount field: takes "1.5" or "1,5"; a bad value is flagged and the last good value stays.
// step: { by: (value, dir) => value, less, more } adds the less and more buttons (the yarn and depth of the recipe card).
export function Field({ label, unit, value, onChange, id, explain, step, max, maxLength = step ? 6 : undefined }) {
  const [text, setText] = useState(String(value));
  const [bad, setBad] = useState(false);
  useEffect(() => {
    if (parseAmount(text, max) !== value) {
      setText(String(value));
      setBad(false);
    }
  }, [value]);
  const button = (dir, name, icon) => (
    <button type="button" class="box-step" aria-label={name} disabled={step.by(value, dir) === value} onClick={() => onChange(step.by(value, dir))}>
      {icon}
    </button>
  );
  return (
    <div class={step ? 'field field--step' : 'field'}>
      <div class="field-k">
        <label for={id}>{label}</label>
        {explain && <InfoBtn label={explain.label} onClick={explain.onClick} />}
      </div>
      <Sketch class="box" seed={id}>
        {step && button(-1, step.less, Icon.minus(22))}
        <TextInput
          id={id}
          inputMode="decimal"
          class={step && text.length > 4 ? 'long' : undefined}
          maxLength={maxLength}
          data-saved="" // onChange has each good number at once
          value={text}
          style={step ? `width:${Math.max(1, text.length) + 0.5}ch` : undefined}
          aria-invalid={bad ? 'true' : undefined}
          aria-describedby={bad ? id + '-hint' : undefined}
          onInput={(e) => {
            const t = e.currentTarget.value;
            setText(t);
            const n = parseAmount(t, max);
            // One polite announcement when the value turns bad (src/live.js), not one per key.
            if (n === null && !bad) announce(badAmount(max));
            setBad(n === null);
            if (n !== null) onChange(n);
          }}
          onBlur={() => {
            if (bad) {
              setText(String(value));
              setBad(false);
            }
          }}
        />
        <span class="unit">{unit}</span>
        {step && button(1, step.more, Icon.plus(22))}
      </Sketch>
      {bad && (
        <span class="field-hint" id={id + '-hint'}>
          {badAmount(max)}
        </span>
      )}
    </div>
  );
}
