/**
 * Looks like an email: something@domain.tld, without spaces. Checked without a regular
 * expression, which with this shape could take a long time on some inputs (backtracking).
 */
export function looksLikeEmail(value: string) {
  const at = value.indexOf('@');
  if (/\s/.test(value) || at <= 0 || at !== value.lastIndexOf('@')) return false;
  // The domain needs a "." with something before and after it
  return value.slice(at + 2, -1).includes('.');
}
