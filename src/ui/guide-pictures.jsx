// The drawn pictures of the Guide, made from the app doodles.
import { Doodle, OwnMark, Sketch, Swatch } from './components.jsx';
import { BagDoodle, Cake, Jar } from './kit.jsx';
import { ColorwayHank, KnitSwatch } from './colorway.jsx';
import { YarnAvatar } from './avatar.jsx';
import { EX } from '../guide.js';
import { INK } from '../ink.js';

// A hand-drawn arrow between two stations. Decoration only: the order of the list says the same.
export function Arrow({ class: cls = '' }) {
  return (
    <svg class={`g-arrow ${cls}`} width="36" height="20" viewBox="0 0 36 20" aria-hidden="true" focusable="false" style="filter:url(#boil)">
      <path d="M3 10.5c7-2.2 15 1.8 25-.4" fill="none" stroke={INK} stroke-width="2.2" stroke-linecap="round" />
      <path d="M23 4.5l7.5 5.6-7.6 5.2" fill="none" stroke={INK} stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  );
}

// A paper label: text never sits straight on a sampled color (DESIGN.md rule 3).
const Lab = ({ children, class: cls = '' }) => <span class={`g-lab ${cls}`}>{children}</span>;

const cw = (style, hexes, shares) => ({ style, parts: hexes.map((hex, i) => ({ id: 'p' + i, hex, dos: 2, share: shares ? shares[i] : Math.round(100 / hexes.length) })) });

function Phone({ children }) {
  return (
    <svg width="40" height="64" viewBox="0 0 40 64" aria-hidden="true" style="filter:url(#boil)">
      <rect x="3" y="3" width="34" height="58" rx="7" fill="#fffdf9" stroke={INK} stroke-width="2.2" />
      <path d="M15 8h10" stroke={INK} stroke-width="2" stroke-linecap="round" />
      {children}
    </svg>
  );
}

// The photo of a saved color: the finder color, the ring where the user tapped, the white card the user used.
export function PhotoDoodle({ size = 96 }) {
  return (
    <svg width={size} height={size * 0.75} viewBox="0 0 96 72" aria-hidden="true" style="filter:url(#boil)">
      <rect x="2" y="2" width="92" height="68" rx="8" fill="#3a3540" />
      <path d="M10 60c10-22 30-30 46-18s20 14 30 4v14H10z" fill={EX.coral} />
      <rect x="62" y="12" width="20" height="14" rx="2" fill="#fbf7f0" />
      <circle cx="40" cy="50" r="8" fill="none" stroke="#fbf7f0" stroke-width="2.4" />
      <rect x="60" y="10" width="24" height="18" rx="3" fill="none" stroke="#fbf7f0" stroke-width="2" stroke-dasharray="4 3" />
    </svg>
  );
}

// How close: their color in the middle and three rings. A dot inside a ring counts as their color for that setting.
function Rings() {
  return (
    <svg class="g-rings" width="168" height="168" viewBox="0 0 168 168" aria-hidden="true" style="filter:url(#boil)">
      <circle cx="84" cy="84" r="78" fill="none" stroke={INK} stroke-width="2" stroke-dasharray="6 6" />
      <circle cx="84" cy="84" r="54" fill="none" stroke={INK} stroke-width="2" stroke-dasharray="1.5 5" stroke-linecap="round" />
      <circle cx="84" cy="84" r="31" fill="none" stroke={INK} stroke-width="2.4" />
      <circle cx="84" cy="84" r="16" fill={EX.coral} stroke={INK} stroke-width="2.2" />
      <circle cx="104" cy="70" r="6" fill="#E9806A" stroke={INK} stroke-width="1.6" />
      <circle cx="46" cy="104" r="6" fill="#DE6A55" stroke={INK} stroke-width="1.6" />
      <circle cx="140" cy="122" r="6" fill="#C98A70" stroke={INK} stroke-width="1.6" />
    </svg>
  );
}

// The three ring lines with their names, for pictures that are too small for labels on the rings.
function RingKey() {
  const line = (dash, w) => (
    <svg width="32" height="8" viewBox="0 0 32 8" aria-hidden="true">
      <line x1="2" y1="4" x2="30" y2="4" stroke={INK} stroke-width={w} stroke-dasharray={dash} stroke-linecap="round" />
    </svg>
  );
  return (
    <div class="g-stack g-ring-key">
      <span class="g-row g-tight">{line(undefined, 2.4)} <Lab>exact</Lab></span>
      <span class="g-row g-tight">{line('1.5 5', 2)} <Lab>normal</Lab></span>
      <span class="g-row g-tight">{line('6 6', 2)} <Lab>loose</Lab></span>
    </div>
  );
}

// Each picture is drawn from the app doodles. The how-to pictures carry their own words (role="img" with a
// label on the figure); the word pictures are decoration next to the word text.
export const DRAW = {
  // What it is for: not here (it has links); see FlowPicture.
  recipe: () => (
    <div class="g-row">
      <Swatch hex={EX.coral} size={56} seed="g-rc" />
      <Arrow />
      <Sketch class="g-mini-card" seed="g-rcard" radius="md">
        <div class="g-jar-line">
          <Jar hex="#E5197E" size={22} /> <span class="num">14 g</span> <Doodle name="help" size={20} />
        </div>
        <div class="g-jar-line">
          <Jar hex="#F2C500" size={22} /> <span class="num">16 g</span> <Doodle name="help" size={20} />
        </div>
        <div class="g-jar-line muted">
          color data <Doodle name="chevron" size={18} />
        </div>
      </Sketch>
    </div>
  ),
  shelf: () => (
    <div class="g-stack">
      <div class="g-row">
        <Doodle name="search" size={28} />
        <Arrow />
        <Jar hex="#E5197E" size={30} />
        <Jar hex="#F2C500" size={30} />
        <Jar hex="#1B9AD6" size={30} />
        <Lab>dyes</Lab>
      </div>
      <div class="g-row">
        <Doodle name="plus" size={28} />
        <Arrow />
        <Cake size={36} />
        <Cake size={36} />
        <Lab>yarn</Lab>
      </div>
    </div>
  ),
  name: () => (
    <div class="g-row g-rings-row">
      <Rings />
      <RingKey />
    </div>
  ),
  base: () => (
    <div class="g-row g-nowrap">
      <div class="g-col">
        <OwnMark hex={EX.teal} size={40} />
        <Lab>your teal</Lab>
      </div>
      <Arrow />
      <div class="g-stack">
        <div class="g-row g-tight">
          <Cake size={34} /> <Lab>wool</Lab> <span class="num">−10%</span>
        </div>
        <div class="g-row g-tight">
          <Cake hex="#F7F1E6" size={34} /> <Lab>silk</Lab> <span class="num">+15%</span>
        </div>
      </div>
    </div>
  ),
  batch: () => (
    <div class="g-row">
      <div class="g-col">
        <Swatch hex={EX.plum} size={60} seed="g-bt" />
        <Lab>target</Lab>
      </div>
      <div class="g-stack">
        <div class="g-row g-tight">
          <Swatch hex="#7C406D" size={30} seed="g-b1" /> <Lab>on target</Lab>
        </div>
        <div class="g-row g-tight">
          <Swatch hex="#A86A9A" size={30} seed="g-b2" /> <Lab>a little off: lighter</Lab>
        </div>
        <div class="g-row g-tight">
          <Swatch hex="#4A3F86" size={30} seed="g-b3" /> <Lab>off: bluer</Lab>
        </div>
      </div>
    </div>
  ),
  sync: () => (
    <div class="g-row g-sync">
      <div class="g-col">
        <Phone />
        <Lab>this phone</Lab>
      </div>
      <Arrow class="both" />
      <div class="g-col">
        <YarnAvatar color={EX.coral} size={48} />
        <Lab>your account</Lab>
      </div>
      <Arrow class="both" />
      <div class="g-col">
        <Phone />
        <Lab>other phone</Lab>
      </div>
    </div>
  ),
  tidy: () => (
    <div class="g-stack">
      <div class="g-row">
        <Sketch class="g-swipe" seed="g-sw" radius="md">
          <Jar hex="#1B9AD6" size={22} /> turquoise
        </Sketch>
        <span class="g-trash">
          <Doodle name="trash" size={24} />
        </span>
      </div>
      <div class="g-row">
        <span class="g-toast">
          Removed. <b>Undo</b>
        </span>
      </div>
      <div class="g-row">
        <Doodle name="journal" size={30} />
        <Arrow />
        <Sketch class="g-zip" seed="g-zip" radius="sm">
          zip
        </Sketch>
      </div>
    </div>
  ),
  /* word pictures */
  journal: () => (
    <div class="g-row g-tight">
      <Doodle name="journal" size={36} />
      <Swatch hex={EX.coral} size={26} seed="g-j1" />
      <Swatch hex={EX.teal} size={26} seed="g-j2" />
      <Swatch hex={EX.gold} size={26} seed="g-j3" />
    </div>
  ),
  bin: () => (
    <div class="g-bag">
      <BagDoodle colors={[EX.coral, EX.gold, EX.teal]} />
    </div>
  ),
  mix: () => (
    <div class="g-row g-tight">
      <div class="g-bag">
        <BagDoodle colors={[EX.coral, EX.gold, EX.plum]} />
      </div>
      <Arrow />
      <div class="g-hank">
        <ColorwayHank cw={cw('gradient', [EX.coral, EX.gold, EX.plum])} height={56} />
      </div>
    </div>
  ),
  share: () => (
    <div class="g-stack">
      <div class="g-hank wide">
        <ColorwayHank cw={cw('self-striping', [EX.teal, EX.gold, EX.coral], [60, 30, 10])} height={56} />
      </div>
      <div class="g-row g-tight">
        <Lab>
          <span class="g-dot" style={{ background: EX.teal }} /> <span class="num">60%</span>
        </Lab>
        <Lab>
          <span class="g-dot" style={{ background: EX.gold }} /> <span class="num">30%</span>
        </Lab>
        <Lab>
          <span class="g-dot" style={{ background: EX.coral }} /> <span class="num">10%</span>
        </Lab>
      </div>
    </div>
  ),
  colorway: () => (
    <div class="g-row g-tight">
      <div class="g-hank">
        <ColorwayHank cw={cw('speckled', [EX.sky, EX.plum, EX.gold], [80, 10, 10])} height={56} />
      </div>
      <div class="g-knit">
        <KnitSwatch cw={cw('speckled', [EX.sky, EX.plum, EX.gold], [80, 10, 10])} height={56} />
      </div>
    </div>
  ),
  mycolors: () => (
    <div class="g-row g-tight">
      <Swatch hex={EX.coral} size={44} seed="g-mc" />
      <OwnMark hex={EX.coral} />
      <span class="g-name">sunset coral</span>
    </div>
  ),
  inbins: () => (
    <div class="g-row g-tight">
      <OwnMark hex={EX.teal} />
      <Lab>in 2 bins</Lab>
      <div class="g-bag small">
        <BagDoodle colors={[EX.teal]} />
      </div>
      <div class="g-bag small">
        <BagDoodle colors={[EX.teal, EX.gold]} />
      </div>
    </div>
  ),
  howclose: () => (
    <div class="g-row g-tight">
      <div class="g-rings-small">
        <Rings />
      </div>
      <RingKey />
    </div>
  ),
  dyed: () => (
    <div class="g-row g-tight">
      <Cake size={34} />
      <Cake size={34} />
      <Arrow />
      <Skein hexes={[EX.moss]} />
      <Doodle name="check" size={22} />
    </div>
  ),
  target: () => (
    <div class="g-row g-tight">
      <Swatch hex={EX.plum} size={40} seed="g-t1" />
      <Swatch hex="#7C406D" size={40} seed="g-t2" />
      <Lab>on target</Lab>
    </div>
  ),
  card: () => (
    <Sketch class="g-share-card" seed="g-card" radius="md">
      <Swatch hex={EX.coral} size={40} seed="g-cs" />
      <span class="g-name">sunset coral</span>
      <span class="note num">14 g magenta · 16 g yellow</span>
    </Sketch>
  ),
  photo: () => <PhotoDoodle />,
  ball: () => (
    <div class="g-row g-tight">
      <YarnAvatar color={EX.coral} size={44} />
      <Arrow />
      <span class="note">your profile</span>
    </div>
  ),
};
export const PIC_NAMES = Object.keys(DRAW);

// A skein in one color, the size of the word pictures.
function Skein({ hexes }) {
  return (
    <div class="g-hank">
      <ColorwayHank cw={cw('solid', hexes)} height={44} />
    </div>
  );
}
