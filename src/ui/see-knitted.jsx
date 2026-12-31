// "See it knitted": the button on a recipe and on a color, and its sheet. The sheet opens in the frame after the tap. The
// preview itself is a chunk of its own (preview.jsx), which starts to load when their finger touches the button.
import { useState } from 'preact/hooks';
import { knittedOn } from '../knitted-switch.js';
import { Btn } from './components.jsx';
import { Sheet } from './sheet.jsx';

const on = knittedOn(location.search, () => localStorage);
let part = null;
let craft = 'knit'; // of the item that the user saw last
const load = () =>
  (part ||= import('./preview.jsx').catch((e) => {
    part = null; // the next tap tries again
    throw e;
  }));

// name: of the color. what: () => the color or the colorway (src/knit/wish.js, lookOf). yarn: their yarn shelf. yarnId: the yarn of
// this recipe. colors: their own colors.
function Knitted({ name, what, yarn = [], yarnId = null, colors = [] }) {
  const [opened, setOpened] = useState(0); // counts, so each opening starts a new preview. Odd: it is open
  const [shown, setShown] = useState(null); // { what, View }
  const [failed, setFailed] = useState(false);
  const [made, setMade] = useState(craft);
  const start = () => {
    setShown({ what: what(), View: shown?.View });
    setOpened(opened + 1);
    setFailed(false);
    load().then((m) => setShown((s) => ({ ...s, View: m.Preview })), () => setFailed(true));
  };
  const { View } = shown || {};
  return (
    <>
      <Btn type="button" seed="knitted" aria-haspopup="dialog" onPointerDown={() => load().then((m) => m.warm(yarn), () => {})} onClick={start} data-testid="see-knitted">
        See it knitted
      </Btn>
      <Sheet tall open={opened % 2 === 1} onClose={() => setOpened(opened + 1)} title={`${name}, ${made === 'knit' ? 'knitted' : 'crocheted'}`} id="preview-h">
        {View ? (
          <View key={opened} name={name} what={shown.what} yarn={yarn} yarnId={yarnId} colors={colors} onCraft={(c) => setMade((craft = c))} />
        ) : (
          <div class="pv">
            <div class="pv-stage">{failed && <p role="alert">The preview did not load. Close it, and try again when you are online. If that does not help, close the app and open it again.</p>}</div>
          </div>
        )}
      </Sheet>
    </>
  );
}
// Nothing on a phone that took the button away (src/knitted-switch.js).
export const SeeKnitted = (props) => on && <Knitted {...props} />;
