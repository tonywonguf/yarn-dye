// The Guide (data and rules in src/guide.js): what the app is for, how-to cards and a short
// dictionary of app words. Opens only from the profile. Pictures first: diagrams made of
// the app doodles, or short clips recorded from the real app (scripts/record-guide.mjs).
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Doodle, Icon, ScreenHeader, Sketch, Swatch } from './components.jsx';
import { BagDoodle, Jar } from './kit.jsx';
import { TextInput } from './text-fields.jsx';
import { EX, PARTS, QUICK_START, FACTS, HOWTOS, WORDS, guideTarget, domId, filterWords, groupWords, linkWords } from '../guide.js';
import { announce } from '../live.js';
import { backTo } from './nav.js';
import { Arrow, PhotoDoodle, DRAW } from './guide-pictures.jsx';
import { Clip } from './guide-clip.jsx';

const byWord = new Map(WORDS.map((w) => [w.id, w]));

function WordLink({ id, children }) {
  return (
    <a href={`#/guide/${id}`} class="g-word-link">
      {children}
    </a>
  );
}

// Steps text with the first mention of each word linked (once per card).
function Linked({ text, used }) {
  return linkWords(text, WORDS, used).map((s, i) => (s.word ? <WordLink key={i} id={s.word}>{s.text}</WordLink> : s.text));
}

// What it is for: five stations as one ordered list of real links; the arrows are decoration.
const FLOW = [
  { href: '#/guide/how-sample', name: 'a photo or a skein', pic: () => <PhotoDoodle size={64} /> },
  { href: '#/guide/how-sample', name: 'its color', pic: () => <Swatch hex={EX.coral} size={48} seed="g-f2" /> },
  { href: '#/guide/how-recipe', name: 'a recipe with your jars', pic: () => (
      <span class="g-row g-tight">
        <Jar hex="#E5197E" size={26} />
        <Jar hex="#F2C500" size={26} />
      </span>
    ) },
  { href: '#/guide/how-journal', name: 'saved in your journal', pic: () => <Doodle name="journal" size={44} /> },
  { href: '#/guide/how-mix', name: 'sorted into bins and mixes', pic: () => (
      <span class="g-bag small">
        <BagDoodle colors={[EX.coral, EX.gold]} />
      </span>
    ) },
];
function FlowPicture() {
  return (
    <nav class="g-flow-nav" aria-label="What yarn-dye does, step by step">
      <ol class="g-flow">
        {FLOW.map((s, i) => (
          <li key={i}>
            {i > 0 && <Arrow class="g-flow-arrow" />}
            <a href={s.href} class="g-station">
              <span class="g-station-pic" aria-hidden="true">
                {s.pic()}
              </span>
              <span class="g-station-name">{s.name}</span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function HowCard({ h }) {
  const used = new Set();
  return (
    <Sketch as="article" class="card g-how" seed={'g-' + h.id} radius="lg" id={domId(h.id)} aria-labelledby={domId(h.id) + '-h'}>
      <h3 id={domId(h.id) + '-h'} tabIndex={-1}>
        {h.name}
      </h3>
      {h.pic.clip ? (
        <Clip name={h.pic.clip} alt={h.alt} />
      ) : (
        <figure class="g-pic" role="img" aria-label={h.alt}>
          {DRAW[h.pic.diagram]()}
        </figure>
      )}
      <ol class="g-steps">
        {h.steps.map((s, i) => (
          <li key={i}>
            <Linked text={s} used={used} />
          </li>
        ))}
      </ol>
      {h.help && (
        <p class="g-help note">
          <Doodle name="help" size={22} /> {h.help.text}
        </p>
      )}
      <div class="g-how-foot">
        <Sketch as="a" href={h.open.href} seed={'g-open-' + h.id} class="btn small">
          {h.open.label}
        </Sketch>
        {h.words.filter((w) => !used.has(w)).map((w) => (
          <WordLink key={w} id={w}>
            {byWord.get(w).word}
          </WordLink>
        ))}
      </div>
    </Sketch>
  );
}

function WordCard({ w, here }) {
  return (
    <Sketch as="article" class={`card g-word${here ? ' here' : ''}`} seed={'g-w-' + w.id} radius="lg" id={domId(w.id)} aria-labelledby={domId(w.id) + '-h'}>
      <div class="g-word-pic" aria-hidden="true">
        {DRAW[w.pic]()}
      </div>
      <h3 id={domId(w.id) + '-h'} tabIndex={-1}>
        {w.word}
        {here && <span class="g-here" aria-hidden="true" />}
      </h3>
      {w.body.map((b, i) => (
        <p key={i}>{b}</p>
      ))}
      <p class="g-where note">
        where:{' '}
        <a href={w.where.href} data-testid={'where-' + w.id}>
          {w.where.label}
        </a>
      </p>
      {w.see.length > 0 && (
        <p class="g-see note">
          see also:{' '}
          {w.see.map((r, i) => (
            <span key={r}>
              {i > 0 && ', '}
              <WordLink id={r}>{byWord.get(r).word}</WordLink>
            </span>
          ))}
        </p>
      )}
    </Sketch>
  );
}

export function GuideScreen({ me, arg = '' }) {
  const [q, setQ] = useState('');
  const target = guideTarget(arg);
  const shown = filterWords(WORDS, q);
  // A jump to a word that the search hides clears the search first.
  const hidden = target.kind === 'word' && !shown.some((w) => w.id === target.id);
  useEffect(() => {
    if (hidden) setQ('');
  }, [hidden, target.id]);
  // The Guide owns its scroll and focus (src/route.js ownsView): the target or the top, after it renders.
  useLayoutEffect(() => {
    if (hidden) return undefined;
    const hash = location.hash;
    const id = target.kind === 'top' || target.kind === 'missing' ? null : domId(target.id);
    const raf = requestAnimationFrame(() => {
      if (location.hash !== hash) return;
      const el = id && document.getElementById(id);
      if (el) {
        el.scrollIntoView({ block: 'start' });
        const hd = el.matches('h2, h3') ? el : el.querySelector('h2, h3');
        (hd || el).focus({ preventScroll: true });
      } else {
        window.scrollTo(0, 0);
        const h1 = document.querySelector('main h1');
        if (h1) {
          h1.tabIndex = -1;
          h1.focus({ preventScroll: true });
        }
      }
      if (target.kind === 'missing') announce('That part of the guide is not here any more. Here is the start.');
    });
    return () => cancelAnimationFrame(raf);
  }, [arg, hidden]);
  const searched = useRef(false);
  useEffect(() => {
    if (!searched.current) return;
    announce(q.trim() ? (shown.length ? `${shown.length} ${shown.length === 1 ? 'word' : 'words'}` : 'No word matches. Try a shorter word.') : `${WORDS.length} words`);
  }, [q]);
  const groups = groupWords(shown);
  return (
    <main class="screen wide guide">
      <ScreenHeader back={backTo('#/')} title="guide" avatar={me} sub="how yarn-dye works, in pictures" />
      <nav class="pill-tabs g-jump" aria-label="Parts of the guide">
        {PARTS.map((p) => (
          <Sketch as="a" shape="pill" seed={'g-jump-' + p.id} href={`#/guide/${p.id}`} class="chip" key={p.id}>
            {p.name}
          </Sketch>
        ))}
      </nav>

      <section class="g-part" aria-labelledby={domId('what')}>
        <h2 id={domId('what')} tabIndex={-1}>
          what it is for
        </h2>
        <ol class="g-quick" data-testid="quick-start">
          {QUICK_START.map((t, i) => (
            <li class="g-lead" key={i}>
              {t}
            </li>
          ))}
        </ol>
        <FlowPicture />
        <p class="note" data-testid="guide-private">{FACTS.private}</p>
        <p class="note">Dye catalog: Jacquard and Dharma acid dyes, from their product pages as archived in {FACTS.catalogDate}.</p>
      </section>

      <section class="g-part" aria-labelledby={domId('how')}>
        <h2 id={domId('how')} tabIndex={-1}>
          how to
        </h2>
        <ul class="g-index">
          {HOWTOS.map((h) => (
            <li key={h.id}>
              <a href={`#/guide/${h.id}`}>{h.name}</a>
            </li>
          ))}
        </ul>
        <div class="g-hows">
          {HOWTOS.map((h) => (
            <HowCard key={h.id} h={h} />
          ))}
        </div>
      </section>

      <section class="g-part" aria-labelledby={domId('words')}>
        <h2 id={domId('words')} tabIndex={-1}>
          words
        </h2>
        <p class="note g-words-note">The app words that are not plain English. For a value on a recipe, such as depth or RGB, tap the (?) next to it.</p>
        <Sketch class="search g-search" seed="g-search">
          {Icon.search()}
          <TextInput
            type="search"
            aria-label="Find a word"
            placeholder="find a word"
            enterKeyHint="search"
            value={q}
            onInput={(e) => {
              searched.current = true;
              setQ(e.currentTarget.value);
            }}
            data-testid="guide-search"
          />
        </Sketch>
        {shown.length === 0 && <p class="note">No word matches. Try a shorter word.</p>}
        <div class="g-word-list">
        {groups.map((g) => (
          <div class="g-letter" key={g.letter}>
            <div class="g-letter-h" aria-hidden="true">
              {g.letter}
            </div>
            <div class="g-words">
              {g.words.map((w) => (
                <WordCard key={w.id} w={w} here={target.kind === 'word' && target.id === w.id} />
              ))}
            </div>
          </div>
        ))}
        </div>
      </section>
      <div class="g-end" aria-hidden="true" />
    </main>
  );
}
