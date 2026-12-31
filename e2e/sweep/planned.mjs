// The moves that are planned. An entry: flag, site, what and how are RegExps, and each one that
// is there must fit. why: the FEEL.md rule, or the job of the control. The report names an entry that fits nothing.
// step: the largest part of the way that the user may see in one frame of 17 ms.
// far: only for a part from more than one screen away.
// owner: a fault that this change does not repair, because another change owns the file. The report names it each time.
const STEP = 0.3;
const JAR = 'the jar and the mix picker';
export const PLANNED = [
  { flag: /^soft$/, site: /^kit\.jsx:\d+ onClick/, how: /press/, step: STEP, why: 'F7: a fold opens or closes, and what is under it makes room' },
  { flag: /^soft$/, site: /^(move-sheet|binmix)\.jsx:\d+ onInput/, how: /focus|done/, step: STEP, why: 'F8: the sheet makes room for the keyboard' },
  { flag: /^soft$/, site: /^((binmix|move-sheet|colors|shelf|yarn|profile|add-dye|journal)\.jsx:\d+ on(Click|Add|Remove)|swipe a (jar|yarn) away|drag a card to a bin)/, how: /press|gesture/, step: STEP, why: 'F10: their tap puts a part in a list or takes one away, and the list makes room' },
  { flag: /^soft$/, site: /^(name a new bin and save|button (make and (add|move)|Save the name|Save|Make|Create)|recipe-yarn\.jsx:\d+ onChange|(pot-notes|recipe-pot|recipe)\.jsx:\d+ onClick|components\.jsx:\d+ onClick "Undo")/, how: /press|gesture|choose/, step: STEP, why: 'F10: what the user saves, picks or takes back puts a part in a list, and the list makes room' },
  { flag: /^soft$/, site: /^name a new bin in the list of bins/, how: /gesture/, step: STEP, why: 'F8: the sheet makes room for the keyboard' },
  { flag: /^size$/, site: /^((move-sheet|binmix)\.jsx:\d+ onClick|name a new bin and save|button (make and|Make bin))/, how: /press|gesture/, what: /skein-card|bin-card/, why: 'F10: a card that goes to a row with other cards is as high as its new row at once' },
  { flag: /^jump$/, site: /^binmix\.jsx:\d+ onClick/, how: /press/, far: true, why: 'F10: another style for a bin takes its mix away, and the colors from more than one screen under it come into view' },
  { flag: /^jump$/, site: /^(drag|flick) a sheet/, what: /^div\.sheet-panel/, why: 'The sheet goes with their finger, in the steps of the finger' },
  { flag: /^jump$/, site: /^camera\.jsx:\d+ onPointerDown/, what: /^(button|span|div|p|a)\./, why: 'The result of a new sample rises 16 px as it comes in (camera.css rise)' },
  { flag: /^finger$/, site: /^camera\.jsx:\d+ onPointerDown/, why: 'Finger on the photo picks the color, so the recipe under it changes while the user holds it' },
  { flag: /^soft$/, site: /^(profile\.jsx:\d+ onClick|picker\.jsx:\d+ onClick)/, how: /press/, step: STEP, why: 'F7: the yarn picker is a fold, and a pick closes it' },
  { flag: /^jump$/, site: /^picker\.jsx:\d+ onClick/, what: /^g /, why: 'The knot on the ring goes to the color that the user picks' },
  { flag: /^jump$/, site: /^profile\.jsx:\d+ onClick/, how: /press/, what: /^g /, why: 'F7: the yarn picker grows from 98 percent as its fold opens, and a slow frame has all of it' },
  { flag: /^jump$/, site: /^(colors|yarn)\.jsx:\d+ onInput/, how: /letter|long|empty/, what: /skein-card|yarn-main/, why: 'The list under a search field has what fits to each letter' },
  { flag: /^jump$/, site: /^binmix\.jsx:\d+ onInput/, how: /letter|long|empty/, what: /^li/, why: 'The list under a search field has what fits to each letter' },
  { flag: /^scroll$/, site: /^profile\.jsx:\d+ onClick/, how: /press/, why: 'Yarn ball at the top opens the picker, and the page glides to it' },
  { flag: /^jump$/, site: /^(add-dye\.jsx:\d+ onClick|button Color from a photo)/, how: /press/, what: /form-news|btn\.primary|p\.note/, why: 'The user chose a photo on the screen of the phone, and it shows when the user is back' },
  { flag: /^(jump|late)$/, site: /^add-dye\.jsx:\d+ (onInput|onClick)/, what: /^(div\.sk\.card\.dashed|p\.note|button\.sk\.(btn|chip\.add-pill))/, why: 'A search shows other results, and what is after the list goes with its end' },
  { flag: /^jump$/, site: /^type a color code/, what: /^(button|input|label|p|div)\b/, why: 'Color opens its result: the buttons for the photo get small and make room for it' },
  { flag: /^jump$/, site: /^(colors\.jsx:\d+ onClick|button Save as a new color)/, how: /press/, what: /^span\.hex/, why: 'A longer or a shorter name takes the lines that it needs, and the code under it goes with it' },
  { flag: /^jump$/, site: /^(button (Rename|Save the name)|rename a color)/, why: 'A longer or a shorter name takes the lines that it needs' },
  { flag: /^(jump|jitter|flash)$/, site: /^drag the ring on the photo/, why: 'Finger on the photo picks the color, so the recipe under it changes while the user holds it' },
  { flag: /^jump$/, site: /^a second photo/, what: /^(button|span|div|p|a)\./, why: 'The result of a new sample rises 16 px as it comes in (camera.css rise)' },
  { flag: /^(jump|jitter)$/, site: /^drag a card to a bin/, what: /bin-card|^span\.hand\.clamp1/, why: 'C1: a bin that gets a card bounces one time, and its name with it' },
  { flag: /^scroll$/, site: /^drag a card and drop it nowhere/, why: 'A card that the user holds near the end of the screen scrolls the page' },
  { flag: /^jump$/, site: /^recipe-pot\.jsx:\d+ onClick/, owner: JAR, why: 'A check of a dye makes the note about the other mixes longer, and its place gets one line more' },
  { flag: /^jump$/, site: /^text-fields\.jsx:\d+ (onInput "(dos|yarn)"|onClick "(Deeper|Lighter) shade"|onClick "10 g (more|less) yarn")/, what: /pinch|dye-|grams|^p\.note "Tap a dye/, owner: JAR, why: 'Another depth or another yarn makes an amount wider, and "a pinch, optional" goes to the next line' },
  { flag: /^(jump|scroll)$/, site: /^recipe\.jsx:\d+ onClick/, how: /press/, what: /^(page|span\.fold-sub|button\.fold)/, why: 'Remove from journal takes their note and the colorway from the card, so the page gets shorter and the screen goes to its new end' },
  { flag: /^jump$/, site: /^text-fields\.jsx:\d+ onInput "yarn"/, how: /number|long|empty|done/, owner: JAR, why: 'With so little yarn a dye is a pinch that the user cannot weigh, so the recipe has fewer dyes and the list of the pot gets shorter' },
];
