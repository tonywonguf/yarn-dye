// Who can have an account. The addresses are in the Pages secret ALLOWED_EMAILS,
// with commas or spaces between them. Never in the repo and never in a log.
export const allowedList = (value) => new Set(String(value || '').toLowerCase().split(/[\s,]+/).filter((e) => e.includes('@')));

// The whole address, letter case aside: no rule for dots or plus signs, so a look-alike stays out.
export const mayCreate = (user, list) => user?.emailVerified === true && list.has(String(user.email).toLowerCase());

// Sync and backup of an account that exists. An empty list does not lock out the people who have an account: it makes no new account.
export const mayStore = (user, list) => list.size === 0 || mayCreate({ ...user, emailVerified: !!user?.emailVerified }, list);
