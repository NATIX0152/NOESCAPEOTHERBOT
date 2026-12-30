import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { Collection, PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { createAutomod } from '../src/automod.js';
import { handleCommand, handleComponent } from '../src/commands/index.js';
import { createRoblox } from '../src/roblox.js';
import { createStore } from '../src/store.js';

let store, guild, sent, channels, n = 0;

function makeChannel(id, extra = {}) {
  const channel = {
    id, name: id, guild, parentId: null, deleted: false,
    send: async (p) => {
      const m = { id: `m${++n}`, channel, ...p, react: async (e) => sent.push(['react', e]), edit: async (e) => Object.assign(m, e) };
      sent.push([id, m]);
      return m;
    },
    delete: async () => { channel.deleted = true; },
    ...extra,
  };
  channels.set(id, channel);
  return channel;
}
function makeMember(id, { perms = 0n, roles = [] } = {}) {
  const cache = new Set(roles);
  return {
    id, guild, displayName: id, user: { id, tag: id, username: id, send: async () => {} },
    permissions: new PermissionsBitField(perms), permissionsIn: () => new PermissionsBitField(perms),
    roles: { cache, highest: { comparePositionTo: () => 1 }, add: async (r) => cache.add(r), remove: async (r) => cache.delete(r) },
  };
}
const role = (perms = 0n) => ({ id: 'annonces', editable: true, permissions: new PermissionsBitField(perms) });

beforeEach(() => {
  store = createStore(':memory:');
  sent = [];
  channels = new Map();
  guild = {
    id: 'g', name: 'S', ownerId: 'owner', client: { user: { id: 'bot' } },
    roles: { cache: new Map([['staff', { id: 'staff' }]]) },
    channels: {
      cache: channels,
      fetch: async (id) => channels.get(id),
      create: async (o) => { sent.push(['create', o]); return makeChannel(`t${++n}`, o); },
    },
  };
});

async function call(kind, id, member, extra = {}, roblox) {
  const out = {};
  const { options = {}, fields = {}, ...rest } = extra;
  const get = (k) => options[k] ?? null;
  await (kind === 'cmd' ? handleCommand : handleComponent)({
    [kind === 'cmd' ? 'commandName' : 'customId']: id,
    guild, guildId: 'g', member, user: member.user, memberPermissions: member.permissions,
    inCachedGuild: () => true,
    deferReply: async () => {},
    editReply: async (r) => { out.reply = r.content; },
    reply: async (r) => { out.reply = r.content; },
    update: async (r) => { out.update = r; },
    showModal: async (m) => { out.modal = m.toJSON(); },
    options: { getString: get, getBoolean: get, getChannel: get, getRole: get, getSubcommand: () => options.sub },
    fields: { getTextInputValue: (k) => fields[k] ?? '' },
    ...rest,
  }, store, roblox);
  return out;
}

test('signalement : formulaire, envoi, délai, traitement réservé au staff', async () => {
  const player = makeMember('joueur1');
  assert.match((await call('cmd', 'bug', player)).reply, /pas encore réglés/);
  makeChannel('sig');
  store.setSetting('g', 'salon:signalements', 'sig');
  const { modal } = await call('cmd', 'bug', player);
  assert.equal(modal.custom_id, 'report:send:bug');
  assert.match((await call('ui', modal.custom_id, player, { fields: { resume: 'a', details: 'b' } })).reply, /Merci/);
  assert.match((await call('cmd', 'report', player)).reply, /Attends/);
  const message = sent[0][1];
  assert.match((await call('ui', 'report:done', player, { message })).reply, /staff/);
  await call('ui', 'report:done', makeMember('s', { roles: ['staff'] }), { message }); // rôle staff pas réglé
  assert.equal(message.components.length, 1);
  store.setSetting('g', 'role:staff', 'staff');
  await call('ui', 'report:done', makeMember('s', { roles: ['staff'] }), { message });
  assert.equal(message.components.length, 0);
});

test('suggestion : filtres et votes', async () => {
  makeChannel('sug');
  store.setSetting('g', 'salon:suggestions', 'sug');
  const m = makeMember('joueur2');
  assert.match((await call('cmd', 'suggestion', m, { options: { idee: 'discord.gg/x' } })).reply, /invitation/);
  assert.match((await call('cmd', 'suggestion', m, { options: { idee: 'un hôpital' } })).reply, /publiée/);
  assert.deepEqual(sent.slice(1), [['react', '👍'], ['react', '👎']]);
});

test('ticket : privé, unique, fermeture avec sauvegarde', async () => {
  const player = makeMember('joueur3');
  store.setSetting('g', 'role:staff', 'staff');
  const both = await Promise.all([call('ui', 'ticket:open:achat', player), call('ui', 'ticket:open:achat', player)]);
  assert.equal(sent.filter((s) => s[0] === 'create').length, 1);
  assert.match(both[1].reply, /en cours/);
  assert.match((await call('ui', 'ticket:open:ban', player)).reply, /déjà/);
  assert.deepEqual(sent[0][1].permissionOverwrites[0].deny, [PermissionFlagsBits.ViewChannel]);

  const channel = channels.get(store.getUserTicket('g', 'joueur3').channel_id);
  channel.messages = { fetch: async () => new Collection([['1', { createdAt: new Date(0), author: { tag: 'x' }, content: 'aide', attachments: new Collection() }]]) };
  assert.match((await call('ui', 'ticket:confirm', makeMember('intrus'), { channel })).reply, /Réservé/);
  store.setLogChannel('g', 'absent');
  assert.match((await call('ui', 'ticket:confirm', player, { channel })).reply, /reste ouvert/);
  assert.equal(channel.deleted, false);
  makeChannel('logs');
  store.setLogChannel('g', 'logs');
  await call('ui', 'ticket:confirm', player, { channel });
  assert.match(sent.at(-1)[1].files[0].attachment.toString(), /x : aide/);
  assert.equal(channel.deleted, true);
  assert.equal(store.getUserTicket('g', 'joueur3'), undefined);
});

test('annonce : mention, rôle à prendre, rôle dangereux refusé', async () => {
  const admin = makeMember('admin', { perms: PermissionFlagsBits.ManageGuild });
  makeChannel('ann');
  store.setSetting('g', 'salon:annonces', 'ann');
  const danger = await call('cmd', 'config', admin, { options: { sub: 'role', usage: 'annonces', role: role(PermissionFlagsBits.BanMembers) } });
  assert.match(danger.reply, /sans pouvoir/);
  await call('cmd', 'config', admin, { options: { sub: 'role', usage: 'annonces', role: role() } });
  await call('ui', 'annonce:publier:1', admin, { fields: { titre: 'T', texte: 'X' } });
  assert.deepEqual(sent.at(-1)[1].allowedMentions, { roles: ['annonces'] });
  assert.match((await call('ui', 'annonce:publier:1', makeMember('x'))).reply, /permission/);

  const player = makeMember('p');
  guild.roles.cache.set('annonces', role());
  await call('ui', 'annonce:role', player);
  assert.ok(player.roles.cache.has('annonces'));
  await call('ui', 'annonce:role', player);
  assert.ok(!player.roles.cache.has('annonces'));
  guild.roles.cache.set('annonces', role(PermissionFlagsBits.Administrator));
  await call('ui', 'annonce:role', player);
  assert.ok(!player.roles.cache.has('annonces'));
});

test('spoiler : masqué, sauf si déjà caché ou dans le salon permis', async () => {
  const check = createAutomod(store);
  const channel = makeChannel('general');
  store.addSpoiler('g', 'fin secrete');
  let deleted = 0;
  const say = (content, ch = channel) => {
    const member = makeMember('bavard');
    return check({
      content, member, guild, channel: ch, guildId: 'g', author: member.user, client: guild.client,
      attachments: new Collection(), inGuild: () => true, delete: async () => { deleted++; },
    }, { edited: true });
  };
  await say('||la fin secrète||');
  await say('rien');
  assert.equal(deleted, 0);
  await say('la fin secrète est || nulle');
  assert.equal(deleted, 1);
  assert.equal(sent[0][1].embeds[0].data.description, '||la fin secrète est  nulle||');
  store.setSetting('g', 'salon:spoilers', 'libre');
  await say('la fin secrète', makeChannel('libre'));
  assert.equal(deleted, 1);
  assert.equal(store.getWarnings('g', 'bavard').length, 0);
});

test('monstre : un seul gagnant', async () => {
  makeChannel('ev');
  store.setSetting('g', 'salon:evenements', 'ev');
  await call('cmd', 'monstre', makeMember('admin', { perms: PermissionFlagsBits.ManageGuild }));
  const message = sent[0][1];
  await Promise.all(['a', 'b'].map((id) => call('ui', 'monstre:repousser', makeMember(id), { message })));
  const top = store.topPoints('g');
  assert.equal(top.length, 1);
  assert.equal(top[0].user_id, 'a');
  assert.match((await call('cmd', 'points', makeMember('a'))).reply, /<@a>/);
});

function fakeRoblox(options = {}) {
  const requests = [];
  const answers = {
    '/universes/v1/places/42/universe': { universeId: 7 },
    '/v1/games': { data: [{ name: 'Jeu', playing: 3, visits: 1000, favoritedCount: 5 }] },
    '/v1/usernames/users': { data: [{ id: 99, name: 'Tricheur_1' }] },
    '/v1/users': { data: [{ id: 99, name: 'Pro' }] },
    '/cloud/v2/universes/7/user-restrictions/99': {},
    '/cloud/v2/universes/7/ordered-data-stores/ClassementDiscord/scopes/global/entries': {
      orderedDataStoreEntries: [{ id: '99', value: 12 }, { id: '5', value: 3 }],
    },
    '/cloud/v2/universes/7/data-stores/SuccesDiscord/entries/99': { value: { obtenus: ['Survivant'], total: 4 } },
  };
  const fetch = async (url, init) => {
    const u = new URL(url);
    requests.push({ u, ...init, body: init.body && JSON.parse(init.body) });
    const body = answers[u.pathname];
    return { ok: !!body, status: body ? 200 : 404, json: async () => body, text: async () => '' };
  };
  return { requests, roblox: createRoblox({ placeId: '42', apiKey: 'cle', adminGuildId: 'g', fetch, ...options }) };
}

test('Roblox : gameban, classement, succès, stats', async () => {
  const { requests, roblox } = fakeRoblox();
  const mod = makeMember('mod', { perms: PermissionFlagsBits.BanMembers });
  const ban = (options, r = roblox) => call('cmd', 'gameban', mod, { options }, r);
  assert.match((await ban({ pseudo: 'Tricheur_1', duree: 'x' })).reply, /invalide/);
  assert.equal(requests.length, 0);
  assert.match((await ban({ pseudo: 'Tricheur_1', duree: '2h', raison: 'triche' })).reply, /banni/);
  const patch = requests.at(-1);
  assert.equal(patch.method, 'PATCH');
  assert.equal(patch.u.search, '?updateMask=gameJoinRestriction');
  assert.equal(patch.headers['x-api-key'], 'cle');
  assert.equal(patch.body.gameJoinRestriction.duration, '7200s');
  await ban({ pseudo: 'Tricheur_1' });
  assert.ok(!('duration' in requests.at(-1).body.gameJoinRestriction));
  // La clé ne part que vers l'API Open Cloud.
  for (const r of requests) if (r.headers['x-api-key']) assert.match(r.u.pathname, /^\/cloud\//);

  for (const adminGuildId of ['autre', undefined, '']) {
    const other = fakeRoblox({ adminGuildId });
    assert.match((await ban({ pseudo: 'Tricheur_1' }, other.roblox)).reply, /DISCORD_GUILD_ID/);
    assert.equal(other.requests.length, 0);
  }
  const player = makeMember('p');
  assert.match((await call('cmd', 'classement', player, {}, roblox)).reply, /1\.\*\* Pro : 12\n\*\*2\.\*\* Joueur 5 : 3/);
  assert.match((await call('cmd', 'succes', player, { options: { pseudo: 'Tricheur_1' } }, roblox)).reply, /1\/4 succès\n🏅 Survivant/);
  assert.equal((await roblox.getStats()).playing, 3);
  assert.match((await call('cmd', 'stats', player, {}, createRoblox({}))).reply, /ROBLOX_PLACE_ID/);
});
