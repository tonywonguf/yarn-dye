// The address of a photo or a crop that is stored on this phone, for an img element.
import { useEffect, useState } from 'preact/hooks';

// Object URL for a stored photo or crop; revoked when the key changes or the view goes away.
// The address of a photo on this phone: undefined while it loads, null when it is not on this phone.
export function useMediaUrl(media, key) {
  const [url, setUrl] = useState(undefined);
  const [rev, setRev] = useState(0);
  useEffect(() => media && key && media.onChange && media.onChange((k) => k === key && setRev((n) => n + 1)), [media, key]);
  useEffect(() => {
    let u = null;
    let live = true;
    if (media && key)
      media
        .get(key)
        .then((r) => {
          if (live) setUrl(r && r.blob ? (u = URL.createObjectURL(r.blob)) : null);
        })
        .catch(() => live && setUrl(null));
    return () => {
      live = false;
      setUrl(undefined);
      if (u) URL.revokeObjectURL(u);
    };
  }, [media, key, rev]);
  return url;
}
