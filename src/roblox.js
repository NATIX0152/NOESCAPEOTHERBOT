import { UserError } from './moderation.js';

const CLOUD = 'https://apis.roblox.com/cloud/v2';
export const LEADERBOARD_STORE = 'ClassementDiscord';
export const BADGES_STORE = 'SuccesDiscord';

export function createRoblox({ placeId, apiKey, adminGuildId, fetch = globalThis.fetch }) {
  let universe;

  /** Renvoie null sur une erreur 404. */
  async function request(url, { method = 'GET', body, auth = false } = {}) {
    if (auth && !apiKey) throw new UserError('La clé Roblox n’est pas réglée (ROBLOX_API_KEY dans .env).');
    const headers = {};
    if (auth) headers['x-api-key'] = apiKey;
    if (body) headers['content-type'] = 'application/json';
    let response;
    try {
      response = await fetch(url, {
        method,
        headers,
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      console.warn(`Roblox injoignable : ${error.message}`);
      throw new UserError('Roblox ne répond pas. Réessaie plus tard.');
    }
    if (response.status === 404) return null;
    if (!response.ok) {
      console.warn(`Roblox ${response.status} sur ${new URL(url).pathname} : ${(await response.text()).slice(0, 300)}`);
      if ([401, 403].includes(response.status)) throw new UserError('Roblox refuse l’accès : vérifie la clé API et ses permissions.');
      if (response.status === 429) throw new UserError('Trop de demandes à Roblox. Réessaie dans une minute.');
      throw new UserError(`Erreur Roblox (${response.status}). Réessaie plus tard.`);
    }
    return response.json();
  }

  async function getUniverse() {
    if (!placeId) throw new UserError('Le jeu n’est pas réglé (ROBLOX_PLACE_ID dans .env).');
    universe ??= (await request(`https://apis.roblox.com/universes/v1/places/${encodeURIComponent(placeId)}/universe`))?.universeId;
    if (!universe) throw new UserError('Jeu introuvable : vérifie ROBLOX_PLACE_ID dans .env.');
    return universe;
  }

  return {
    enabled: Boolean(placeId),
    placeId,
    /** La clé agit sur TON jeu : seul ton serveur Discord doit pouvoir bannir avec. */
    canAdminister: (guildId) => Boolean(adminGuildId) && guildId === adminGuildId,

    async getStats() {
      const result = await request(`https://games.roblox.com/v1/games?universeIds=${await getUniverse()}`);
      if (!result?.data?.[0]) throw new UserError('Statistiques introuvables.');
      return result.data[0];
    },
    async findUser(name) {
      if (!/^\w{3,20}$/.test(name)) throw new UserError('Pseudo Roblox invalide.');
      const result = await request('https://users.roblox.com/v1/usernames/users', {
        method: 'POST',
        body: { usernames: [name], excludeBannedUsers: false },
      });
      if (!result?.data?.[0]) throw new UserError(`Le joueur « ${name} » n’existe pas sur Roblox.`);
      return result.data[0];
    },
    /** durationMs null = définitif. */
    async setBan(userId, { active, durationMs = null, displayReason = '', privateReason = '' }) {
      const gameJoinRestriction = { active };
      if (active) {
        Object.assign(gameJoinRestriction, { displayReason, privateReason, excludeAltAccounts: false });
        if (durationMs) gameJoinRestriction.duration = `${Math.floor(durationMs / 1000)}s`;
      }
      const url = `${CLOUD}/universes/${await getUniverse()}/user-restrictions/${userId}?updateMask=gameJoinRestriction`;
      if (!(await request(url, { method: 'PATCH', auth: true, body: { gameJoinRestriction } }))) {
        throw new UserError('Roblox n’a pas trouvé ce joueur ou ce jeu.');
      }
    },
    async getLeaderboard() {
      const query = new URLSearchParams({ maxPageSize: '10', orderBy: 'value desc' });
      const result = await request(
        `${CLOUD}/universes/${await getUniverse()}/ordered-data-stores/${LEADERBOARD_STORE}/scopes/global/entries?${query}`,
        { auth: true },
      );
      const entries = result?.orderedDataStoreEntries ?? [];
      if (!entries.length) return [];
      const users = await request('https://users.roblox.com/v1/users', {
        method: 'POST',
        body: { userIds: entries.map((e) => Number(e.id)), excludeBannedUsers: false },
      });
      const names = new Map((users?.data ?? []).map((u) => [String(u.id), u.name]));
      return entries.map((e) => ({ name: names.get(e.id) ?? `Joueur ${e.id}`, value: Number(e.value) }));
    },
    /** { obtenus: [noms], total }, ou null si le joueur n'est pas encore passé en jeu. */
    async getBadges(userId) {
      const entry = await request(`${CLOUD}/universes/${await getUniverse()}/data-stores/${BADGES_STORE}/entries/${userId}`, {
        auth: true,
      });
      return entry?.value ?? null;
    },
  };
}
