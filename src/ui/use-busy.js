// One job at a time for a button that waits for the server or a file.
import { useEffect, useRef, useState } from 'preact/hooks';
import { track } from '../update.js';

const TWICE = 500; // ms: a second tap in this time is a double tap, also when a short job is done already

// busy: the name of the job that runs, or ''. run(name, job): start the job, or do nothing while one runs.
// Put aria-busy={busyOf(busy, name)} on the button, so VoiceOver says that it waits.
export function useBusy() {
  const [busy, setBusy] = useState('');
  const on = useRef(false);
  const run = async (name, job) => {
    if (on.current) return;
    on.current = true;
    const twice = new Promise((r) => setTimeout(r, TWICE));
    setBusy(name);
    try {
      await track(Promise.resolve(job()));
    } finally {
      setBusy('');
      twice.then(() => (on.current = false));
    }
  };
  return [busy, run];
}
export const busyOf = (busy, name) => (busy === name ? 'true' : undefined);

// The value of `busy` once it holds for LATE ms, else ''. Words such as "Opening the camera…" do not flash on a fast answer.
const LATE = 300;
export function useLate(busy) {
  const [late, setLate] = useState('');
  useEffect(() => {
    if (!busy) return setLate('');
    const t = setTimeout(() => setLate(busy), LATE);
    return () => clearTimeout(t);
  }, [busy]);
  return late;
}
