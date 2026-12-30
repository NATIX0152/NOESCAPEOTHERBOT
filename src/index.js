import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client, Events, GatewayIntentBits } from 'discord.js';
import { createAutomod } from './automod.js';
import { commands, handleCommand, handleComponent } from './commands/index.js';
import { startHorrorEvents } from './features/horror.js';
import { startStats } from './features/game.js';
import { startKeepAlive } from './keepalive.js';
import { createRoblox } from './roblox.js';
import { createStore } from './store.js';

const fromRoot = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));

if (existsSync(fromRoot('.env'))) process.loadEnvFile(fromRoot('.env'));
if (!process.env.DISCORD_TOKEN) {
  console.error('DISCORD_TOKEN est vide. Copie .env.example en .env et colle le token du bot.');
  process.exit(1);
}

const store = createStore(join(process.env.DATA_DIR || fromRoot('data'), 'bot.sqlite'));
const automod = createAutomod(store);
const roblox = createRoblox({
  placeId: process.env.ROBLOX_PLACE_ID,
  apiKey: process.env.ROBLOX_API_KEY,
  adminGuildId: process.env.DISCORD_GUILD_ID,
});
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
  // Une raison contenant @everyone ne doit notifier personne.
  allowedMentions: { parse: [] },
});

// Les hébergeurs web fournissent PORT ; ailleurs (PC, VPS), la page est inutile.
if (process.env.PORT) startKeepAlive(Number(process.env.PORT), () => client.isReady());

const safely = (promise) => promise.catch((error) => console.error('Erreur :', error));

client.once(Events.ClientReady, (ready) => {
  console.log(`Connecté en tant que ${ready.user.tag}`);
  safely(ready.application.commands.set([...commands.values()].map((c) => c.data.toJSON())));
  startHorrorEvents(ready, store);
  startStats(ready, store, roblox);
});
client.on(Events.InteractionCreate, (interaction) => {
  if (interaction.isChatInputCommand()) safely(handleCommand(interaction, store, roblox));
  else if (interaction.isButton() || interaction.isModalSubmit()) safely(handleComponent(interaction, store, roblox));
});
client.on(Events.MessageCreate, (message) => safely(automod(message)));
client.on(Events.MessageUpdate, (before, after) => {
  if (before.content !== after.content) safely(automod(after, { edited: true }));
});
client.on(Events.ChannelDelete, (channel) => {
  store.removeTicket(channel.id);
  store.removeLock(channel.id);
});
client.on(Events.Error, (error) => console.error('Erreur de connexion :', error));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    await client.destroy();
    process.exit(0);
  });
}

try {
  await client.login(process.env.DISCORD_TOKEN);
} catch (error) {
  console.error('Connexion impossible :', error.message);
  if (error.code === 'TokenInvalid') console.error('Vérifie le token dans le fichier .env.');
  if (/disallowed intents/i.test(error.message)) {
    console.error('Active "Server Members Intent" et "Message Content Intent" sur le portail développeur Discord.');
  }
  process.exit(1);
}
