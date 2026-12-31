// Yarn-ball avatar: a doodle ball of yarn with a loose thread end, in their color.
// Signed out it is an empty cream ball with a small plus, the way in to sign-in and the profile.
import { INK, inkOn } from '../ink.js';


export function YarnAvatar({ color, size = 36, empty = false }) {
  const fill = empty ? '#fffdf9' : color;
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" class="yarn-avatar" style="filter:url(#boil)">
      <path d="M27 32c3 2 6 2 8 0s1-5-1-5" fill="none" stroke={INK} stroke-width="2" stroke-linecap="round" />
      <circle cx="19" cy="19" r="14" fill={fill} stroke={INK} stroke-width="2.2" />
      <path d="M7 15c8-5 17-5 25 2M6 22c9-4 18-3 26 3M11 8c6 7 8 16 5 25M22 5c-2 9-1 18 5 26" fill="none" stroke={empty ? INK : inkOn(color)} stroke-opacity={empty ? 0.45 : 0.6} stroke-width="1.7" stroke-linecap="round" />
      {empty && (
        <g>
          <circle cx="32" cy="9" r="6.5" fill={INK} />
          <path d="M32 6v6M29 9h6" stroke="#fbf7f0" stroke-width="1.8" stroke-linecap="round" />
        </g>
      )}
    </svg>
  );
}

// The top-right button on every screen. Same size signed in and out, so nothing moves.
export function MeButton({ acct, profile }) {
  const label = acct ? `Your profile, signed in as ${profile.name || acct.name || acct.email}` : 'Sign in and profile';
  return (
    <a href="#/profile" class="me-btn" aria-label={label} data-testid="me-btn" data-state={acct ? 'in' : 'out'}>
      <YarnAvatar color={profile.color} empty={!acct} />
    </a>
  );
}
