// The one message at the bottom of the screen, and the "Not saved" message that no other one can hide.
import { useRef, useState } from 'preact/hooks';
import { tipWaits } from '../toast.js';

export function useMessages(exportZip) {
  const [toast, setToastState] = useState(null);
  // A message. After "Not saved" no other message shows for a moment: a "Saved" would be wrong.
  const fullAt = useRef(-Infinity);
  const toldFull = useRef(false);
  const shown = useRef(null);
  shown.current = toast;
  const setToast = (t) => {
    if (tipWaits(t, shown.current)) return void setTimeout(() => setToast(t), 3000);
    if (!t || performance.now() - fullAt.current > 1000) setToastState(t);
  };
  // The phone could not store a change. It stays on the screen, and the export still has it.
  function notSaved(local) {
    if (!local && toldFull.current) return;
    toldFull.current = true;
    fullAt.current = performance.now();
    setToastState({ text: 'Not saved: this app has no more room on this phone. Export your journal to keep a copy.', action: { label: 'Export', run: () => exportZip() }, ms: 12000 });
  }
  return { toast, setToast, notSaved };
}
