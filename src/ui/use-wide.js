// True on a wide screen (the desktop layout of DESIGN.md, 900 px and up), for a control that moves to another place there.
import { useEffect, useState } from 'preact/hooks';

const WIDE = '(min-width: 900px)';

export function useWide() {
  const [wide, setWide] = useState(() => matchMedia(WIDE).matches);
  useEffect(() => {
    const m = matchMedia(WIDE);
    const on = () => setWide(m.matches);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}
