// The name sheet for a color: give it a name, give it a new name, or say that it is one of their colors.
import { ColorNameSheet } from './parts.jsx';

// naming: { lab, hex, conf, entryId?, partId?, onNamed? } to name, { rename: color } or { entryName: entry } to rename.
export function NamingSheet({ naming, setNaming, colors, colorActions, onEntryName }) {
  return (
    <ColorNameSheet
      open={!!naming}
      colors={colors}
      lab={naming && naming.lab}
      hex={naming && naming.hex}
      entry={naming && naming.entryName}
      rename={naming && (naming.rename || (naming.entryName ? { id: '', name: naming.entryName.name || '' } : null))}
      onClose={() => setNaming(null)}
      onDone={(name) => {
        const n = naming;
        setNaming(null);
        if (n.rename) colorActions.rename(n.rename.id, name);
        else if (n.entryName) onEntryName(n.entryName.id, name);
        else colorActions.nameColor(n, name);
      }}
      onUse={(c) => {
        const n = naming;
        setNaming(null);
        if (n.entryId) colorActions.linkEntry(n.entryId, c, n.partId);
        if (n.onNamed) n.onNamed(c);
      }}
      onBack={(c) => {
        const n = naming;
        setNaming(null);
        colorActions.restore(c.id);
        if (n.entryId) colorActions.linkEntry(n.entryId, c, n.partId);
        if (n.onNamed) n.onNamed(c);
      }}
    />
  );
}
