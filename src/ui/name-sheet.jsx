// The sheet with one name field: for a bin, and for one of their colors.
import { useEffect, useRef, useState } from 'preact/hooks';
import { Sketch } from './components.jsx';
import { announce } from '../live.js';
import { Sheet } from './sheet.jsx';
import { Swap } from './swap.jsx';
import { TextInput } from './text-fields.jsx';

// A name field in a sheet: bins (40 characters) and their colors (60). `blocked(text)` stops the submit.
// warn(text): the lines under the field, each { on, items } of a Swap. The items hold the longest text that can come,
// so a line has its place before it shows, and the field and the button never move while the user types.
// children: more fields under the name (the style chips of a new bin).
export function NameSheet({ open, title, initial, cta, onClose, onDone, label = 'name', placeholder = '', fieldId = 'bin-name', maxLength = 40, warn, blocked, about, children }) {
  const [v, setV] = useState(initial || '');
  const input = useRef(null);
  const warnBox = useRef(null);
  const said = useRef('');
  useEffect(() => {
    if (!open) return undefined;
    setV(initial || '');
    said.current = '';
    const t = setTimeout(() => input.current && input.current.focus({ preventScroll: true }), 60);
    return () => clearTimeout(t);
  }, [open]);
  // The live region says a new warning one time (src/live.js), not on each key.
  useEffect(() => {
    const t = warnBox.current ? [...warnBox.current.querySelectorAll('.swap-on')].map((x) => x.textContent.trim()).join(' ').trim() : '';
    if (t && t !== said.current) announce(t);
    said.current = t;
  });
  return (
    <Sheet open={!!open} onClose={onClose} title={title} about={about} id={fieldId + '-h'} typing>
      <form
        class="name-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!v.trim() || (blocked && blocked(v))) return;
          onDone(v.trim());
        }}
      >
        <label for={fieldId} class="k muted">
          {label}
        </label>
        <Sketch class="search" seed={fieldId}>
          <TextInput id={fieldId} inputRef={input} value={v} maxLength={maxLength} placeholder={placeholder} onInput={(e) => setV(e.currentTarget.value)} autoCapitalize="words" aria-describedby={warn ? fieldId + '-warn' : undefined} />
        </Sketch>
        {warn && (
          <div id={fieldId + '-warn'} class="name-warn" ref={warnBox}>
            {warn(v).map((x, i) => (
              <Swap key={i} on={x.on} items={x.items} />
            ))}
          </div>
        )}
        {children}
        <button type="submit" class="btn primary block" disabled={!v.trim() || (blocked && blocked(v))}>
          {typeof cta === 'function' ? cta(v) : cta}
        </button>
      </form>
    </Sheet>
  );
}
