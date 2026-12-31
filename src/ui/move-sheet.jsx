// The sheet that picks a bin: for a color, for a bin, or for a copy of one of their colors.
import { useEffect, useState } from 'preact/hooks';
import { childrenOf, isInside } from '../folders.js';
import { Sheet } from './sheet.jsx';
import { TextInput } from './text-fields.jsx';

// Pick a bin. When moving a bin, the bin itself and its own subfolders are left out.
// marks: bins that already hold the color (add to bin). noTop: no top level row. newLabel: the new bin button.
export function MoveSheet({ id = 'move-h', open, onClose, folders, current, moving, title, about, onPick, onNew, marks = null, noTop = false, newLabel = 'make and move' }) {
  const [name, setName] = useState('');
  useEffect(() => open || setName(''), [open]);
  const rows = [];
  const walk = (parent, depth) => {
    for (const f of childrenOf(folders, parent)) {
      if (moving && (f.id === moving || isInside(folders, f.id, moving))) continue;
      rows.push({ f, depth });
      walk(f.id, depth + 1);
    }
  };
  walk(null, 0);
  return (
    <Sheet open={!!open} onClose={onClose} title={title} about={about} id={id}>
      <ul class="move-list" role="list">
        {onNew && (
          <li>
            {/* The row is the name field itself, so one tap opens the keyboard (iPhone needs the tap on the field). */}
            <form
              class="move-row new-bin-row"
              onSubmit={(e) => {
                e.preventDefault();
                if (name.trim()) onNew(name);
              }}
            >
              <span class="plus" aria-hidden="true">
                +
              </span>
              <TextInput type="text" aria-label="New bin name" autoCapitalize="words" placeholder="new bin" value={name} maxLength={40} enterKeyHint="done" autoComplete="off" onInput={(e) => setName(e.currentTarget.value)} data-testid="new-bin-input" />
              {name.trim() && (
                <button type="submit" class="btn primary small">
                  {newLabel}
                </button>
              )}
            </form>
          </li>
        )}
        {!noTop && (
          <li>
            <button type="button" class="move-row" aria-current={current == null ? 'true' : undefined} onClick={() => onPick(null)}>
              <span class="hand">journal</span>
              <span class="note">top level</span>
            </button>
          </li>
        )}
        {rows.map(({ f, depth }) => (
          <li key={f.id}>
            <button type="button" class="move-row" style={`padding-left:calc(var(--s4) + ${depth} * var(--s5))`} aria-current={current === f.id ? 'true' : undefined} onClick={() => onPick(f.id)}>
              <span class="hand">{f.name}</span>
              {current === f.id && <span class="note">here now</span>}
              {marks && marks.has(f.id) && <span class="note">already in this bin</span>}
            </button>
          </li>
        ))}
      </ul>
      {rows.length === 0 && !moving && !onNew && <p class="note">No bins yet. Make one in the journal with “new bin”.</p>}
    </Sheet>
  );
}
