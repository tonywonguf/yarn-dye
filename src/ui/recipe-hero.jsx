// The top of the recipe card: the color as a drawn skein, with a paper tag that has its name and facts.
import { Sketch, OwnMark } from './components.jsx';
import { hexOf } from '../owncolor.js';
import { INK } from '../ink.js';

// One twist of the skein, and its strands. The other twists are this one, moved along and made taller.
const TWIST = 'M25 87.6C21 64.5 48 25.4 71 25.4C79 25.4 84 28.4 83 34.4C85 56.4 55 90.6 39 92.6C32 93.6 25 92.6 25 87.6Z';
const STRANDS = [
  ['deep', 'M28.6 84.3C26.1 68.4 53.5 30 71.3 30.8'],
  ['light', 'M31.4 85.3C32.9 73.6 60.9 36.2 73.7 32.6'],
  ['deep', 'M35.9 86.9C43.9 82 72.9 46.2 77.6 35.5'],
  ['deep', 'M38.1 87.7C49.3 86.2 78.8 51.2 79.5 36.9'],
];
const TALL = [1, 1.19, 1.37, 1.46, 1.47, 1.52, 1.52, 1.49, 1.39, 1.2, 1.03];
const ACROSS = 25.6; // from one twist to the next
const KNOTS = [30, 330];

function Hank({ hex }) {
  return (
    <svg class="hank" preserveAspectRatio="none" viewBox="0 0 360 118" aria-hidden="true" focusable="false" style={`color:${hex}`}>
      {KNOTS.map((x) => (
        <g key={x}>
          <ellipse cx={x} cy="59" rx="27" ry="25" fill="currentColor" stroke={INK} />
          <ellipse class="deep" cx={x} cy="59" rx="19" ry="17" />
          <ellipse class="light" cx={x} cy="59" rx="12" ry="11" />
          <ellipse class="eye" cx={x} cy="59" rx="5" ry="4.5" stroke={INK} />
        </g>
      ))}
      {TALL.map((s, i) => (
        <g key={i} transform={`translate(${ACROSS * i} 59) scale(1 ${s}) translate(0 -59)`}>
          <path d={TWIST} fill="currentColor" stroke={INK} />
          {STRANDS.map(([tone, d]) => (
            <path key={d} class={tone} d={d} />
          ))}
        </g>
      ))}
    </svg>
  );
}

// name: the name on the tag. own: their color on this card, or null. from: where the color came from, in words.
// conf: the light of the photo, or null. It shows only when the light was not good.
export function RecipeHero({ hex, name, own, from, conf }) {
  return (
    <section class="hero" aria-label="The color">
      <Hank hex={hex} />
      <Sketch class="tag" seed={'b' + hex} radius="xl" stroke="var(--line)">
        <span class="tag-hole" aria-hidden="true" />
        <svg class="tag-string" viewBox="0 0 50 92" aria-hidden="true" focusable="false">
          <path d="M43 80C30 74 10 58 9 36C8 18 16 6 24 2M43 80C38 66 22 50 21 32C20 18 22 8 24 2" />
        </svg>
        <div class="name-row">
          {own && <OwnMark hex={hexOf(own)} />}
          <div class="hand" data-testid="recipe-name">
            {name}
          </div>
        </div>
        <p class="sr-only">
          <span class="hex num">{hex}</span>
          {from && `, ${from}`}
        </p>
        {conf && conf.level !== 'high' && <span class={`conf ${conf.level}`}>{conf.label}</span>}
      </Sketch>
    </section>
  );
}
