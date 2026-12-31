// A shape that fades to its next color (src/tint.js, FEEL.md 6c): the layers and the dots of the dye jar, and the
// predicted color of the recipe card.
import { Fragment } from 'preact';
import { useRef } from 'preact/hooks';
import { reduced } from '../fold.js';
import { tint } from '../tint.js';

// shape(props) draws it with a `fill`. id: what has the color, or null when there is nothing here now.
export function Tint({ id, hex, shape }) {
  const top = useRef(null);
  const now = useRef(null);
  now.current = tint(now.current, id, hex, { shown: () => Number(getComputedStyle(top.current).opacity), still: reduced() });
  const { from, hex: color, n } = now.current;
  return (
    <>
      {shape({ fill: from })}
      <Fragment key={n}>{shape({ ref: top, class: n ? 'tint-in' : 'tint', fill: color })}</Fragment>
    </>
  );
}
