import { PermissionFlagsBits, RESTJSONErrorCodes } from 'discord.js';
import { formatDuration, MAX_TIMEOUT, parseDuration } from '../duration.js';
import { assertCanTarget, auditReason, notify, sendLog, UserError } from '../moderation.js';
import { command, getReason, memberOption, reasonOption } from './helpers.js';

const GREEN = 0x57f287;

function getTarget(interaction, { mustBeMember = true } = {}) {
  const user = interaction.options.getUser('membre', true);
  const member = interaction.options.getMember('membre');
  if (!member && mustBeMember) throw new UserError("Cette personne n'est pas sur le serveur.");
  assertCanTarget(interaction.guild, interaction.member, user.id, member);
  return { user, member };
}

const tooHigh = () => new UserError('Je ne peux pas agir sur ce membre : vérifie mes permissions et place mon rôle au-dessus du sien.');

export default [
  {
    permission: PermissionFlagsBits.BanMembers,
    data: command('ban', 'Bannir un membre', PermissionFlagsBits.BanMembers)
      .addUserOption(memberOption)
      .addStringOption(reasonOption)
      .addIntegerOption((o) =>
        o
          .setName('supprimer')
          .setDescription('Supprimer ses messages des X derniers jours (0 à 7)')
          .setMinValue(0)
          .setMaxValue(7),
      ),
    async run(interaction, store) {
      const { guild, member: moderator } = interaction;
      const { user, member } = getTarget(interaction, { mustBeMember: false });
      if (member && !member.bannable) throw tooHigh();
      const reason = getReason(interaction);
      if (member) await notify(user, `🔨 Tu as été banni de **${guild.name}**. Raison : ${reason}`);
      await guild.members.ban(user.id, {
        reason: auditReason(moderator, reason),
        deleteMessageSeconds: (interaction.options.getInteger('supprimer') ?? 0) * 86_400,
      });
      await sendLog(store, guild, { action: '🔨 Bannissement', target: user, moderator, reason });
      return `🔨 **${user.tag}** a été banni.`;
    },
  },
  {
    permission: PermissionFlagsBits.BanMembers,
    data: command('unban', 'Débannir une personne', PermissionFlagsBits.BanMembers)
      .addStringOption((o) => o.setName('id').setDescription("L'identifiant de la personne").setRequired(true))
      .addStringOption(reasonOption),
    async run(interaction, store) {
      const { guild, member: moderator } = interaction;
      const id = interaction.options.getString('id', true).trim();
      if (!/^\d{17,20}$/.test(id)) throw new UserError('Identifiant invalide (17 à 20 chiffres attendus).');
      const reason = getReason(interaction);
      try {
        await guild.members.unban(id, auditReason(moderator, reason));
      } catch (error) {
        if (error.code === RESTJSONErrorCodes.UnknownBan) throw new UserError("Cette personne n'est pas bannie.");
        throw error;
      }
      await sendLog(store, guild, { action: '✅ Débannissement', color: GREEN, target: { id }, moderator, reason });
      return `✅ <@${id}> a été débanni.`;
    },
  },
  {
    permission: PermissionFlagsBits.KickMembers,
    data: command('kick', 'Expulser un membre', PermissionFlagsBits.KickMembers)
      .addUserOption(memberOption)
      .addStringOption(reasonOption),
    async run(interaction, store) {
      const { guild, member: moderator } = interaction;
      const { user, member } = getTarget(interaction);
      if (!member.kickable) throw tooHigh();
      const reason = getReason(interaction);
      await notify(user, `👢 Tu as été expulsé de **${guild.name}**. Raison : ${reason}`);
      await member.kick(auditReason(moderator, reason));
      await sendLog(store, guild, { action: '👢 Expulsion', target: user, moderator, reason });
      return `👢 **${user.tag}** a été expulsé.`;
    },
  },
  {
    permission: PermissionFlagsBits.ModerateMembers,
    data: command('mute', 'Rendre un membre muet', PermissionFlagsBits.ModerateMembers)
      .addUserOption(memberOption)
      .addStringOption((o) =>
        o.setName('duree').setDescription('Ex. : 10m, 1h30m, 2j (28j maximum)').setRequired(true),
      )
      .addStringOption(reasonOption),
    async run(interaction, store) {
      const { guild, member: moderator } = interaction;
      const { user, member } = getTarget(interaction);
      const ms = parseDuration(interaction.options.getString('duree', true));
      if (!ms) throw new UserError('Durée invalide. Exemples : `30s`, `10m`, `1h30m`, `2j`.');
      if (ms > MAX_TIMEOUT) throw new UserError('La durée maximale est de 28 jours.');
      if (!member.moderatable) throw tooHigh();
      const reason = getReason(interaction);
      const duration = formatDuration(ms);
      await member.timeout(ms, auditReason(moderator, reason));
      await notify(user, `🔇 Tu es muet sur **${guild.name}** pendant ${duration}. Raison : ${reason}`);
      await sendLog(store, guild, { action: '🔇 Mute', target: user, moderator, reason, details: `Durée : ${duration}` });
      return `🔇 **${user.tag}** est muet pendant ${duration}.`;
    },
  },
  {
    permission: PermissionFlagsBits.ModerateMembers,
    data: command('unmute', 'Rendre la parole à un membre', PermissionFlagsBits.ModerateMembers)
      .addUserOption(memberOption)
      .addStringOption(reasonOption),
    async run(interaction, store) {
      const { guild, member: moderator } = interaction;
      const { user, member } = getTarget(interaction);
      if (!member.isCommunicationDisabled()) throw new UserError("Ce membre n'est pas muet.");
      if (!member.moderatable) throw tooHigh();
      const reason = getReason(interaction);
      await member.timeout(null, auditReason(moderator, reason));
      await sendLog(store, guild, { action: '🔊 Fin du mute', color: GREEN, target: user, moderator, reason });
      return `🔊 **${user.tag}** peut de nouveau parler.`;
    },
  },
];
