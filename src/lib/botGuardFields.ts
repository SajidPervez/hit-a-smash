/**
 * Field names shared by the hidden-captcha form fields (rendered client-side)
 * and the server-side bot check. Kept dependency-free so client components can
 * import the names without pulling server code into the client bundle.
 */

/** Honeypot text input: invisible to humans, irresistible to form-spam bots. */
export const HONEYPOT_FIELD = "website";

/** Server-render timestamp the timing check measures the fill duration from. */
export const FORM_ISSUED_AT_FIELD = "formIssuedAt";

/**
 * Faster than any human can fill a signup form. Bots that parse and submit
 * pages immediately land under this floor and get rejected.
 */
export const MIN_FORM_FILL_MS = 2000;

/**
 * Mints the server-side render timestamp the timing check measures against.
 * Wrapped in a plain function so server components stay pure per the React
 * render rules (the impure clock read lives here, not in the component body).
 */
export function newFormIssuedAt(): number {
  return Date.now();
}
