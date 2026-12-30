import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { normalize } from '../filters.js';
import { sendLog, UserError } from '../moderation.js';
import { assertSelfAssignable } from '../features/announcements.js';
import { command } from './helpers.js';

const permission = PermissionFlagsBits.ManageGuild;
const LABELS = { spam: 'Anti-spam', invites: 'Invitations Discord', words: 'Mots interdits' };
const CHANNELS = {
  signalements: 'Signalements (bugs et tricheurs)',
  suggestions: 'Suggestions',
  annonces: 'Annonces',
  stats: 'Statistiques du jeu',
  evenements: 'Événements d’horreur',
  spoilers: 'Salon où les spoilers sont permis',
  tickets: 'Catégorie des tickets',
};
const ROLES = { staff: 'Staff (tickets et signalements)', annonces: 'Notifié par les annonces' };
const MAX_WORDS = 200;

const wordOption = (o) =>
  o.setName('mot').setDescription('Le mot ou l’expression').setRequired(true).setMaxLength(50);

const usageOption = (labels) => (o) =>
  o
    .setName('usage')
    .setDescription('À quoi ça sert')
    .setRequired(true)
    .addChoices(...Object.entries(labels).map(([value, name]) => ({ name, value })));

const actions = {
  voir({ guildId }, store) {
    const { logChannelId, filters, bannedWords } = store.getConfig(guildId);
    const words = bannedWords.join(', ');
    return [
      `**Salon de logs** : ${logChannelId ? `<#${logChannelId}>` : 'aucun'}`,
      ...Object.entries(LABELS).map(([key, label]) => `**${label}** : ${filters[key] ? '✅ activé' : '❌ désactivé'}`),
      `**Liste de mots (${bannedWords.length})** : ${words ? `||${words.length > 700 ? `${words.slice(0, 700)}…` : words}||` : 'vide'}`,
      ...Object.entries(CHANNELS).map(([key, label]) => {
        const id = store.getSetting(guildId, `salon:${key}`);
        return `**${label}** : ${id ? `<#${id}>` : 'aucun'}`;
      }),
      ...Object.entries(ROLES).map(([key, label]) => {
        const id = store.getSetting(guildId, `role:${key}`);
        return `**Rôle ${label}** : ${id ? `<@&${id}>` : 'aucun'}`;
      }),
      `**Mots spoilers** : ${store.getSpoilers(guildId).length}`,
    ].join('\n');
  },
  logs({ guild, guildId, options }, store) {
    const channel = options.getChannel('salon');
    if (!channel) {
      store.setLogChannel(guildId, null);
      return '✅ Logs désactivés.';
    }
    const needed = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks];
    if (!channel.permissionsFor(guild.members.me).has(needed)) {
      throw new UserError(`Il me faut les permissions Voir le salon, Envoyer des messages et Intégrer des liens dans <#${channel.id}>.`);
    }
    store.setLogChannel(guildId, channel.id);
    return `✅ Les logs iront dans <#${channel.id}>.`;
  },
  salon({ guild, guildId, options }, store) {
    const key = options.getString('usage', true);
    const channel = options.getChannel('salon');
    if (channel) {
      const isCategory = channel.type === ChannelType.GuildCategory;
      if (isCategory !== (key === 'tickets')) {
        throw new UserError(key === 'tickets' ? 'Choisis une catégorie.' : 'Choisis un salon textuel, pas une catégorie.');
      }
      const needed = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks];
      if (!channel.permissionsFor(guild.members.me).has(needed)) {
        throw new UserError(`Il me faut les permissions Voir le salon, Envoyer des messages et Intégrer des liens dans <#${channel.id}>.`);
      }
    }
    store.setSetting(guildId, `salon:${key}`, channel?.id ?? null);
    if (key === 'stats') store.setSetting(guildId, 'stats:message', null);
    return `✅ ${CHANNELS[key]} : ${channel ? `<#${channel.id}>` : 'désactivé'}.`;
  },
  role({ guild, guildId, member, options }, store) {
    const key = options.getString('usage', true);
    const role = options.getRole('role');
    if (role?.id === guildId) throw new UserError('Choisis un autre rôle que @everyone.');
    if (role && key === 'annonces') {
      assertSelfAssignable(role);
      if (member.id !== guild.ownerId && member.roles.highest.comparePositionTo(role) <= 0) {
        throw new UserError('Ce rôle est égal ou supérieur au tien.');
      }
    }
    store.setSetting(guildId, `role:${key}`, role?.id ?? null);
    return `✅ Rôle ${ROLES[key]} : ${role ? `<@&${role.id}>` : 'désactivé'}.`;
  },
  'spoiler-ajouter'({ guildId, options }, store) {
    const word = normalize(options.getString('mot', true));
    if (!word) throw new UserError('Mot invalide.');
    if (store.getSpoilers(guildId).length >= MAX_WORDS) throw new UserError(`La liste est limitée à ${MAX_WORDS} mots.`);
    if (!store.addSpoiler(guildId, word)) throw new UserError('Ce mot est déjà dans la liste.');
    return `✅ ||${word}|| sera masqué comme spoiler.`;
  },
  'spoiler-retirer'({ guildId, options }, store) {
    const word = normalize(options.getString('mot', true));
    if (!store.removeSpoiler(guildId, word)) throw new UserError("Ce mot n'est pas dans la liste.");
    return `✅ ||${word}|| ne sera plus masqué.`;
  },
  filtre({ guildId, options }, store) {
    const filter = options.getString('nom', true);
    const enabled = options.getBoolean('actif', true);
    store.setFilter(guildId, filter, enabled);
    return `✅ ${LABELS[filter]} : ${enabled ? 'activé' : 'désactivé'}.`;
  },
  'mot-ajouter'({ guildId, options }, store) {
    const word = normalize(options.getString('mot', true));
    if (!word) throw new UserError('Mot invalide.');
    if (store.getConfig(guildId).bannedWords.length >= MAX_WORDS) {
      throw new UserError(`La liste est limitée à ${MAX_WORDS} mots.`);
    }
    if (!store.addWord(guildId, word)) throw new UserError('Ce mot est déjà dans la liste.');
    return `✅ ||${word}|| ajouté à la liste.`;
  },
  'mot-retirer'({ guildId, options }, store) {
    const word = normalize(options.getString('mot', true));
    if (!store.removeWord(guildId, word)) throw new UserError("Ce mot n'est pas dans la liste.");
    return `✅ ||${word}|| retiré de la liste.`;
  },
};

export default [
  {
    permission,
    data: command('config', 'Régler le bot', permission)
      .addSubcommand((s) => s.setName('voir').setDescription('Voir les réglages'))
      .addSubcommand((s) =>
        s
          .setName('logs')
          .setDescription('Choisir le salon de logs')
          .addChannelOption((o) =>
            o
              .setName('salon')
              .setDescription('Laisse vide pour désactiver les logs')
              .addChannelTypes(ChannelType.GuildText),
          ),
      )
      .addSubcommand((s) =>
        s
          .setName('filtre')
          .setDescription('Activer ou désactiver un filtre')
          .addStringOption((o) =>
            o
              .setName('nom')
              .setDescription('Le filtre')
              .setRequired(true)
              .addChoices(...Object.entries(LABELS).map(([value, name]) => ({ name, value }))),
          )
          .addBooleanOption((o) => o.setName('actif').setDescription('Activé ?').setRequired(true)),
      )
      .addSubcommand((s) => s.setName('mot-ajouter').setDescription('Interdire un mot').addStringOption(wordOption))
      .addSubcommand((s) => s.setName('mot-retirer').setDescription('Autoriser de nouveau un mot').addStringOption(wordOption))
      .addSubcommand((s) => s.setName('spoiler-ajouter').setDescription('Masquer un mot qui spoile le jeu').addStringOption(wordOption))
      .addSubcommand((s) => s.setName('spoiler-retirer').setDescription('Ne plus masquer un mot').addStringOption(wordOption))
      .addSubcommand((s) =>
        s
          .setName('salon')
          .setDescription('Choisir le salon d’une fonction')
          .addStringOption(usageOption(CHANNELS))
          .addChannelOption((o) =>
            o
              .setName('salon')
              .setDescription('Laisse vide pour désactiver')
              .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildCategory),
          ),
      )
      .addSubcommand((s) =>
        s
          .setName('role')
          .setDescription('Choisir le rôle staff ou annonces')
          .addStringOption(usageOption(ROLES))
          .addRoleOption((o) => o.setName('role').setDescription('Laisse vide pour désactiver')),
      ),
    async run(interaction, store) {
      const name = interaction.options.getSubcommand();
      const reply = actions[name](interaction, store);
      if (name !== 'voir') {
        await sendLog(store, interaction.guild, {
          action: '⚙️ Réglage modifié',
          color: 0x5865f2,
          moderator: interaction.member,
          details: reply,
        });
      }
      return reply;
    },
  },
];
