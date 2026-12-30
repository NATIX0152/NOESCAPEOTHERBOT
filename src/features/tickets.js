import { AttachmentBuilder, ButtonStyle, ChannelType, EmbedBuilder, OverwriteType, PermissionFlagsBits } from 'discord.js';
import { command } from '../commands/helpers.js';
import { sendLog, UserError } from '../moderation.js';
import { button, isStaff, row } from './helpers.js';

const permission = PermissionFlagsBits.ManageGuild;
const TYPES = { achat: '🛒 Problème d’achat', ban: '⚖️ Contester un ban', autre: '❓ Autre demande' };
const MAX_TRANSCRIPT = 1000;
const ACCESS = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.ReadMessageHistory,
  PermissionFlagsBits.AttachFiles,
];
const opening = new Set();

export const commands = [
  {
    permission,
    data: command('ticket-panneau', 'Publier ici le panneau pour ouvrir un ticket', permission),
    async run({ channel, guildId }, store) {
      if (!store.getSetting(guildId, 'role:staff')) throw new UserError('Règle d’abord le rôle staff avec `/config role`.');
      await channel.send({
        embeds: [
          new EmbedBuilder()
            .setTitle('🎫 Besoin d’aide ?')
            .setDescription('Choisis le sujet de ta demande. Un salon privé sera créé avec le staff.')
            .setColor(0x992d22),
        ],
        components: [row(...Object.entries(TYPES).map(([id, label]) => button(`ticket:open:${id}`, label)))],
      });
      return '✅ Panneau publié.';
    },
  },
];

async function openTicket({ guild, user }, store, type) {
  let existing = store.getUserTicket(guild.id, user.id);
  // Le salon a pu être supprimé pendant que le bot était arrêté.
  if (existing && !guild.channels.cache.has(existing.channel_id)) {
    store.removeTicket(existing.channel_id);
    existing = undefined;
  }
  if (existing) throw new UserError(`Tu as déjà un ticket ouvert : <#${existing.channel_id}>`);
  const staff = store.getSetting(guild.id, 'role:staff');
  if (!staff || !guild.roles.cache.has(staff)) throw new UserError('Le rôle staff n’est pas réglé (`/config role`).');
  const category = store.getSetting(guild.id, 'salon:tickets');
  const channel = await guild.channels.create({
    name: `ticket-${user.username}`.slice(0, 100),
    type: ChannelType.GuildText,
    parent: guild.channels.cache.has(category) ? category : null,
    permissionOverwrites: [
      { id: guild.id, type: OverwriteType.Role, deny: [PermissionFlagsBits.ViewChannel] },
      { id: staff, type: OverwriteType.Role, allow: ACCESS },
      { id: user.id, type: OverwriteType.Member, allow: ACCESS },
      { id: guild.client.user.id, type: OverwriteType.Member, allow: ACCESS },
    ],
  });
  store.addTicket(channel.id, guild.id, user.id, type);
  await channel.send({
    content: `<@${user.id}> <@&${staff}>`,
    allowedMentions: { users: [user.id], roles: [staff] },
    embeds: [
      new EmbedBuilder()
        .setTitle(TYPES[type])
        .setDescription('Explique ta demande avec le plus de détails possible, dont ton pseudo Roblox. Ne donne jamais ton mot de passe.')
        .setColor(0x992d22),
    ],
    components: [row(button('ticket:close', 'Fermer le ticket', ButtonStyle.Danger))],
  });
  return `✅ Ton ticket est ouvert : <#${channel.id}>`;
}

function getClosableTicket({ channel, member, user }, store) {
  const ticket = store.getTicket(channel.id);
  if (!ticket) throw new UserError("Ce salon n'est pas un ticket.");
  if (ticket.user_id !== user.id && !isStaff(member, store)) throw new UserError('Réservé au staff et à l’auteur du ticket.');
  return ticket;
}

async function buildTranscript(channel) {
  const lines = [];
  let before;
  while (lines.length < MAX_TRANSCRIPT) {
    const page = await channel.messages.fetch({ limit: 100, before });
    for (const m of page.values()) {
      const files = [...m.attachments.values()].map((a) => ` [fichier : ${a.name}]`).join('');
      lines.push(`[${m.createdAt.toISOString()}] ${m.author.tag} : ${m.content}${files}`);
    }
    if (page.size < 100) break;
    before = page.lastKey();
  }
  return lines.reverse().join('\n');
}

export const components = {
  'ticket:open': {
    async run(interaction, store, [type]) {
      // Évite deux tickets en cas de double clic, le temps que le salon soit créé.
      const key = `${interaction.guildId}:${interaction.user.id}`;
      if (opening.has(key)) throw new UserError('Ton ticket est en cours de création.');
      opening.add(key);
      try {
        return await openTicket(interaction, store, type);
      } finally {
        opening.delete(key);
      }
    },
  },
  'ticket:close': {
    async run(interaction, store) {
      getClosableTicket(interaction, store);
      return {
        content: 'Fermer ce ticket ? Le salon sera supprimé.',
        components: [row(button('ticket:confirm', 'Oui, fermer', ButtonStyle.Danger))],
      };
    },
  },
  'ticket:confirm': {
    async run(interaction, store) {
      const { channel, guild, member } = interaction;
      const ticket = getClosableTicket(interaction, store);
      const transcript = await buildTranscript(channel);
      const saved = await sendLog(store, guild, {
        action: '🎫 Ticket fermé',
        color: 0x5865f2,
        target: { id: ticket.user_id },
        moderator: member,
        details: TYPES[ticket.type],
        files: [new AttachmentBuilder(Buffer.from(transcript, 'utf8'), { name: `${channel.name}.txt` })],
      });
      if (!saved) throw new UserError('Impossible de sauvegarder la conversation dans les logs : le ticket reste ouvert.');
      await channel.delete();
      store.removeTicket(channel.id);
    },
  },
};
