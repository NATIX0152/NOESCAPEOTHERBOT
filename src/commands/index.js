import { MessageFlags, RESTJSONErrorCodes } from 'discord.js';
import { UserError } from '../moderation.js';
import channels from './channels.js';
import config from './config.js';
import sanctions from './sanctions.js';
import warnings from './warnings.js';

export const commands = new Map(
  [...sanctions, ...warnings, ...channels, ...config].map((c) => [c.data.name, c]),
);

export async function handleCommand(interaction, store) {
  const cmd = commands.get(interaction.commandName);
  if (!cmd || !interaction.inCachedGuild()) return;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  let reply;
  try {
    // Discord filtre déjà, mais un admin peut modifier ces droits : on revérifie ici.
    if (!interaction.memberPermissions.has(cmd.permission)) {
      throw new UserError("Tu n'as pas la permission d'utiliser cette commande.");
    }
    reply = await cmd.run(interaction, store);
  } catch (error) {
    if (error instanceof UserError) reply = `❌ ${error.message}`;
    else if ([RESTJSONErrorCodes.MissingPermissions, RESTJSONErrorCodes.MissingAccess].includes(error.code)) {
      reply = '❌ Il me manque une permission Discord pour faire ça.';
    } else {
      console.error(`Erreur dans /${interaction.commandName} :`, error);
      reply = '❌ Une erreur est survenue. Regarde la console du bot.';
    }
  }
  await interaction.editReply(reply);
}
