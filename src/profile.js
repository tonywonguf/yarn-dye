// Profile: a name, the color of their yarn-ball avatar, and the switches for sync and photo backup.
// The recipe defaults (yarn grams, depth, stock, rounding) live in the settings store and sync with it.
import { cleanSettings } from './store.js';
import { normalizeHex } from './ink.js';

// Calm dye colors that read well on cream, with ink outlines.
export const AVATAR_COLORS = ['#E5197E', '#F26B5B', '#FFC20E', '#7BC47F', '#00A3B4', '#5B7FD1', '#9B6BC7', '#C98B5A'];

// Same account id, same color, on every phone. FNV-1a over the id.
export function defaultColor(id) {
  if (!id) return AVATAR_COLORS[0];
  let h = 0x811c9dc5;
  for (const ch of String(id)) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

const HEX = /^#[0-9A-F]{6}$/;
export function cleanProfile(p, accountId) {
  const v = p && typeof p === 'object' ? p : {};
  const color = typeof v.color === 'string' && HEX.test(v.color.toUpperCase()) ? v.color.toUpperCase() : defaultColor(accountId);
  return {
    name: String(v.name ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40),
    color,
    colorSet: v.colorSet === true && color === (v.color || '').toUpperCase(),
    syncOn: v.syncOn !== false,
    backupOff: v.backupOff === true, // photo backup is on by default after sign-in (the old backupOn field is ignored)
    recent: Array.isArray(v.recent) ? [...new Set(v.recent.map(normalizeHex).filter(Boolean))].slice(0, 5) : [],
  };
}

// The synced form: one item with id 'profile'. Backup stays per phone (photos differ per phone).
export function toPref(profile, settings) {
  const s = cleanSettings(settings);
  return { id: 'profile', name: profile.name, color: profile.colorSet ? profile.color : null, yarnG: s.yarnG, dosPct: s.dosPct, stockPct: s.stockPct, rounding: s.rounding };
}
export function fromPref(pref, profile, settings, accountId) {
  if (!pref) return { profile, settings };
  const p = cleanProfile({ ...profile, name: pref.name ?? profile.name, color: pref.color || (profile.colorSet ? profile.color : null), colorSet: !!pref.color || profile.colorSet }, accountId);
  const s = cleanSettings({ ...settings, yarnG: pref.yarnG, dosPct: pref.dosPct, stockPct: pref.stockPct, rounding: pref.rounding });
  return { profile: p, settings: s };
}

// The question before the photos in the private backup go away. only: the pictures there that this phone does not have.
export function wipeText(only) {
  const lose = only ? ` ${only} ${only === 1 ? 'picture in it is' : 'pictures in it are'} not on this phone, and you can lose ${only === 1 ? 'it' : 'them'}. Turn photo backup on to get ${only === 1 ? 'it' : 'them'} first.` : '';
  return `This deletes every photo in your private backup.${lose} The photos on this phone stay. Another phone with photo backup on sends its photos again.`;
}

// A calm note for the profile when the backup is near its free limit, or when files could not go up.
export function backupNote(state) {
  const s = state || {};
  if (s.failed > 0 && s.limit > 0 && s.bytes >= s.limit * 0.95) return 'The photo backup is full. New photos stay on this phone. Export a zip to keep them safe.';
  if (s.limit > 0 && s.bytes >= s.limit * 0.8)
    return `The photo backup is almost full (${Math.round(s.bytes / 1048576)} of ${Math.round(s.limit / 1048576)} MB). New photos may stay on this phone only.`;
  if (s.failed > 0) return s.failed === 1 ? '1 photo is waiting to back up. It tries again later.' : `${s.failed} photos are waiting to back up. They try again later.`;
  return '';
}
