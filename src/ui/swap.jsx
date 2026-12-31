// Texts that take the place of each other. All of them are in one grid cell, so the cell
// has the size of the longest one at each width and text size, and nothing around it moves on a change. The text
// itself fades (.swap in recipe-card.css).

// items: [{ key, body }], body can be a function that gets true for the text that shows. Items with the same key are one.
// on: the key that shows. The others are not there for a finger, the keyboard and a screen reader.
export function Swap({ items, on, as: Cell = 'div', class: cls = '' }) {
  const one = items.filter((x, i) => items.findIndex((y) => y.key === x.key) === i);
  return (
    <Cell class={`swap ${cls}`}>
      {one.map(({ key, body }) => {
        const shows = key === on;
        return (
          <Cell key={key} class={shows ? 'swap-on' : 'swap-off'} aria-hidden={shows ? undefined : 'true'} inert={!shows}>
            {typeof body === 'function' ? body(shows) : body}
          </Cell>
        );
      })}
    </Cell>
  );
}
