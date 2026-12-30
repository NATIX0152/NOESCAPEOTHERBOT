import { EmbedBuilder } from 'discord.js';
import { findBannedWord } from '../filters.js';

/** Republie sous balise spoiler un message qui dévoile le jeu. Aucune sanction. */
export async function maskSpoiler(message, member, store) {
  const words = store.getSpoilers(message.guildId);
  if (!words.length) return;
  const allowed = store.getSetting(message.guildId, 'salon:spoilers');
  if (allowed && [message.channel.id, message.channel.parentId].includes(allowed)) return;
  // Ce que le membre a déjà masqué lui-même ne compte pas.
  if (!findBannedWord(message.content.replace(/\|\|[\s\S]+?\|\|/g, ' '), words)) return;

  const payload = {
    embeds: [
      new EmbedBuilder()
        .setAuthor({ name: `${member.displayName} (spoiler masqué)` })
        .setDescription(`||${message.content.replaceAll('||', '').slice(0, 4000)}||`)
        .setColor(0x2b2d31),
    ],
  };
  const files = [...message.attachments.values()].map((a) => ({ attachment: a.url, name: `SPOILER_${a.name}` }));
  // On republie avant de supprimer : si l'envoi échoue, rien n'est perdu.
  await message.channel.send({ ...payload, files }).catch(() => message.channel.send(payload));
  await message.delete();
}
