// Where the moon was in its cycle on a given date, so the story's moon has the shape it
// really had that night. Low-precision positions of the sun and the moon (the main terms
// of the standard series): good to about a degree, i.e. the right shape to the eye.
const RAD = Math.PI / 180;
const TAU = Math.PI * 2;

/**
 * Phase angle on a date: the moon's angle from the sun as seen from Earth.
 * @param {Date} date
 * @returns {number} radians, 0..2π: 0 = new moon, π/2 = first quarter, π = full, 3π/2 = last quarter
 */
export function moonPhaseAngle(date) {
  const d = (date.getTime() - Date.UTC(2000, 0, 1, 12)) / 864e5; // days since J2000.0
  const sin = (deg) => Math.sin(deg * RAD);
  const Ms = 357.528 + 0.9856003 * d; // sun's mean anomaly
  const sun = 280.46 + 0.9856474 * d + 1.915 * sin(Ms) + 0.02 * sin(2 * Ms);
  const Mm = 134.963 + 13.064993 * d; // moon's mean anomaly
  const D = 297.85 + 12.190749 * d; // mean elongation
  const F = 93.272 + 13.22935 * d; // argument of latitude
  const moon = 218.316 + 13.176396 * d
    + 6.289 * sin(Mm) - 1.274 * sin(Mm - 2 * D) + 0.658 * sin(2 * D)
    + 0.214 * sin(2 * Mm) - 0.186 * sin(Ms) - 0.114 * sin(2 * F);
  return ((((moon - sun) % 360) + 360) % 360) * RAD;
}

/** Fraction of the disc that is lit, 0..1. */
export const moonLit = (angle) => 0.5 - 0.5 * Math.cos(angle);

/** "Waxing crescent", "Full moon", … */
export function moonName(angle) {
  const deg = (((angle % TAU) + TAU) % TAU) / RAD;
  if (deg < 12 || deg > 348) return 'New moon';
  if (deg < 80) return 'Waxing crescent';
  if (deg < 100) return 'First quarter';
  if (deg < 168) return 'Waxing gibbous';
  if (deg < 192) return 'Full moon';
  if (deg < 260) return 'Waning gibbous';
  if (deg < 280) return 'Last quarter';
  return 'Waning crescent';
}

/**
 * The evening of a calendar date somewhere on Earth, as a moment in time.
 * @param {string|null} ymd 'YYYY-MM-DD'; null / invalid = today
 * @param {number} [hour] local hour of the evening (0–24)
 * @param {number} [utcOffset] hours ahead of UTC (India = 5.5)
 * @returns {{date: Date, given: boolean, label: string, year: number}}
 */
export function eveningOf(ymd, hour = 21, utcOffset = 5.5) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(ymd ?? '');
  const now = new Date(Date.now() + utcOffset * 36e5); // "now" on that clock, read with UTC getters
  const [y, mo, da] = m ? [+m[1], +m[2] - 1, +m[3]] : [now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()];
  const date = new Date(Date.UTC(y, mo, da, hour) - utcOffset * 36e5);
  const label = new Date(Date.UTC(y, mo, da)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return { date, given: !!m, label, year: y };
}
