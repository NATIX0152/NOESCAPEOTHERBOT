import { PermissionFlagsBits } from 'discord.js';
import { findBannedWord, hasInvite, SpamTracker } from './filters.js';
import { maskSpoiler } from './features/spoilers.js';
import { warnMember } from './moderation.js';

const NOTICE_MS = 6000;

export function createAutomod(store, tracker = new SpamTracker()) {
  setInterval(() => tracker.prune(), 60_000).unref();

  return async function check(message, { edited = false } = {}) {
    if (!message.inGuild() || message.author.bot || message.webhookId || message.system) return;
    const member = message.member ?? (await message.guild.members.fetch(message.author.id).catch(() => null));
    if (!member || member.permissionsIn(message.channel).has(PermissionFlagsBits.ManageMessages)) return;

    const { filters, bannedWords } = store.getConfig(message.guildId);
    let reason = null;
    let toDelete = [message];

    // Modifier un ancien message n'est pas du spam.
    const spam = filters.spam && !edited && tracker.add(`${message.guildId}:${member.id}`, message);
    if (spam) {
      reason = 'Spam';
      toDelete = spam;
    } else if (filters.invites && hasInvite(message.content)) {
      reason = 'Invitation Discord interdite';
    } else if (filters.words && findBannedWord(message.content, bannedWords)) {
      reason = 'Mot interdit';
    }
    if (!reason) return maskSpoiler(message, member, store);

    // Un message peut déjà avoir été supprimé : on continue quand même.
    await Promise.allSettled(toDelete.map((m) => m.delete()));
    const { sanction } = await warnMember(store, member, message.client.user, `Auto-modération : ${reason}`);
    const notice = await message.channel
      .send({
        content: `⚠️ <@${member.id}> ${reason.toLowerCase()}.${sanction ? ` Sanction : ${sanction}.` : ''}`,
        allowedMentions: { users: [member.id] },
      })
      .catch(() => null);
    if (notice) setTimeout(() => notice.delete().catch(() => {}), NOTICE_MS).unref();
  };
}
