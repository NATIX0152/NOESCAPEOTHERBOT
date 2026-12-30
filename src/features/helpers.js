import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, PermissionFlagsBits, TextInputBuilder, TextInputStyle,
} from 'discord.js';
import { UserError } from '../moderation.js';

export const button = (customId, label, style = ButtonStyle.Secondary) =>
  new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style);

export const row = (...items) => new ActionRowBuilder().addComponents(...items);

/** fields : [{ id, label, long?, max?, optional?, placeholder? }] */
export function modal(customId, title, fields) {
  return new ModalBuilder()
    .setCustomId(customId)
    .setTitle(title)
    .addComponents(
      ...fields.map((f) => {
        const input = new TextInputBuilder()
          .setCustomId(f.id)
          .setLabel(f.label)
          .setStyle(f.long ? TextInputStyle.Paragraph : TextInputStyle.Short)
          .setMaxLength(f.max ?? 100)
          .setRequired(!f.optional);
        if (f.placeholder) input.setPlaceholder(f.placeholder);
        return row(input);
      }),
    );
}

export function isStaff(member, store) {
  const role = store.getSetting(member.guild.id, 'role:staff');
  return member.permissions.has(PermissionFlagsBits.ManageMessages) || (role !== null && member.roles.cache.has(role));
}

/** Salon réglé avec /config salon, ou une erreur claire s'il manque. */
export async function requireChannel(guild, store, usage) {
  const id = store.getSetting(guild.id, `salon:${usage}`);
  const channel = id && (await guild.channels.fetch(id).catch(() => null));
  if (!channel) throw new UserError(`Cette fonction n'est pas encore réglée. Un admin doit utiliser \`/config salon usage:${usage}\`.`);
  return channel;
}

/** Empêche un membre de répéter une action trop vite. */
export function createCooldown(ms) {
  const last = new Map();
  return {
    check(key, now = Date.now()) {
      const wait = (last.get(key) ?? -Infinity) + ms - now;
      if (wait > 0) throw new UserError(`Attends encore ${Math.ceil(wait / 1000)} s.`);
    },
    start(key, now = Date.now()) {
      for (const [k, at] of last) if (now - at >= ms) last.delete(k);
      last.set(key, now);
    },
  };
}
