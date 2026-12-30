import { MessageFlags, RESTJSONErrorCodes } from 'discord.js';
import * as announcements from '../features/announcements.js';
import * as game from '../features/game.js';
import * as horror from '../features/horror.js';
import * as reports from '../features/reports.js';
import * as suggestions from '../features/suggestions.js';
import * as tickets from '../features/tickets.js';
import { UserError } from '../moderation.js';
import channels from './channels.js';
import config from './config.js';
import sanctions from './sanctions.js';
import warnings from './warnings.js';

const features = [announcements, game, horror, reports, suggestions, tickets];

/**
 * Une commande : { data, permission?, run, immediate?, public? }
 * - permission absente : ouverte à tous
 * - immediate : run répond lui-même (obligatoire pour ouvrir un formulaire)
 * - public : la réponse est visible par tout le monde
 */
export const commands = new Map(
  [...sanctions, ...warnings, ...channels, ...config, ...features.flatMap((f) => f.commands)].map((c) => [c.data.name, c]),
);

/** Boutons et formulaires, retrouvés par le début de leur customId ("ticket:close:..."). */
const components = Object.assign({}, ...features.map((f) => f.components ?? {}));

async function respond(interaction, handler, action) {
  if (!handler.immediate) {
    await interaction.deferReply(handler.public ? {} : { flags: MessageFlags.Ephemeral });
  }
  let reply;
  try {
    // Discord filtre déjà, mais un admin peut modifier ces droits : on revérifie ici.
    if (handler.permission && !interaction.memberPermissions.has(handler.permission)) {
      throw new UserError("Tu n'as pas la permission d'utiliser cette commande.");
    }
    reply = await action();
  } catch (error) {
    if (error instanceof UserError) reply = `❌ ${error.message}`;
    else if ([RESTJSONErrorCodes.MissingPermissions, RESTJSONErrorCodes.MissingAccess].includes(error.code)) {
      reply = '❌ Il me manque une permission Discord pour faire ça.';
    } else {
      console.error(`Erreur dans ${interaction.commandName ?? interaction.customId} :`, error);
      reply = '❌ Une erreur est survenue. Regarde la console du bot.';
    }
  }
  if (reply === undefined) return;
  const payload = typeof reply === 'string' ? { content: reply } : reply;
  if (!handler.immediate) await interaction.editReply(payload);
  else await interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
}

export async function handleCommand(interaction, store, roblox) {
  const cmd = commands.get(interaction.commandName);
  if (!cmd || !interaction.inCachedGuild()) return;
  await respond(interaction, cmd, () => cmd.run(interaction, store, roblox));
}

export async function handleComponent(interaction, store, roblox) {
  const [feature, action, ...args] = interaction.customId.split(':');
  const handler = components[`${feature}:${action}`];
  if (!handler || !interaction.inCachedGuild()) return;
  await respond(interaction, handler, () => handler.run(interaction, store, args, roblox));
}
