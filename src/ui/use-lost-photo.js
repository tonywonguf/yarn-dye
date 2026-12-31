// The sheet of a photo that the phone did not store, and the message that waits behind it.
import { useEffect } from 'preact/hooks';
import { screenChange } from '../vt.js';
import { load } from './parts.jsx';
import { photos } from './services.js';

// lost: { id, name, hex, full, toast } while the sheet shows. photoStored: src/actions/photos.js.
export function useLostPhoto({ lost, setLost, setToast, photoStored }) {
  useEffect(() => photos.onStored(photoStored));
  // The message after a save. photo: { id, name, hex } when the photo is not stored. moved: the save changed the screen,
  // and a change of the screen closes each sheet, so the sheet waits for its end.
  async function tell(toast, photo = null, moved = false) {
    if (!photo) return setToast(toast);
    setToast(null);
    try {
      await Promise.all([load('photo'), moved && screenChange()]);
      const x = photos.waiting(photo.id);
      if (x) return setLost({ ...photo, ...x, toast });
    } catch {
      // The sheet did not load: the message says it.
    }
    setToast(toast);
  }
  const close = (toast) => {
    setLost(null);
    setToast(toast);
  };
  return { tell, onClose: () => close(lost.toast), onStored: () => close({ text: `The photo of ${lost.name} is saved` }) };
}
