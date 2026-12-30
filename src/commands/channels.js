import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { auditReason, sendLog, UserError } from '../moderation.js';
import { command, getReason, reasonOption } from './helpers.js';

const BLUE = 0x5865f2;
const LOCKED = ['SendMessages', 'SendMessagesInThreads'];

function assertLockable(channel) {
  if (![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)) {
    throw new UserError('Cette commande ne fonctionne que dans un salon textuel.');
  }
}

/** true = autorisé, false = refusé, null = neutre (format attendu par discord.js). */
function currentState(channel) {
  const overwrite = channel.permissionOverwrites.cache.get(channel.guild.id);
  return Object.fromEntries(
    LOCKED.map((p) => [p, overwrite?.allow.has(p) ? true : overwrite?.deny.has(p) ? false : null]),
  );
}

export default [
  {
    permission: PermissionFlagsBits.ManageMessages,
    data: command('clear', 'Supprimer des messages de ce salon', PermissionFlagsBits.ManageMessages)
      .addIntegerOption((o) =>
        o
          .setName('nombre')
          .setDescription('Nombre de messages (1 à 100)')
          .setRequired(true)
          .setMinValue(1)
          .setMaxValue(100),
      )
      .addUserOption((o) => o.setName('membre').setDescription('Seulement les messages de ce membre')),
    async run(interaction, store) {
      const { channel, guild, member: moderator } = interaction;
      const amount = interaction.options.getInteger('nombre', true);
      const user = interaction.options.getUser('membre');
      let messages = [...(await channel.messages.fetch({ limit: user ? 100 : amount })).values()];
      if (user) messages = messages.filter((m) => m.author.id === user.id).slice(0, amount);
      // "true" ignore les messages de plus de 14 jours, que Discord refuse de supprimer en masse.
      const deleted = messages.length ? (await channel.bulkDelete(messages, true)).size : 0;
      if (!deleted) throw new UserError('Aucun message à supprimer (ceux de plus de 14 jours sont ignorés).');
      await sendLog(store, guild, {
        action: '🧹 Messages supprimés',
        color: BLUE,
        target: user,
        moderator,
        details: `${deleted} message(s) dans <#${channel.id}>`,
      });
      return `🧹 ${deleted} message(s) supprimé(s).`;
    },
  },
  {
    permission: PermissionFlagsBits.ManageChannels,
    data: command('lock', 'Verrouiller ce salon', PermissionFlagsBits.ManageChannels).addStringOption(reasonOption),
    async run(interaction, store) {
      const { channel, guild, member: moderator } = interaction;
      assertLockable(channel);
      if (store.getLock(channel.id)) throw new UserError('Ce salon est déjà verrouillé.');
      const reason = getReason(interaction);
      const previous = currentState(channel);
      await channel.permissionOverwrites.edit(guild.id, Object.fromEntries(LOCKED.map((p) => [p, false])), {
        reason: auditReason(moderator, reason),
      });
      store.setLock(channel.id, previous);
      await sendLog(store, guild, { action: '🔒 Salon verrouillé', color: BLUE, moderator, reason, details: `<#${channel.id}>` });
      return '🔒 Salon verrouillé.';
    },
  },
  {
    permission: PermissionFlagsBits.ManageChannels,
    data: command('unlock', 'Déverrouiller ce salon', PermissionFlagsBits.ManageChannels),
    async run(interaction, store) {
      const { channel, guild, member: moderator } = interaction;
      // On remet les réglages d'avant /lock, pour ne pas ouvrir un salon qui était déjà fermé.
      const previous = store.getLock(channel.id);
      if (!previous) throw new UserError("Ce salon n'a pas été verrouillé avec /lock.");
      await channel.permissionOverwrites.edit(guild.id, previous, { reason: auditReason(moderator, 'Déverrouillage') });
      store.removeLock(channel.id);
      await sendLog(store, guild, { action: '🔓 Salon déverrouillé', color: BLUE, moderator, details: `<#${channel.id}>` });
      return '🔓 Salon déverrouillé.';
    },
  },
  {
    permission: PermissionFlagsBits.ManageChannels,
    data: command('slowmode', 'Régler le mode lent de ce salon', PermissionFlagsBits.ManageChannels).addIntegerOption((o) =>
      o
        .setName('secondes')
        .setDescription('Délai entre deux messages (0 pour désactiver, 21600 maximum)')
        .setRequired(true)
        .setMinValue(0)
        .setMaxValue(21_600),
    ),
    async run(interaction, store) {
      const { channel, guild, member: moderator } = interaction;
      const seconds = interaction.options.getInteger('secondes', true);
      await channel.setRateLimitPerUser(seconds, auditReason(moderator, 'Mode lent'));
      const text = seconds ? `Mode lent réglé sur ${seconds} s` : 'Mode lent désactivé';
      await sendLog(store, guild, { action: '🐌 Mode lent', color: BLUE, moderator, details: `${text} dans <#${channel.id}>` });
      return `🐌 ${text}.`;
    },
  },
];
