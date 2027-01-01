import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client, Events, GatewayIntentBits } from 'discord.js';
import { createAutomod } from './automod.js';
import { commands, handleCommand, handleComponent } from './commands/index.js';
import { startHorrorEvents } from './features/horror.js';
import { startStats } from './features/game.js';
import { startKeepAlive, startSelfPing } from './keepalive.js';
import { createRoblox } from './roblox.js';
import { openRemoteStore } from './remote.js';
import { createStore } from './store.js';

const fromRoot = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));

if (existsSync(fromRoot('.env'))) process.loadEnvFile(fromRoot('.env'));
if (!process.env.DISCORD_TOKEN) {
  console.error('DISCORD_TOKEN est vide. Copie .env.example en .env et colle le token du bot.');
  process.exit(1);
}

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
// Render fournit l'adresse publique ; ailleurs, PUBLIC_URL permet de l'indiquer.
const publicUrl = process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL;
if (process.env.PORT && publicUrl) startSelfPing(publicUrl);

const { TURSO_DATABASE_URL, TURSO_AUTH_TOKEN, DATA_DIR, RENDER } = process.env;
let store;
let remote;
if (TURSO_DATABASE_URL) {
  try {
    ({ store, remote } = await openRemoteStore({ url: TURSO_DATABASE_URL, authToken: TURSO_AUTH_TOKEN }));
  } catch (error) {
    // Démarrer avec une base vide ferait croire que tout est perdu : on préfère s'arrêter.
    console.error('Base externe inaccessible :', error.message);
    console.error('Vérifie TURSO_DATABASE_URL et TURSO_AUTH_TOKEN.');
    process.exit(1);
  }
  console.log('Données enregistrées dans la base externe.');
} else {
  store = createStore(join(DATA_DIR || fromRoot('data'), 'bot.sqlite'));
  if (RENDER && !DATA_DIR) console.warn('ATTENTION : sans TURSO_DATABASE_URL, les données seront effacées au prochain redémarrage.');
}
const automod = createAutomod(store);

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
client.on(Events.ShardDisconnect, (event) => console.error(`Déconnecté de Discord (code ${event.code}).`));
client.on(Events.ShardReconnecting, () => console.warn('Connexion à Discord perdue, reconnexion…'));
client.on(Events.ShardResume, () => console.log('Reconnecté à Discord.'));
client.rest.on('rateLimited', ({ timeToReset, route }) => {
  if (timeToReset > 10_000) console.warn(`Discord limite le bot pendant ${Math.ceil(timeToReset / 1000)} s (${route}).`);
});
client.on(Events.Error, (error) => console.error('Erreur de connexion :', error));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    await client.destroy();
    if (remote && !(await remote.flush(10_000))) console.error('Des changements récents n’ont pas pu être enregistrés.');
    process.exit(0);
  });
}

setTimeout(() => {
  if (!client.isReady()) {
    console.error('Toujours pas connecté à Discord après 1 minute. L’adresse IP de l’hébergeur est peut-être limitée par Discord.');
  }
}, 60_000).unref();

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
