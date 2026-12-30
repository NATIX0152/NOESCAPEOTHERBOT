const INVITE = /(?:discord\.gg|discord(?:app)?\.com\/invite)\/[\w-]+/i;

export const hasInvite = (text) => INVITE.test(text);

/** Minuscules et sans accents, pour que "Idiôt" corresponde à "idiot". */
export const normalize = (text) =>
  text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** Renvoie le premier mot interdit trouvé (mot entier uniquement), sinon null. */
export function findBannedWord(text, words) {
  const content = normalize(text);
  for (const word of words) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'u').test(content)) return word;
  }
  return null;
}

/** Détecte `limit` messages d'un même membre en moins de `windowMs`. */
export class SpamTracker {
  constructor({ limit = 5, windowMs = 5000 } = {}) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.recent = new Map();
  }

  /** Renvoie les messages à supprimer si c'est du spam, sinon null. */
  add(key, message, now = Date.now()) {
    const entries = (this.recent.get(key) ?? []).filter((e) => now - e.at < this.windowMs);
    entries.push({ at: now, message });
    if (entries.length >= this.limit) {
      this.recent.delete(key);
      return entries.map((e) => e.message);
    }
    this.recent.set(key, entries);
    return null;
  }

  /** Oublie les membres inactifs pour ne pas remplir la mémoire. */
  prune(now = Date.now()) {
    for (const [key, entries] of this.recent) {
      if (now - entries.at(-1).at >= this.windowMs) this.recent.delete(key);
    }
  }
}
