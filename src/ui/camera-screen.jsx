// The camera screen: the finder, and under it the result, the batch or the color for the yarn ball.
import { BRAND } from '../brand.js';
import { byId, labOfHex } from '../owncolor.js';
import { yarnTitle } from '../yarn.js';
import { YarnAvatar } from './avatar.jsx';
import { CameraView } from './camera.jsx';
import { ScreenHeader, YarnBall } from './components.jsx';
import { BatchSheet, ResultSheet } from './parts.jsx';

// picking: the pick is for the yarn ball in the profile. batch: { color, baseKey, yarn } when the user logs a batch.
// entry: the journal entry of this pick, when its recipe card saved it before. Name or their answer here goes into it too.
export function CameraScreen({ me, color, setColor, onMode, picking, onPick, batch, onSaveBatch, settings, shelf, match, link, setNaming, entry = null, onRelink, colors = [] }) {
  return (
    <main class="screen cam wide">
      <ScreenHeader
        size="brand"
        brand={
          <div class="brand">
            <YarnBall />
            <span>{BRAND.name}</span>
          </div>
        }
        avatar={me}
      />
      <h1 class="sr-only">Sample a yarn color</h1>
      {picking && (
        <p class="pick-banner" role="status">
          Tap any color in a photo for your yarn ball.
        </p>
      )}
      {batch && (
        <p class="pick-banner" role="status" data-testid="batch-banner">
          Photograph it dry. Tap one even spot.
        </p>
      )}
      <CameraView onColor={setColor} hasColor={!!color} onMode={onMode} />
      {color && batch && <BatchSheet color={batch.color} pick={color} base={batch.yarn ? yarnTitle(batch.yarn) : ''} onSave={() => onSaveBatch(batch)} />}
      {color && !picking && !batch && (
        <ResultSheet
          color={color}
          settings={settings}
          shelf={shelf}
          match={match}
          link={link}
          onLink={(id) => {
            setColor((p) => (p ? { ...p, of: p.of || p, linkId: id } : p));
            if (entry) onRelink(entry.id, id ? byId(colors, id) : null);
          }}
          onName={(own) => (own ? setNaming({ rename: own }) : setNaming({ lab: labOfHex(color.hex), hex: color.hex, conf: (color.conf && color.conf.level) || 'typed', entryId: entry ? entry.id : undefined, onNamed: (c) => setColor((p) => (p ? { ...p, of: p.of || p, namedId: c.id } : p)) }))}
        />
      )}
      {color && picking && (
        <section class="sheet pick-sheet" aria-label="Picked color">
          <div class="who">
            <YarnAvatar color={color.hex} size={56} />
            <div class="meta">
              <span class="hex num" data-testid="hex">{color.hex}</span>
              <span class="note">{color.conf ? color.conf.label : ''}</span>
            </div>
          </div>
          <button type="button" class="btn primary big block" onClick={onPick}>
            Use for my yarn ball
          </button>
          <a class="btn block" href="#/profile">
            Back to my profile
          </a>
        </section>
      )}
    </main>
  );
}
