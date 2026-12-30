import { EmbedBuilder, PermissionFlagsBits } from 'discord.js';
import { command } from '../commands/helpers.js';
import { UserError } from '../moderation.js';
import { button, modal, requireChannel, row } from './helpers.js';

const permission = PermissionFlagsBits.ManageGuild;
const P = PermissionFlagsBits;
const DANGEROUS = [
  P.Administrator, P.ManageGuild, P.ManageRoles, P.ManageChannels, P.ManageMessages, P.ManageWebhooks, P.ManageThreads,
  P.ManageNicknames, P.ManageGuildExpressions, P.ManageEvents, P.KickMembers, P.BanMembers, P.ModerateMembers,
  P.MentionEveryone, P.ViewAuditLog, P.MuteMembers, P.DeafenMembers, P.MoveMembers,
];

/** N'importe qui peut prendre ce rôle avec un bouton : il ne doit donner aucun pouvoir. */
export function assertSelfAssignable(role) {
  if (DANGEROUS.some((p) => role.permissions.has(p))) {
    throw new UserError('Ce rôle donne des permissions de modération : choisis un rôle sans pouvoir, car tout le monde pourra le prendre.');
  }
  if (!role.editable) throw new UserError('Je ne peux pas donner ce rôle : place mon rôle au-dessus.');
}

export const commands = [
  {
    permission,
    immediate: true,
    data: command('annonce', 'Publier une annonce ou une mise à jour', permission).addBooleanOption((o) =>
      o.setName('notifier').setDescription('Mentionner le rôle annonces (oui par défaut)'),
    ),
    async run(interaction) {
      const ping = interaction.options.getBoolean('notifier') ?? true;
      await interaction.showModal(
        modal(`annonce:publier:${ping ? 1 : 0}`, 'Nouvelle annonce', [
          { id: 'titre', label: 'Titre', max: 200, placeholder: 'Mise à jour 1.2 : le sous-sol' },
          { id: 'texte', label: 'Texte', long: true, max: 4000 },
        ]),
      );
    },
  },
];

export const components = {
  'annonce:publier': {
    permission,
    async run(interaction, store, [ping]) {
      const channel = await requireChannel(interaction.guild, store, 'annonces');
      const role = store.getSetting(interaction.guildId, 'role:annonces');
      const notify = role && ping === '1';
      await channel.send({
        content: notify ? `<@&${role}>` : undefined,
        allowedMentions: { roles: notify ? [role] : [] },
        embeds: [
          new EmbedBuilder()
            .setTitle(`📢 ${interaction.fields.getTextInputValue('titre')}`)
            .setDescription(interaction.fields.getTextInputValue('texte'))
            .setColor(0x992d22)
            .setTimestamp(),
        ],
        components: role ? [row(button('annonce:role', '🔔 Activer / couper les notifications'))] : [],
      });
      return `✅ Annonce publiée dans <#${channel.id}>.`;
    },
  },
  'annonce:role': {
    async run(interaction, store) {
      const id = store.getSetting(interaction.guildId, 'role:annonces');
      const role = id && interaction.guild.roles.cache.get(id);
      if (!role) throw new UserError("Le rôle annonces n'est plus réglé.");
      // Les permissions du rôle ont pu changer depuis le réglage.
      assertSelfAssignable(role);
      const { roles } = interaction.member;
      if (roles.cache.has(id)) {
        await roles.remove(id);
        return '🔕 Tu ne seras plus notifié.';
      }
      await roles.add(id);
      return '🔔 Tu seras notifié des prochaines annonces.';
    },
  },
};
