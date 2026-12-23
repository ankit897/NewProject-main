/**
 * The shop's one configured Instagram username. The detail page shows it as `@username`
 * and **Open Instagram** links to its ordinary HTTPS profile page. The address is always
 * built here from a validated username, never taken from an owner-supplied URL.
 *
 * `yourbagshop` is a placeholder, not a claimed account. Verify the real handle with the
 * owner before launch and set it as `VITE_INSTAGRAM_USERNAME`.
 */
export const placeholderInstagramUsername = 'yourbagshop';

/**
 * Instagram usernames: 1–30 letters, digits, periods or underscores, not starting or
 * ending with a period and without two periods in a row.
 */
const instagramUsername = /^(?!\.)(?!.*\.\.)(?!.*\.$)[A-Za-z0-9._]{1,30}$/;

/** Reads the configured username. Unset means the placeholder; anything malformed is refused. */
export function parseInstagramUsername(value: string | undefined): string {
  if (value === undefined || value === '') return placeholderInstagramUsername;
  const bare = value.startsWith('@') ? value.slice(1) : value;
  if (!instagramUsername.test(bare)) {
    throw new Error('Set VITE_INSTAGRAM_USERNAME to an Instagram username: letters, digits, periods or underscores, at most 30.');
  }
  return bare;
}

/** The handle as visitors read it. */
export function displayHandle(username: string): string {
  return `@${parseInstagramUsername(username)}`;
}

/** The shop's ordinary web profile. The visitor writes, attaches and sends any message there. */
export function instagramProfileUrl(username: string): string {
  return `https://www.instagram.com/${parseInstagramUsername(username)}/`;
}
