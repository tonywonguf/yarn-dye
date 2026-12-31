// A photo that the phone did not store: the sheet that says it at once, and the same two
// buttons on the card of the color until the photo is stored. The photo waits in memory (src/keep.js).
import { useEffect, useState } from 'preact/hooks';
import { announce } from '../live.js';
import { Btn } from './components.jsx';
import { canShare, download, shareFile } from './save-file.js';
import { photos } from './services.js';
import { Sheet } from './sheet.jsx';
import { Swap } from './swap.jsx';
import { busyOf, useBusy, useLate } from './use-busy.js';

const NOT_YET = 'The phone did not store it.';
const NO_ROOM = 'There is still no room for it.';
const TO_PHONE = ' Save the photo to your phone, so you do not lose it.';

// note: the text over the buttons. The message of a try takes its place, so the buttons stay under their finger.
// onStored: the phone has the photo now.
function PhotoButtons({ id, name, note, onStored, size }) {
  const [busy, run] = useBusy();
  const late = useLate(busy);
  const [said, setSaid] = useState('');
  const file = photos.fileOf(id, name);
  const again = () =>
    run('again', async () => {
      setSaid('');
      if (await photos.again(id)) return onStored();
      setSaid(`${photos.waiting(id).full ? NO_ROOM : NOT_YET}${file ? TO_PHONE : ''}`);
    });
  const phone = file && canShare(file);
  return (
    <>
      <Swap
        on={said ? 'said' : 'note'}
        items={[
          { key: 'note', body: <p class={size && 'note'}>{note}</p> },
          {
            key: 'said',
            body: (shows) => (
              <p class="warn-text" role={shows ? 'alert' : undefined}>
                {said || NO_ROOM + (file ? TO_PHONE : '')}
              </p>
            ),
          },
        ]}
      />
      <div class={size ? 'acct-actions' : 'photo-acts'}>
        <Btn type="button" kind={size ? 'ghost' : 'primary'} seed="photo-again" class={size || 'block'} onClick={again} aria-busy={busyOf(busy, 'again')}>
          {late ? 'Trying again…' : 'Try again'}
        </Btn>
        {file && (
          <Btn type="button" seed="photo-file" class={size || 'block'} onClick={() => (phone ? shareFile(file) : download(file, file.name))}>
            {phone ? 'Save the photo to my phone' : 'Download the photo'}
          </Btn>
        )}
      </div>
    </>
  );
}

// lost: { id, name, hex }, or null.
export function PhotoSheet({ lost, onClose, onStored }) {
  return (
    <Sheet open={!!lost} onClose={onClose} title="The photo is not saved" about={lost && lost.hex} id="photo-h">
      {lost && (
        <>
          <p>
            {lost.name} is saved, but its photo is not.{lost.full ? ' This phone has no more room for it.' : ''}
          </p>
          <PhotoButtons id={lost.id} name={lost.name} note="The photo is still here until you close the app." onStored={onStored} />
        </>
      )}
    </Sheet>
  );
}

// On the card of a color, a batch or a yarn. Shows nothing when no photo waits.
export function PhotoAgain({ id, name }) {
  const [, redraw] = useState(0);
  useEffect(() => photos.onChange(() => redraw((n) => n + 1)), []);
  if (!photos.waiting(id)) return null;
  return (
    <div class="photo-again" data-testid="photo-again">
      <PhotoButtons id={id} name={name} size="small" note="This photo is not saved yet. It goes away when you close the app." onStored={() => announce('The photo is saved.')} />
    </div>
  );
}
