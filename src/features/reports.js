import { ButtonStyle, EmbedBuilder } from 'discord.js';
import { command } from '../commands/helpers.js';
import { UserError } from '../moderation.js';
import { button, createCooldown, isStaff, modal, requireChannel, row } from './helpers.js';

const cooldown = createCooldown(60_000);

const FORMS = {
  bug: {
    title: '🐛 Bug',
    color: 0xfee75c,
    fields: [
      { id: 'resume', label: 'Le bug en une phrase' },
      { id: 'details', label: 'Que se passe-t-il, et comment le refaire ?', long: true, max: 1000 },
      { id: 'appareil', label: 'Appareil', placeholder: 'PC, mobile, console…', optional: true },
    ],
  },
  joueur: {
    title: '🚨 Joueur signalé',
    color: 0xed4245,
    fields: [
      { id: 'pseudo', label: 'Pseudo Roblox du joueur', max: 20 },
      { id: 'details', label: 'Qu’a-t-il fait ?', long: true, max: 1000 },
      { id: 'preuve', label: 'Lien vers une preuve', max: 500, optional: true },
    ],
  },
};

const formCommand = (name, description, kind) => ({
  immediate: true,
  data: command(name, description, null),
  async run(interaction, store) {
    // Vérifié avant le formulaire, pour ne pas faire écrire le joueur pour rien.
    if (!store.getSetting(interaction.guildId, 'salon:signalements')) {
      throw new UserError('Les signalements ne sont pas encore réglés (`/config salon`).');
    }
    cooldown.check(`${interaction.guildId}:${interaction.user.id}`);
    await interaction.showModal(modal(`report:send:${kind}`, FORMS[kind].title, FORMS[kind].fields));
  },
});

export const commands = [
  formCommand('bug', 'Signaler un bug du jeu', 'bug'),
  formCommand('report', 'Signaler un tricheur ou un joueur toxique', 'joueur'),
];

export const components = {
  'report:send': {
    async run(interaction, store, [kind]) {
      const key = `${interaction.guildId}:${interaction.user.id}`;
      cooldown.check(key);
      const channel = await requireChannel(interaction.guild, store, 'signalements');
      const form = FORMS[kind];
      const embed = new EmbedBuilder().setTitle(form.title).setColor(form.color).setTimestamp();
      for (const field of form.fields) {
        const value = interaction.fields.getTextInputValue(field.id).trim();
        if (value) embed.addFields({ name: field.label, value });
      }
      embed.addFields({ name: 'Envoyé par', value: `<@${interaction.user.id}>` });
      await channel.send({ embeds: [embed], components: [row(button('report:done', 'Marquer comme traité', ButtonStyle.Success))] });
      cooldown.start(key);
      return '✅ Merci, ton signalement a été envoyé au staff.';
    },
  },
  'report:done': {
    async run(interaction, store) {
      if (!isStaff(interaction.member, store)) throw new UserError('Réservé au staff.');
      const embed = EmbedBuilder.from(interaction.message.embeds[0])
        .setColor(0x57f287)
        .addFields({ name: 'Traité par', value: `<@${interaction.user.id}>` });
      await interaction.message.edit({ embeds: [embed], components: [] });
      return '✅ Signalement traité.';
    },
  },
};
