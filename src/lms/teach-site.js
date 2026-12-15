// The teaching tools (the teacher login and desk, teaching mode, class progress) are an internal
// tool and open only at teach.makershop.in. Elsewhere they send you there. On this computer
// (localhost) everything stays open, for building and testing.
export const TEACH_HOST = 'teach.makershop.in';

export const teachSite = location.hostname === TEACH_HOST || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

/** The address of a teaching page: on teach.makershop.in, or here when this is that site. */
export const teachUrl = (path) => (teachSite ? path : `https://${TEACH_HOST}${path}`);

/** Moves this page to teach.makershop.in, keeping the rest of the address. True if it did. */
export function toTeachSite() {
  if (teachSite) return false;
  location.replace(`https://${TEACH_HOST}${location.pathname}${location.search}${location.hash}`);
  return true;
}
