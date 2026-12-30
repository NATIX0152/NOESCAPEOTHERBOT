import { PermissionFlagsBits } from 'discord.js';
import { assertCanTarget, sendLog, UserError, warnMember } from '../moderation.js';
import { command, getReason, memberOption, reasonOption } from './helpers.js';

const permission = PermissionFlagsBits.ModerateMembers;
const SHOWN = 10;

export default [
  {
    permission,
    data: command('warn', 'Avertir un membre', permission).addUserOption(memberOption).addStringOption(reasonOption),
    async run(interaction, store) {
      const user = interaction.options.getUser('membre', true);
      const member = interaction.options.getMember('membre');
      if (!member) throw new UserError("Cette personne n'est pas sur le serveur.");
      if (user.bot) throw new UserError("Impossible d'avertir un bot.");
      assertCanTarget(interaction.guild, interaction.member, user.id, member);
      const { id, count, sanction } = await warnMember(store, member, interaction.member, getReason(interaction));
      return `⚠️ **${user.tag}** a été averti (n°${id}, total : ${count}).${sanction ? ` Sanction automatique : ${sanction}.` : ''}`;
    },
  },
  {
    permission,
    data: command('warnings', "Voir les avertissements d'un membre", permission).addUserOption(memberOption),
    async run(interaction, store) {
      const user = interaction.options.getUser('membre', true);
      const warnings = store.getWarnings(interaction.guildId, user.id);
      if (!warnings.length) return `**${user.tag}** n'a aucun avertissement.`;
      const lines = warnings.slice(0, SHOWN).map((w) => {
        const reason = w.reason.length > 100 ? `${w.reason.slice(0, 99)}…` : w.reason;
        return `**n°${w.id}** <t:${Math.floor(w.created_at / 1000)}:d> par <@${w.moderator_id}> : ${reason}`;
      });
      const more = warnings.length > SHOWN ? ` (les ${SHOWN} plus récents)` : '';
      return `Avertissements de **${user.tag}** : ${warnings.length}${more}\n${lines.join('\n')}`;
    },
  },
  {
    permission,
    data: command('unwarn', 'Retirer un avertissement', permission).addIntegerOption((o) =>
      o.setName('numero').setDescription("Le numéro de l'avertissement (voir /warnings)").setRequired(true).setMinValue(1),
    ),
    async run(interaction, store) {
      const { guild, member: moderator } = interaction;
      const id = interaction.options.getInteger('numero', true);
      const warning = store.getWarning(guild.id, id);
      if (!warning) throw new UserError(`L'avertissement n°${id} n'existe pas.`);
      // Le membre a pu quitter le serveur : dans ce cas il n'y a pas de rang à comparer.
      const member = await guild.members.fetch(warning.user_id).catch(() => null);
      if (moderator.id !== guild.ownerId) assertCanTarget(guild, moderator, warning.user_id, member);
      store.removeWarning(guild.id, id);
      await sendLog(store, guild, {
        action: '✅ Avertissement retiré',
        color: 0x57f287,
        target: { id: warning.user_id },
        moderator,
        details: `Avertissement n°${id} : ${warning.reason}`,
      });
      return `✅ Avertissement n°${id} de <@${warning.user_id}> retiré.`;
    },
  },
];
