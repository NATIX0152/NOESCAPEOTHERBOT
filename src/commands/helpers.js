import { InteractionContextType, SlashCommandBuilder } from 'discord.js';

export const command = (name, description, permission) =>
  new SlashCommandBuilder()
    .setName(name)
    .setDescription(description)
    .setDefaultMemberPermissions(permission)
    .setContexts(InteractionContextType.Guild);

export const memberOption = (o) => o.setName('membre').setDescription('Le membre visé').setRequired(true);
export const reasonOption = (o) => o.setName('raison').setDescription('La raison').setMaxLength(400);
export const getReason = (interaction) => interaction.options.getString('raison') ?? 'Aucune raison donnée';
