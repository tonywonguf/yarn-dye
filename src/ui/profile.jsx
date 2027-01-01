// The profile page, from the avatar in the top right: their name and avatar color, recipe defaults,
// sync and photo backup, the journal on this phone (storage, export, import), and the account.
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { pushRecent } from '../ink.js';
import { toggleFold, flipFold } from '../fold.js';
import { MAX_DOS } from '../colorway.js';
import { backupNote } from '../profile.js';
import { YarnPicker } from './picker.jsx';
import { useExplain } from './explain-sheet.jsx';
import { roundingName } from '../explain.js';
import { Btn, Doodle, Icon, Sketch, ScreenHeader } from './components.jsx';
import { backTo, nav } from './nav.js';
import { Chip, InfoBtn } from './kit.jsx';
import { Field, TextInput, useDraft } from './text-fields.jsx';
import { YarnAvatar } from './avatar.jsx';
import { GoogleG, ago } from './account.jsx';
import { busyOf, useBusy, useLate } from './use-busy.js';

const mb = (b) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);

function Switch({ id, on, onChange, label, disabled }) {
  return (
    <button type="button" id={id} role="switch" aria-checked={on ? 'true' : 'false'} class="switch" onClick={() => onChange(!on)} disabled={disabled} aria-label={label}>
      <span class="knob" />
    </button>
  );
}

// A delete that asks first. The focus goes to the question, and back to the button when the user keeps their data.
// ask: the question, or a function that gives it ('' for none). remove: gives '' when it is done, or what went wrong.
function AskDelete({ job, label, keep, yes, ask, remove, busy, run }) {
  const [question, setQuestion] = useState('');
  const [msg, setMsg] = useState('');
  const late = useLate(busy);
  const text = useRef(null);
  const btn = useRef(null);
  const asked = useRef('');
  useLayoutEffect(() => {
    if (question) text.current?.focus({ preventScroll: true });
    else if (asked.current) btn.current?.focus({ preventScroll: true });
    asked.current = question;
  }, [question]);
  const open = () => {
    setMsg('');
    if (typeof ask === 'string') setQuestion(ask);
    else run(job, async () => setQuestion(await ask()));
  };
  const go = async () => {
    setMsg('');
    const wrong = await remove();
    if (wrong) setMsg(wrong);
    else setQuestion('');
  };
  if (!question)
    return (
      <button type="button" class="btn danger" ref={btn} aria-busy={busyOf(busy, job)} onClick={open}>
        {Icon.trash()} {label}
      </button>
    );
  return (
    <Sketch class="card confirm" seed="confirm" radius="md">
      <p ref={text} tabIndex={-1}>{question}</p>
      <div class="acct-actions">
        <Btn onClick={() => setQuestion('')} seed="keep">
          {keep}
        </Btn>
        <button type="button" class="btn primary danger-fill" aria-busy={busyOf(busy, job)} onClick={() => run(job, go)}>
          {late === job ? 'Deleting…' : yes}
        </button>
      </div>
      {msg && (
        <p class="warn-text" role="alert">
          {msg}
        </p>
      )}
    </Sketch>
  );
}
const ACCOUNT_ASK = 'This deletes your account, every synced jar, color and bin, and any backed-up photos on the server. This phone keeps its own copy.';

export function ProfileScreen({ acct, profile, setProfile, quick, settings, setDefaults, sync, onSignIn, onSignOut, onDelete, storage, backup, onBackup, onAskWipe, onWipe, onExport, onImport }) {
  const [explain, explainSheet] = useExplain();
  const name = useDraft(profile.name, (t) => setProfile({ ...profile, name: t }));
  const [busy, run] = useBusy();
  const late = useLate(busy);
  const syncing = useLate(sync.busy); // each change starts a sync, and most of them take less than a blink
  const backing = useLate(backup.busy);
  const backsUp = profile.syncOn && !profile.backupOff;
  const deleteData = async () => {
    const r = await onDelete();
    if (r === 'fresh') return 'For safety, sign out, sign in again, then delete.';
    return r === 'ok' ? '' : 'Could not delete right now. Check the connection and try again.';
  };
  // The color picker folds away after a pick; a tap on the avatar or the color row opens it again.
  const [pickOpen, setPickOpen] = useState(false);
  const fold = useRef(null);
  // The fold fades and the content under it moves by transform (src/fold.js, FEEL.md section 12).
  // From the avatar, the open ends with a scroll that brings the picker into view (after the fold motion, FEEL.md F7).
  const togglePick = (scroll) =>
    flipFold(fold.current, pickOpen, setPickOpen, scroll ? () => fold.current && fold.current.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }) : null);
  const file = useRef(null);
  const set = (k) => (n) => setDefaults({ ...settings, [k]: n });
  const who = profile.name || (acct && (acct.name || acct.email)) || '';
  return (
    <main class="screen" data-soft>
      <ScreenHeader back={backTo('#/', { seed: 'back-p' })} title="your profile" />

      <section class="me-hero" aria-label="You">
        <button type="button" class="me-ball" aria-expanded={pickOpen ? 'true' : 'false'} aria-controls="yp-fold" aria-label={pickOpen ? 'Close the yarn color picker' : 'Change my yarn color'} onClick={() => togglePick(true)} data-testid="avatar-toggle">
          <YarnAvatar color={profile.color} size={96} />
        </button>
        <div class="hand me-name">{who ? `hi, ${who.split(' ')[0]}` : 'hi, dyer'}</div>
        <p class="note">{acct ? `Signed in as ${acct.email || acct.name}` : 'Not signed in. Everything stays on this phone.'}</p>
      </section>

      {!acct && (
        <Sketch class="card dashed acct" seed="acct" radius="lg" dashed data-testid="account-card">
          <h2>keep it on every phone</h2>
          <p class="note">Sign in to sync your shelf, journal and these settings. Optional: everything works without it.</p>
          <Btn onClick={() => run('signin', onSignIn)} aria-busy={busyOf(busy, 'signin')} seed="signin" class="google">
            <GoogleG /> Sign in with Google
          </Btn>
        </Sketch>
      )}

      <Sketch class="card" seed="you" radius="lg">
        <h2>you</h2>
        <label class="k muted" for="p-name">
          name
        </label>
        <Sketch class="search" seed="pname">
          <TextInput
            id="p-name"
            maxLength={40}
            placeholder={(acct && acct.name) || 'your name'}
            autoComplete="given-name"
            {...name}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
        </Sketch>
        <div class="k muted" id="color-h">
          yarn color
        </div>
        <button type="button" class="color-row" aria-expanded={pickOpen ? 'true' : 'false'} aria-controls="yp-fold" onClick={() => togglePick(false)} data-testid="color-row">
          <YarnAvatar color={profile.color} size={36} />
          <span class="grow num">{profile.color}</span>
          <span class="act">{pickOpen ? 'done' : 'change'}</span>
        </button>
        <div id="yp-fold" ref={fold} class={pickOpen ? 'yp-fold' : ''} hidden={!pickOpen}>
          {pickOpen && (
        <YarnPicker
          value={profile.color}
          recent={profile.recent}
          journal={quick.journal}
          shelf={quick.shelf}
          onEyedropper={() => nav.go('#/?pick=avatar')}
          onCommit={(hex) => setProfile({ ...profile, color: hex, colorSet: true, recent: pushRecent(profile.recent, hex) })}
          onPicked={() => toggleFold(fold.current, false, setPickOpen)}
        />
          )}
        </div>
      </Sketch>

      <Sketch class="card" seed="defaults" radius="lg">
        <h2>recipe defaults</h2>
        <p class="note">Every new recipe card starts with these. A saved color keeps its own.</p>
        <div class="fields">
          <Field id="d-yarn" label="Yarn" unit="g" value={settings.yarnG} onChange={set('yarnG')} explain={{ label: 'What is yarn weight?', onClick: () => explain('yarn', `${settings.yarnG} g`) }} />
          <Field id="d-dos" label="Depth" unit="%" value={settings.dosPct} max={MAX_DOS} onChange={set('dosPct')} explain={{ label: 'What is depth of shade?', onClick: () => explain('dos', `${settings.dosPct}%`) }} />
          <Field id="d-stock" label="Stock" unit="%" value={settings.stockPct} onChange={set('stockPct')} explain={{ label: 'What is stock solution?', onClick: () => explain('stock', `${settings.stockPct}%`) }} />
        </div>
        <div class="toggle" role="group" aria-label="Rounding">
          <Chip pressed={settings.rounding === 'notebook'} onClick={() => setDefaults({ ...settings, rounding: 'notebook' })}>
            notebook
          </Chip>
          <Chip pressed={settings.rounding === 'precise'} onClick={() => setDefaults({ ...settings, rounding: 'precise' })}>
            precise
          </Chip>
          <InfoBtn label="What is notebook or precise?" onClick={() => explain('rounding', roundingName(settings))} />
        </div>
      </Sketch>

      {acct && (
        <Sketch class="card" seed="syncc" radius="lg" data-soft>
          <h2>sync</h2>
          <div class="set-row">
            <label for="sw-sync">
              <b>Sync with my account</b>
              <span class="note" data-testid="sync-status">
                {!profile.syncOn ? 'off: changes stay on this phone' : syncing || (sync.busy && !sync.last) ? 'syncing…' : sync.error === 'busy' ? 'not synced yet, tries again soon' : sync.error ? 'offline, will sync later' : `synced ${ago(sync.last)}`}
              </span>
            </label>
            <Switch id="sw-sync" on={profile.syncOn} onChange={(v) => setProfile({ ...profile, syncOn: v })} label="Sync with my account" />
          </div>
          <p class="note">When it is on, it syncs by itself: after each change, when you open the app, and every 30 seconds while it is open.</p>
          {backup.available && (
            <div class="set-row">
              <label for="sw-backup">
                <b>Back up photos</b>
                <span class="note">{!profile.syncOn ? 'off while sync is off' : !profile.backupOff ? (backing || (backup.busy && !backup.last) ? 'backing up…' : backup.last ? `backed up ${ago(backup.last)}` : 'on') : 'off: new photos stay on this phone'}</span>
              </label>
              <Switch id="sw-backup" on={backsUp} onChange={onBackup} label="Back up photos" disabled={backup.wiping || !profile.syncOn} />
            </div>
          )}
          {backup.available && backsUp && backupNote(backup) && (
            <p class="note" data-testid="backup-note" role="status">
              {backupNote(backup)}
            </p>
          )}
          {backup.available && !backsUp && (
            <AskDelete job="wipe" label="Delete the backed-up photos" keep="Keep them" yes="Yes, delete them" ask={onAskWipe} remove={onWipe} busy={busy} run={run} />
          )}
        </Sketch>
      )}

      <Sketch class="card" seed="store" radius="lg">
        <h2>your journal on this phone</h2>
        <p class="note num" data-testid="storage-used">
          {storage ? `${storage.photos === 1 ? '1 photo' : `${storage.photos} photos`} and ${storage.crops} small crops · ${mb(storage.bytes)}` : 'Counting…'}
          {storage && storage.persisted != null && (storage.persisted ? ' · kept safe by the browser' : ' · the browser may clear it when space runs low')}
        </p>
        <p class="note">Export makes one zip with every color, bin and photo. Keep it as a backup or move it to a new phone.</p>
        <div class="acct-actions">
          <Btn seed="export" class="small" aria-busy={busyOf(busy, 'export')} onClick={() => run('export', onExport)}>
            {late === 'export' ? 'Making the zip…' : 'Export zip'}
          </Btn>
          <Btn seed="import" class="small" aria-busy={busyOf(busy, 'import')} onClick={() => file.current.click()}>
            {late === 'import' ? 'Reading the zip…' : 'Import zip'}
          </Btn>
          <input
            ref={file}
            type="file"
            accept=".zip,application/zip"
            class="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            data-testid="import-file"
            onChange={(e) => {
              const f = e.currentTarget.files && e.currentTarget.files[0];
              e.currentTarget.value = '';
              if (f) run('import', () => onImport(f));
            }}
          />
        </div>
      </Sketch>

      {acct && (
        <Sketch class="card" seed="acct-c" radius="lg" data-soft>
          <h2>account</h2>
          <Btn onClick={() => run('signout', onSignOut)} aria-busy={busyOf(busy, 'signout')} seed="sign-out" class="small">
            {late === 'signout' ? 'Signing out…' : 'Sign out'}
          </Btn>
          <AskDelete job="delete" label="Delete my data" keep="Keep it" yes="Yes, delete" ask={ACCOUNT_ASK} remove={deleteData} busy={busy} run={run} />
        </Sketch>
      )}
      <Sketch as="a" href="#/guide" seed="guide-link" class="btn small guide-link">
        <Doodle name="help" size={22} /> Guide: pictures and words
      </Sketch>
      <p class="note center">
        <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a>
      </p>
      {explainSheet}
    </main>
  );
}
