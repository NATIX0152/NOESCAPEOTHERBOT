import { EmbedBuilder } from 'discord.js';
import { command } from '../commands/helpers.js';
import { findBannedWord, hasInvite } from '../filters.js';
import { UserError } from '../moderation.js';
import { createCooldown, requireChannel } from './helpers.js';

const cooldown = createCooldown(60_000);

export const commands = [
  {
    data: command('suggestion', 'Proposer une idée pour le jeu', null).addStringOption((o) =>
      o.setName('idee').setDescription('Ton idée').setRequired(true).setMaxLength(1000),
    ),
    async run(interaction, store) {
      const { guild, guildId, user, options } = interaction;
      const key = `${guildId}:${user.id}`;
      cooldown.check(key);
      const idea = options.getString('idee', true);
      // Le bot publie à la place du membre : les filtres doivent s'appliquer ici aussi.
      const words = [...store.getConfig(guildId).bannedWords, ...store.getSpoilers(guildId)];
      if (hasInvite(idea) || findBannedWord(idea, words)) {
        throw new UserError('Ta suggestion contient une invitation, un mot interdit ou un spoiler.');
      }
      const channel = await requireChannel(guild, store, 'suggestions');
      const message = await channel.send({
        embeds: [
          new EmbedBuilder()
            .setTitle('💡 Suggestion')
            .setColor(0x5865f2)
            .setDescription(idea)
            .addFields({ name: 'Proposée par', value: `<@${user.id}>` }),
        ],
      });
      cooldown.start(key);
      await message.react('👍');
      await message.react('👎');
      return `✅ Suggestion publiée dans <#${channel.id}>.`;
    },
  },
];
