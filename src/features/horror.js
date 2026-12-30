import { ButtonStyle, EmbedBuilder, PermissionFlagsBits } from 'discord.js';
import { command } from '../commands/helpers.js';
import { button, requireChannel, row } from './helpers.js';

const MONSTERS = [
  { name: 'Une ombre', emoji: '👤', text: 'Quelque chose bouge au fond du couloir…', points: 1 },
  { name: 'Le Chuchoteur', emoji: '👻', text: 'Une voix murmure ton prénom, tout près.', points: 2 },
  { name: 'La Poupée', emoji: '🪆', text: 'Elle n’était pas sur cette chaise tout à l’heure.', points: 3 },
  { name: 'Le Rampant', emoji: '🕷️', text: 'Des griffes raclent le plafond.', points: 3 },
  { name: 'Le Gardien', emoji: '💀', text: 'Les lumières s’éteignent. Il est là.', points: 5 },
];
const ESCAPE_MS = 120_000;
const MIN_DELAY = 3_600_000;
const MAX_DELAY = 3 * MIN_DELAY;
const permission = PermissionFlagsBits.ManageGuild;

/** Monstres encore présents : identifiant du message -> monstre. */
const active = new Map();

const embedFor = (monster, text, color) =>
  new EmbedBuilder().setTitle(`${monster.emoji} ${monster.name}`).setDescription(text).setColor(color);

export async function spawn(channel) {
  const monster = MONSTERS[Math.floor(Math.random() * MONSTERS.length)];
  const message = await channel.send({
    embeds: [embedFor(monster, `${monster.text}\n\nLe premier qui le repousse gagne **${monster.points} point(s)** !`, 0x992d22)],
    components: [row(button('monstre:repousser', '🔦 Repousser', ButtonStyle.Danger))],
  });
  active.set(message.id, monster);
  setTimeout(() => {
    if (!active.delete(message.id)) return;
    message
      .edit({ embeds: [embedFor(monster, 'Personne n’a réagi… il a disparu dans le noir.', 0x2b2d31)], components: [] })
      .catch(() => {});
  }, ESCAPE_MS).unref();
  return message;
}

export function startHorrorEvents(client, store) {
  const next = new Map();
  const lastMonster = new Map();
  const delay = () => MIN_DELAY + Math.random() * (MAX_DELAY - MIN_DELAY);
  setInterval(async () => {
    for (const guild of client.guilds.cache.values()) {
      if (!next.has(guild.id)) next.set(guild.id, Date.now() + delay());
      if (Date.now() < next.get(guild.id)) continue;
      next.set(guild.id, Date.now() + delay());
      const channel = guild.channels.cache.get(store.getSetting(guild.id, 'salon:evenements'));
      // Personne n'a parlé depuis le dernier monstre : on n'en rajoute pas.
      if (!channel || channel.lastMessageId === lastMonster.get(guild.id)) continue;
      try {
        lastMonster.set(guild.id, (await spawn(channel)).id);
      } catch (error) {
        console.warn(`Événement impossible sur ${guild.id} : ${error.message}`);
      }
    }
  }, 60_000).unref();
}

export const commands = [
  {
    permission,
    data: command('monstre', 'Faire apparaître un monstre maintenant', permission),
    async run({ guild }, store) {
      const channel = await requireChannel(guild, store, 'evenements');
      await spawn(channel);
      return `✅ Un monstre rôde dans <#${channel.id}>.`;
    },
  },
  {
    public: true,
    data: command('points', 'Classement des chasseurs de monstres', null),
    async run({ guildId }, store) {
      const top = store.topPoints(guildId);
      if (!top.length) return 'Personne n’a encore repoussé de monstre.';
      return `🔦 **Meilleurs chasseurs**\n${top.map((r, i) => `**${i + 1}.** <@${r.user_id}> : ${r.points} point(s)`).join('\n')}`;
    },
  },
];

export const components = {
  'monstre:repousser': {
    immediate: true,
    async run(interaction, store) {
      const { guildId, message, user } = interaction;
      const monster = active.get(message.id);
      // Absent aussi après un redémarrage du bot : on retire alors simplement le bouton.
      if (!monster) {
        await interaction.update({ components: [] });
        return;
      }
      active.delete(message.id);
      const total = store.addPoints(guildId, user.id, monster.points);
      await interaction.update({
        embeds: [embedFor(monster, `<@${user.id}> l’a repoussé ! +${monster.points} point(s), total : ${total}.`, 0x57f287)],
        components: [],
      });
    },
  },
};
