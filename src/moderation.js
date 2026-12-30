import { EmbedBuilder } from 'discord.js';
import { formatDuration } from './duration.js';

export const MUTE_AT = 3;
export const KICK_AT = 5;
export const AUTO_MUTE_MS = 3_600_000;

/** Erreur dont le message est affiché tel quel au modérateur. */
export class UserError extends Error {}

/** Refuse l'action si le modérateur n'a pas le droit de viser ce membre. */
export function assertCanTarget(guild, moderator, userId, member) {
  if (userId === moderator.id) throw new UserError('Tu ne peux pas te viser toi-même.');
  if (userId === guild.client.user.id) throw new UserError('Je ne peux pas me sanctionner moi-même.');
  if (userId === guild.ownerId) throw new UserError('Impossible de sanctionner le propriétaire du serveur.');
  if (
    member &&
    moderator.id !== guild.ownerId &&
    moderator.roles.highest.comparePositionTo(member.roles.highest) <= 0
  ) {
    throw new UserError('Ce membre a un rôle égal ou supérieur au tien.');
  }
}

export const auditReason = (moderator, reason) => `${moderator.user.tag} : ${reason}`.slice(0, 512);

/** Prévient le membre en message privé ; sans effet si ses MP sont fermés. */
export async function notify(user, text) {
  await user.send(text).catch(() => {});
}

/** Renvoie false si un salon de logs est réglé mais que l'envoi a échoué. */
export async function sendLog(store, guild, { action, color = 0xed4245, target, moderator, reason, details, files }) {
  const { logChannelId } = store.getConfig(guild.id);
  if (!logChannelId) return true;
  const embed = new EmbedBuilder().setTitle(action).setColor(color).setTimestamp();
  if (target) embed.addFields({ name: 'Membre', value: `<@${target.id}> (${target.id})` });
  embed.addFields({ name: 'Auteur', value: `<@${moderator.id}>` });
  if (reason) embed.addFields({ name: 'Raison', value: reason.slice(0, 1024) });
  if (details) embed.addFields({ name: 'Détails', value: details.slice(0, 1024) });
  try {
    const channel = await guild.channels.fetch(logChannelId);
    await channel.send({ embeds: [embed], files });
    return true;
  } catch (error) {
    console.warn(`Log impossible sur le serveur ${guild.id} : ${error.message}`);
    return false;
  }
}

/** Ajoute un avertissement puis applique la sanction automatique éventuelle. */
export async function warnMember(store, member, moderator, reason) {
  const { guild, user } = member;
  const { id, count } = store.addWarning(guild.id, user.id, moderator.id, reason);
  await notify(user, `⚠️ Avertissement sur **${guild.name}** (total : ${count}). Raison : ${reason}`);
  await sendLog(store, guild, {
    action: '⚠️ Avertissement',
    color: 0xfee75c,
    target: user,
    moderator,
    reason,
    details: `Avertissement n°${id}, total : ${count}`,
  });
  return { id, count, sanction: await escalate(store, member, count) };
}

async function escalate(store, member, count) {
  if (count < MUTE_AT) return null;
  const { guild, user } = member;
  const kick = count >= KICK_AT;
  const label = kick ? 'expulsion' : `mute de ${formatDuration(AUTO_MUTE_MS)}`;
  const reason = `Sanction automatique : ${count} avertissements`;
  let failed = false;
  try {
    if (kick) {
      if (!member.kickable) throw new Error('membre non expulsable');
      await notify(user, `👢 Tu as été expulsé de **${guild.name}**. ${reason}`);
      await member.kick(reason);
    } else {
      if (!member.moderatable) throw new Error('membre non modérable');
      await member.timeout(AUTO_MUTE_MS, reason);
    }
  } catch (error) {
    failed = true;
    console.warn(`Sanction automatique impossible (${guild.id}) : ${error.message}`);
  }
  await sendLog(store, guild, {
    action: failed ? '❌ Sanction automatique impossible' : kick ? '👢 Expulsion automatique' : '🔇 Mute automatique',
    target: user,
    moderator: guild.client.user,
    reason,
    details: failed ? `Sanction prévue : ${label}. Vérifie mes permissions et la position de mon rôle.` : undefined,
  });
  return failed ? `${label} impossible (permissions ou position de mon rôle)` : label;
}
