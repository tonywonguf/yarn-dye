import { useState } from 'preact/hooks';
import { EXPLAIN } from '../explain.js';
import { Sheet } from './sheet.jsx';

// One explainer sheet per screen: open(key, value) shows the plain-English text for that key.
export function useExplain() {
  const [cur, setCur] = useState(null);
  const [open, setOpen] = useState(false);
  const show = (key, value) => {
    setCur({ key, value });
    setOpen(true);
  };
  const e = cur && EXPLAIN[cur.key];
  const node = (
    <Sheet open={open} onClose={() => setOpen(false)} title={e ? e.title : ''} id="explain-h">
      {e && cur.value && <div class="explain-v num">{cur.value}</div>}
      {e && e.body.map((p, i) => <p key={i}>{p}</p>)}
    </Sheet>
  );
  return [show, node];
}

