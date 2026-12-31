// The reference photo of a saved color on its recipe card, with its bin and its note.
import { useState } from 'preact/hooks';
import { Btn, Icon, Sketch } from './components.jsx';
import { useDraft, TextArea } from './text-fields.jsx';
import { colorMark } from './colorway.jsx';
import { useMediaUrl } from './media-url.js';
import { MoveSheet } from './move-sheet.jsx';
import { PhotoAgain } from './photo-sheet.jsx';
import { PhotoViewer } from './photo-viewer.jsx';
import { photos } from './services.js';

// Why the card shows no photo. thumb: undefined while it loads, null when it is not on this phone.
function noPhoto(entry, thumb) {
  if (entry.photoId || entry.hasThumb) return thumb === null || !entry.hasThumb ? 'The photo is not on this phone.' : 'Loading the photo…';
  return entry.tap ? 'The photo of this color was not saved.' : 'No photo: this color was typed or linked, not sampled.';
}

// name, cw: as the recipe card shows them.
export function RefPhoto({ entry, name, cw, media, folders, onMove, onMoveNew, onNote }) {
  const thumb = useMediaUrl(media, entry.hasThumb ? 'thumb:' + entry.id : null);
  const card = useMediaUrl(media, entry.hasCard ? 'card:' + entry.id : null);
  const [view, setView] = useState(false);
  const [move, setMove] = useState(false);
  const note = useDraft(entry.note || '', onNote);
  const bin = entry.folderId && folders.find((f) => f.id === entry.folderId);
  const light = entry.light ? (entry.light.method === 'white card' ? 'white card, light corrected' : entry.light.method === 'none' ? 'no light correction' : 'estimated light, approximate') : null;
  const date = entry.savedAt ? new Date(entry.savedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  return (
    <Sketch class="card" seed="ref" radius="lg" data-testid="ref-card">
      <h2>where it came from</h2>
      {thumb ? (
        <div class="ref-row">
          <button type="button" class="ref-thumb" onClick={() => entry.photoId && setView(true)} aria-label={entry.photoId ? 'See the full photo' : 'Picked spot'} disabled={!entry.photoId}>
            <img src={thumb} alt="The spot you tapped" width="256" height="256" />
          </button>
          <div class="ref-meta">
            {card && (
              <span class="ref-card-crop">
                <img src={card} alt="The white card you tapped" width="256" height="256" />
                <span class="note">your card</span>
              </span>
            )}
            {light && <span class="note" data-testid="ref-light">{light}</span>}
            {date && <span class="note num">saved {date}</span>}
          </div>
        </div>
      ) : (
        !photos.waiting(entry.id) && <p class="note">{noPhoto(entry, thumb)}</p>
      )}
      <PhotoAgain id={entry.id} name={name} />
      <div class="acct-actions">
        {entry.photoId && thumb !== null && (
          <Btn seed="see-full" class="small" onClick={() => setView(true)}>
            {Icon.photo()} see full photo
          </Btn>
        )}
        <Btn seed="move-bin" class="small" onClick={() => setMove(true)} aria-haspopup="dialog">
          {Icon.bag()} move to bin{bin ? ` · ${bin.name}` : ''}
        </Btn>
      </div>
      <label class="k muted" for="entry-note">
        note
      </label>
      <TextArea id="entry-note" class="note-input" rows="2" maxLength={500} placeholder="skein, base yarn, how it came out" {...note} />
      <MoveSheet
        open={move}
        onClose={() => setMove(false)}
        folders={folders}
        current={entry.folderId ?? null}
        title={`move ${name}`}
        about={colorMark(cw)}
        onPick={(to) => {
          onMove(to);
          setMove(false);
        }}
        onNew={
          onMoveNew &&
          ((name) => {
            onMoveNew(name);
            setMove(false);
          })
        }
      />
      {view && <PhotoViewer entry={entry} media={media} onClose={() => setView(false)} />}
    </Sketch>
  );
}
