import { EmbedBuilder, escapeMarkdown, PermissionFlagsBits, RESTJSONErrorCodes } from 'discord.js';
import { command, getReason, reasonOption } from '../commands/helpers.js';
import { formatDuration, parseDuration } from '../duration.js';
import { sendLog, UserError } from '../moderation.js';

const permission = PermissionFlagsBits.BanMembers;
const STATS_MS = 5 * 60_000;
const number = (n) => (n ?? 0).toLocaleString('fr-FR');
const playerOption = (o) => o.setName('pseudo').setDescription('Pseudo Roblox').setRequired(true).setMaxLength(20);

function statsEmbed(game, placeId) {
  return new EmbedBuilder()
    .setTitle(`🎮 ${game.name}`.slice(0, 256))
    .setURL(`https://www.roblox.com/games/${placeId}`)
    .setColor(0x992d22)
    .addFields(
      { name: '👥 En jeu', value: number(game.playing), inline: true },
      { name: '👣 Visites', value: number(game.visits), inline: true },
      { name: '⭐ Favoris', value: number(game.favoritedCount), inline: true },
    )
    .setFooter({ text: 'Mis à jour' })
    .setTimestamp();
}

async function publishStats(guild, store, payload) {
  const channel = guild.channels.cache.get(store.getSetting(guild.id, 'salon:stats'));
  if (!channel) return;
  const id = store.getSetting(guild.id, 'stats:message');
  if (id) {
    try {
      await channel.messages.edit(id, payload);
      return;
    } catch (error) {
      if (error.code !== RESTJSONErrorCodes.UnknownMessage) throw error;
    }
  }
  store.setSetting(guild.id, 'stats:message', (await channel.send(payload)).id);
}

export function startStats(client, store, roblox) {
  if (!roblox.enabled) return;
  const update = async () => {
    try {
      const guilds = [...client.guilds.cache.values()].filter((g) => store.getSetting(g.id, 'salon:stats'));
      if (!guilds.length) return;
      const payload = { embeds: [statsEmbed(await roblox.getStats(), roblox.placeId)] };
      for (const guild of guilds) {
        await publishStats(guild, store, payload).catch((e) => console.warn(`Statistiques (${guild.id}) : ${e.message}`));
      }
    } catch (error) {
      console.warn(`Statistiques : ${error.message}`);
    }
  };
  update();
  setInterval(update, STATS_MS).unref();
}

function assertAdminGuild(interaction, roblox) {
  if (!roblox.canAdminister(interaction.guildId)) {
    throw new UserError('Le ban en jeu ne marche que sur le serveur indiqué par DISCORD_GUILD_ID dans .env.');
  }
}

export const commands = [
  {
    public: true,
    data: command('stats', 'Voir les statistiques du jeu', null),
    run: async (_interaction, _store, roblox) => ({ embeds: [statsEmbed(await roblox.getStats(), roblox.placeId)] }),
  },
  {
    public: true,
    data: command('classement', 'Voir les meilleurs joueurs du jeu', null),
    async run(_interaction, _store, roblox) {
      const top = await roblox.getLeaderboard();
      if (!top.length) return 'Le classement est vide pour l’instant.';
      return `🏆 **Classement du jeu**\n${top.map((p, i) => `**${i + 1}.** ${escapeMarkdown(p.name)} : ${number(p.value)}`).join('\n')}`;
    },
  },
  {
    public: true,
    data: command('succes', 'Voir les succès d’un joueur', null).addStringOption(playerOption),
    async run({ options }, _store, roblox) {
      const user = await roblox.findUser(options.getString('pseudo', true));
      const badges = await roblox.getBadges(user.id);
      const name = escapeMarkdown(user.name);
      if (!badges) return `Aucune donnée pour **${name}** : il faut avoir joué depuis l’installation du script.`;
      // Une table Luau vide peut arriver sous forme d'objet au lieu d'une liste.
      const owned = Array.isArray(badges.obtenus) ? badges.obtenus : [];
      const list = owned.map((b) => `🏅 ${escapeMarkdown(String(b))}`).join('\n').slice(0, 1800);
      return `**${name}** : ${owned.length}/${badges.total} succès\n${list}`;
    },
  },
  {
    permission,
    data: command('gameban', 'Bannir un joueur dans le jeu Roblox', permission)
      .addStringOption(playerOption)
      .addStringOption((o) => o.setName('duree').setDescription('Ex. : 2h, 7j. Vide = définitif'))
      .addStringOption((o) => reasonOption(o).setDescription('La raison, montrée au joueur')),
    async run(interaction, store, roblox) {
      assertAdminGuild(interaction, roblox);
      const { guild, member: moderator, options } = interaction;
      const text = options.getString('duree');
      const durationMs = text === null ? null : parseDuration(text);
      if (text !== null && !durationMs) throw new UserError('Durée invalide. Exemples : `2h`, `7j`.');
      const user = await roblox.findUser(options.getString('pseudo', true));
      const reason = getReason(interaction);
      await roblox.setBan(user.id, {
        active: true,
        durationMs,
        displayReason: reason,
        privateReason: `Discord ${moderator.user.tag} (${moderator.id}) : ${reason}`,
      });
      const duration = durationMs ? formatDuration(durationMs) : 'définitif';
      await sendLog(store, guild, {
        action: '🎮 Ban en jeu',
        moderator,
        reason,
        details: `Joueur : ${escapeMarkdown(user.name)} (${user.id})\nDurée : ${duration}`,
      });
      return `🎮 **${escapeMarkdown(user.name)}** est banni du jeu (${duration}).`;
    },
  },
  {
    permission,
    data: command('gameunban', 'Débannir un joueur du jeu Roblox', permission).addStringOption(playerOption),
    async run(interaction, store, roblox) {
      assertAdminGuild(interaction, roblox);
      const { guild, member: moderator, options } = interaction;
      const user = await roblox.findUser(options.getString('pseudo', true));
      await roblox.setBan(user.id, { active: false });
      await sendLog(store, guild, {
        action: '🎮 Fin du ban en jeu',
        color: 0x57f287,
        moderator,
        details: `Joueur : ${escapeMarkdown(user.name)} (${user.id})`,
      });
      return `✅ **${escapeMarkdown(user.name)}** peut de nouveau jouer.`;
    },
  },
];
