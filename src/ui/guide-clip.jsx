// The clip of a how-to card: a short loop recorded from the real app (scripts/record-guide.mjs).
import { useEffect, useRef, useState } from 'preact/hooks';
import { Sketch } from './components.jsx';

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
// Save-Data exists only in Chromium browsers.
const saveData = () => typeof navigator !== 'undefined' && Boolean(navigator.connection && navigator.connection.saveData);

// A short loop recorded from the real app. Lazy: the sources are set only when it comes near the screen.
// It plays muted while on the screen. Every clip has a play and pause button; with reduced motion or Save-Data it
// waits for a tap. Offline, the still frame stays. The service worker does not touch clips.
export function Clip({ name, alt }) {
  const box = useRef(null);
  const vid = useRef(null);
  const [near, setNear] = useState(false);
  const [seen, setSeen] = useState(false);
  // auto: plays by itself when seen; 'on' / 'off': their choice wins.
  const [want, setWant] = useState(() => (reducedMotion() || saveData() ? 'off' : 'auto'));
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const loaded = useRef(false);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const near = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setNear(true), { rootMargin: '200px 0px' });
    const seenIo = new IntersectionObserver((es) => setSeen(es.some((e) => e.isIntersecting)), { threshold: 0.4 });
    near.observe(el);
    seenIo.observe(el);
    return () => {
      near.disconnect();
      seenIo.disconnect();
    };
  }, []);
  const go = want === 'on' || (want === 'auto' && seen);
  const active = near && (want !== 'off' || loaded.current);
  useEffect(() => {
    const v = vid.current;
    if (!v || !active) return;
    if (!loaded.current) {
      loaded.current = true;
      v.load();
    }
    if (go && !failed) {
      const p = v.play();
      if (p && p.catch)
        p.catch(() => {
          setFailed(true);
          setWant('off');
        });
    } else if (!v.paused) v.pause();
  }, [active, go, failed]);
  const toggle = () => {
    setFailed(false);
    setNear(true);
    setWant(playing ? 'off' : 'on');
  };
  return (
    <figure class="g-clip" ref={box}>
      <Sketch class="g-clip-frame" seed={'g-frame-' + name} radius="lg">
      <video
        ref={vid}
        muted
        loop
        playsInline
        preload="none"
        loading="lazy"
        poster={`/guide/${name}.webp`}
        width="390"
        height="844"
        aria-label={alt}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onError={() => setFailed(true)}
        data-testid={'clip-' + name}
      >
        {active && <source src={`/guide/${name}.webm`} type="video/webm; codecs=vp9" />}
        {active && <source src={`/guide/${name}.mp4`} type="video/mp4" />}
      </video>
      </Sketch>
      <figcaption class="g-clip-bar">
        <Sketch as="button" type="button" shape="pill" seed={'g-play-' + name} class="chip g-play" onClick={toggle} aria-label={playing ? 'Pause the clip' : 'Play the clip'} data-testid={'play-' + name}>
          {playing ? <PauseMark /> : <PlayMark />} {playing ? 'pause' : 'play'}
        </Sketch>
        {failed && <span class="note">The clip needs the internet. The picture shows the end.</span>}
      </figcaption>
    </figure>
  );
}
const PlayMark = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
    <path d="M5 3.5l9 5.5-9 5.5z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />
  </svg>
);
const PauseMark = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
    <path d="M6 4v10M12 4v10" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" />
  </svg>
);
