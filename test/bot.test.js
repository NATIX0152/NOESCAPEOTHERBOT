// Fait tourner les vraies commandes avec de faux objets Discord.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { ChannelType, PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { createAutomod } from '../src/automod.js';
import { commands, handleCommand } from '../src/commands/index.js';
import { createStore } from '../src/store.js';

let store, calls, guild, channel, moderator, target;

function makeMember(id, rank, permissions = 0n) {
  const user = { id, tag: `user${id}`, bot: false, send: async (t) => calls.push(['dm', id, t]) };
  return {
    id, user, guild, kickable: true, bannable: true, moderatable: true,
    roles: { highest: { rank, comparePositionTo: (o) => rank - o.rank } },
    permissionsIn: () => new PermissionsBitField(permissions),
    isCommunicationDisabled: () => false,
    kick: async () => calls.push(['kick', id]),
    timeout: async (ms) => calls.push(['timeout', id, ms]),
  };
}

beforeEach(() => {
  store = createStore(':memory:');
  calls = [];
  const logs = { send: async ({ embeds }) => calls.push(['log', embeds[0].data.title]) };
  guild = {
    id: 'g', name: 'Serveur', ownerId: 'owner', client: { user: { id: 'bot' } },
    channels: { fetch: async () => logs },
    members: { ban: async (id, o) => calls.push(['ban', id, o.deleteMessageSeconds]), fetch: async () => target },
  };
  const overwrites = new Map();
  channel = {
    id: 'c', guild, type: ChannelType.GuildText,
    permissionOverwrites: { cache: overwrites, edit: async (id, p) => calls.push(['overwrite', p]) },
    send: async ({ content }) => { calls.push(['notice', content]); return { delete: async () => {} }; },
  };
  store.setLogChannel('g', 'logs');
  moderator = makeMember('mod', 5);
  target = makeMember('cible', 1);
});

async function run(name, options = {}, { member = moderator, permissions } = {}) {
  let reply;
  const get = (k) => options[k] ?? null;
  await handleCommand({
    commandName: name, guild, guildId: 'g', channel, member,
    memberPermissions: new PermissionsBitField(permissions ?? commands.get(name).permission),
    inCachedGuild: () => true,
    deferReply: async () => {},
    editReply: async (r) => { reply = r.content; },
    options: {
      getString: get, getInteger: get, getBoolean: get, getChannel: get,
      getSubcommand: () => options.sub,
      getUser: (k) => options[k]?.user ?? null,
      getMember: get,
    },
  }, store);
  return reply;
}
const did = (type) => calls.filter((c) => c[0] === type);

test('les commandes sont valides, uniques et protégées', () => {
  assert.equal(commands.size, 25);
  const open = [];
  for (const c of commands.values()) {
    const wanted = c.permission === undefined ? null : String(c.permission);
    assert.equal(c.data.toJSON().default_member_permissions ?? null, wanted);
    if (!wanted) open.push(c.data.name);
  }
  assert.deepEqual(open.sort(), ['bug', 'classement', 'points', 'report', 'stats', 'succes', 'suggestion']);
});

test('ban : MP, bannissement, log', async () => {
  assert.match(await run('ban', { membre: target, supprimer: 2 }), /banni/);
  assert.deepEqual(did('ban'), [['ban', 'cible', 172_800]]);
  assert.deepEqual(did('log'), [['log', '🔨 Bannissement']]);
});

test('permission manquante, rang égal, soi-même, propriétaire : refus', async () => {
  assert.match(await run('ban', { membre: target }, { permissions: 0n }), /permission/);
  assert.match(await run('kick', { membre: makeMember('egal', 5) }), /égal ou supérieur/);
  assert.match(await run('kick', { membre: moderator }), /toi-même/);
  assert.match(await run('ban', { membre: makeMember('owner', 0) }), /propriétaire/);
  assert.equal(calls.length, 0);
});

test('mute : durée validée', async () => {
  assert.match(await run('mute', { membre: target, duree: 'nul' }), /invalide/);
  assert.match(await run('mute', { membre: target, duree: '29j' }), /28 jours/);
  assert.match(await run('mute', { membre: target, duree: '10m' }), /10m/);
  assert.deepEqual(did('timeout'), [['timeout', 'cible', 600_000]]);
});

test('warn : mute à 3, kick à 5', async () => {
  for (let i = 0; i < 2; i++) await run('warn', { membre: target });
  assert.equal(did('timeout').length, 0);
  assert.match(await run('warn', { membre: target }), /mute de 1h/);
  assert.equal(did('timeout').length, 1);
  await run('warn', { membre: target });
  assert.equal(did('kick').length, 0);
  assert.match(await run('warn', { membre: target }), /expulsion/);
  assert.equal(did('kick').length, 1);
});

test('unwarn : pas sur ses propres avertissements', async () => {
  const { id } = store.addWarning('g', 'mod', 'x', 'r');
  assert.match(await run('unwarn', { numero: id }), /toi-même/);
  const other = store.addWarning('g', 'cible', 'x', 'r');
  assert.match(await run('unwarn', { numero: other.id }), /retiré/);
  assert.equal(store.getWarnings('g', 'cible').length, 0);
});

test('unlock restaure les réglages précédents', async () => {
  channel.permissionOverwrites.cache.set('g', {
    allow: new PermissionsBitField(),
    deny: new PermissionsBitField(PermissionFlagsBits.SendMessages),
  });
  assert.match(await run('unlock'), /pas été verrouillé/);
  await run('lock');
  assert.match(await run('lock'), /déjà/);
  await run('unlock');
  assert.deepEqual(did('overwrite').at(-1)[1], { SendMessages: false, SendMessagesInThreads: null });
});

test('config : filtre et mots', async () => {
  await run('config', { sub: 'filtre', nom: 'spam', actif: false });
  await run('config', { sub: 'mot-ajouter', mot: 'Débile' });
  assert.match(await run('config', { sub: 'voir' }), /Anti-spam\*\* : ❌[\s\S]*debile/);
});

function message(content, member = target) {
  const m = {
    content, member, guild, channel, guildId: 'g', author: member.user, client: guild.client,
    inGuild: () => true, delete: async () => calls.push(['delete', content]),
  };
  return m;
}

test('auto-modération : invitation, mot interdit, spam, exemptions', async () => {
  const check = createAutomod(store);
  store.addWord('g', 'debile');
  await check(message('salut'));
  assert.equal(calls.length, 0);
  await check(message('discord.gg/abc'));
  await check(message('Débile !'), { edited: true });
  assert.equal(did('delete').length, 2);
  assert.equal(store.getWarnings('g', 'cible').length, 2);
  await check(message('discord.gg/abc', makeMember('staff', 3, PermissionFlagsBits.ManageMessages)));
  assert.equal(did('delete').length, 2);

  const spammer = makeMember('spammeur', 1);
  for (let i = 0; i < 5; i++) await check(message(`m${i}`, spammer));
  assert.equal(did('delete').length, 7);
  assert.equal(store.getWarnings('g', 'spammeur').length, 1);
  store.setFilter('g', 'invites', false);
  await check(message('discord.gg/abc'));
  assert.equal(did('delete').length, 7);
});
