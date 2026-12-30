const UNITS = { s: 1000, m: 60_000, h: 3_600_000, j: 86_400_000, d: 86_400_000 };

/** Durée maximale d'une exclusion temporaire imposée par Discord. */
export const MAX_TIMEOUT = 28 * UNITS.j;

/** "10m", "1h30m", "2j" -> millisecondes, ou null si le format est invalide. */
export function parseDuration(text) {
  const input = text.toLowerCase().replace(/\s+/g, '');
  if (!/^(\d+[smhjd])+$/.test(input)) return null;
  let total = 0;
  for (const [, n, unit] of input.matchAll(/(\d+)([smhjd])/g)) total += Number(n) * UNITS[unit];
  return total > 0 ? total : null;
}

export function formatDuration(ms) {
  const parts = [];
  let rest = ms;
  for (const unit of ['j', 'h', 'm', 's']) {
    const n = Math.floor(rest / UNITS[unit]);
    if (n) parts.push(`${n}${unit}`);
    rest -= n * UNITS[unit];
  }
  return parts.join(' ') || '0s';
}
