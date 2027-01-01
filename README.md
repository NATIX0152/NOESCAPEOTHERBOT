# NOESCAPEOTHERBOT

Bot de modération Discord : sanctions, avertissements, auto-modération, logs, tickets et fonctions pour un jeu d'horreur Roblox.

## Installation

Il faut [Node.js](https://nodejs.org) **22.13 ou plus récent**.

### 1. Créer le bot sur Discord

1. Va sur <https://discord.com/developers/applications> puis **New Application**.
2. Onglet **Bot** : clique sur **Reset Token** et copie le token. Ne le partage jamais : il donne le contrôle total du bot.
3. Même onglet, active **Server Members Intent** et **Message Content Intent**, puis enregistre.
4. Onglet **OAuth2**, dans le générateur d'URL, coche `bot` et `applications.commands`, puis ces permissions :
   - Voir les salons, Envoyer des messages, Envoyer des messages dans les fils, Intégrer des liens, Joindre des fichiers, Ajouter des réactions, Voir les anciens messages
   - Gérer les messages, Gérer les salons, Gérer les rôles (nécessaire à `/lock`, aux tickets et au rôle annonces)
   - Mentionner @everyone, @here et tous les rôles (pour que les annonces notifient)
   - Expulser des membres, Bannir des membres, Exclure temporairement des membres
5. Ouvre l'URL générée et ajoute le bot à ton serveur.
6. Dans **Paramètres du serveur > Rôles**, place le rôle du bot **au-dessus** des membres à modérer.

### 2. Lancer le bot

```bash
npm install
cp .env.example .env   # sous Windows : copy .env.example .env
```

Colle le token dans `.env` après `DISCORD_TOKEN=`, puis :

```bash
npm start
```

Les commandes s'enregistrent toutes seules. Si elles n'apparaissent pas, recharge Discord (Ctrl+R).

### 3. Premier réglage

Choisis un salon de logs : `/config logs salon:#logs`

## Commandes

| Commande | Effet | Permission requise |
| --- | --- | --- |
| `/ban` `/unban` | Bannir, débannir (par identifiant) | Bannir des membres |
| `/kick` | Expulser | Expulser des membres |
| `/mute` `/unmute` | Exclusion temporaire (`10m`, `1h30m`, `2j`, 28 jours maximum) | Exclure temporairement |
| `/warn` `/warnings` `/unwarn` | Gérer les avertissements | Exclure temporairement |
| `/clear` | Supprimer 1 à 100 messages, de moins de 14 jours | Gérer les messages |
| `/lock` `/unlock` `/slowmode` | Gérer le salon actuel | Gérer les salons |
| `/config` | Logs, filtres, mots interdits | Gérer le serveur |

Les réponses ne sont visibles que par la personne qui lance la commande. `/lock` n'arrête pas les administrateurs ni les rôles explicitement autorisés à écrire dans le salon.

### Pour la communauté

| Commande | Effet | Qui |
| --- | --- | --- |
| `/bug` `/report` | Signaler un bug ou un joueur au staff | Tous |
| `/suggestion` | Proposer une idée, avec votes 👍 / 👎 | Tous |
| `/points` | Classement des chasseurs de monstres | Tous |
| `/stats` `/classement` `/succes` | Statistiques, meilleurs joueurs, succès d'un joueur | Tous |
| `/ticket-panneau` | Publier les boutons pour ouvrir un ticket | Gérer le serveur |
| `/annonce` | Publier une annonce | Gérer le serveur |
| `/monstre` | Faire apparaître un monstre tout de suite | Gérer le serveur |
| `/gameban` `/gameunban` | Bannir ou débannir dans le jeu Roblox | Bannir des membres |

## Régler les fonctions du jeu

Rien n'est actif tant que ce n'est pas réglé. `/config voir` montre l'état.

1. `/config role usage:Staff` : le rôle qui voit les tickets et traite les signalements.
2. `/config salon` : un salon pour chaque fonction voulue (signalements, suggestions, annonces, statistiques, événements), et une catégorie pour les tickets.
3. `/ticket-panneau` dans le salon où les joueurs demandent de l'aide.
4. `/config role usage:Notifié par les annonces` : un rôle **sans aucune permission**, que chacun prend avec le bouton 🔔 sous les annonces.
5. `/config spoiler-ajouter` : les mots qui dévoilent le jeu. Le message est republié masqué, sans sanction. `/config salon usage:Salon où les spoilers sont permis` crée une exception.

À la fermeture d'un ticket, le salon est supprimé et la conversation (1000 derniers messages, sans les fichiers joints) part dans les logs. **Sans salon de logs, elle est perdue.**

Les monstres apparaissent toutes les 1 à 3 heures, seulement si quelqu'un a parlé depuis le précédent.

## Relier le jeu Roblox

Après chaque changement dans `.env`, redémarre le bot.

**Statistiques** : mets dans `ROBLOX_PLACE_ID` le nombre présent dans l'adresse du jeu.

**Classement, succès et ban en jeu** :

1. Sur <https://create.roblox.com/dashboard/credentials>, crée une clé API limitée à ton jeu, avec seulement :
   - `universe.user-restriction:write` (ban)
   - `universe.ordered-data-store.scope.entry:read` (classement)
   - `universe-datastores.objects:read` (succès)
2. Mets-la dans `ROBLOX_API_KEY`. **Elle permet de bannir dans ton jeu : ne la partage jamais.**
3. Mets l'identifiant de ton serveur Discord dans `DISCORD_GUILD_ID` (mode développeur activé, clic droit sur le serveur, Copier l'identifiant). `/gameban` est refusé partout ailleurs.
4. Dans Roblox Studio, crée un **Script** dans `ServerScriptService` et colle le contenu de [`roblox/ClassementDiscord.server.luau`](roblox/ClassementDiscord.server.luau). Règle `STAT` et `BADGES` en haut, puis publie le jeu.

Le classement garde le meilleur score de chaque joueur. `/gameban` vise aussi les comptes secondaires détectés par Roblox, et la raison est montrée au joueur.

## Auto-modération

Les trois filtres sont **activés par défaut** :

- **Spam** : 5 messages en 5 secondes
- **Invitations Discord** : toutes, y compris celles de ton propre serveur
- **Mots interdits** : la liste est vide au départ (`/config mot-ajouter`)

Le message est supprimé et le membre reçoit un avertissement. Les membres ayant la permission **Gérer les messages** sont ignorés.

Sanctions automatiques, avertissements manuels compris : **mute d'1 h** à 3 et 4 avertissements, **expulsion** à partir de 5. Les avertissements n'expirent pas : retire-les avec `/unwarn`.

## Garder le bot en ligne (anti-veille)

Utile seulement si ton hébergeur **endort** les applications sans visites (offres web gratuites). Sur un VPS ou un hébergeur de bots, ce n'est pas nécessaire.

1. Déploie cette version. Le journal doit afficher `Page anti-veille ouverte sur le port …`. Sinon, ajoute la variable `PORT` (par exemple `3000`) chez l'hébergeur.
2. Ouvre `https://ton-adresse/health` : tu dois lire « Bot en ligne ».
3. Après environ une minute, le journal affiche `Anti-veille active` : le bot visite lui-même son adresse. C'est automatique sur Render ; ailleurs, mets l'adresse publique dans `PUBLIC_URL`.
4. En complément, pour réveiller le bot s'il s'arrête : sur <https://uptimerobot.com>, crée un moniteur **HTTP(s)** vers cette adresse `/health`, toutes les **5 minutes**. Il te prévient aussi si le bot est déconnecté.

**Attention aux données** : beaucoup d'offres gratuites effacent les fichiers à chaque redémarrage, donc aussi les avertissements, réglages et points. Utilise la base externe ci-dessous, ou un disque permanent indiqué dans `DATA_DIR`.

Ne lance jamais le bot à deux endroits en même temps : il répondrait en double.

## Garder les données (base externe gratuite)

1. Crée un compte sur <https://turso.tech>, puis une base de données (par exemple `bot`).
2. Dans la page de la base, copie son adresse (`libsql://…`) et crée un jeton (*token*) avec accès **lecture et écriture**, sans expiration.
3. Chez l'hébergeur, ajoute les variables `TURSO_DATABASE_URL` (l'adresse) et `TURSO_AUTH_TOKEN` (le jeton, **secret**).
4. Redéploie. Le journal doit afficher `Données enregistrées dans la base externe.`

Les tables se créent toutes seules. Si la base est injoignable au démarrage, le bot s'arrête au lieu de repartir de zéro. Pendant une coupure plus tard, il garde les changements en mémoire et les renvoie. N'utilise pas la même base pour deux bots.

## Bon à savoir

- Le bot ne fonctionne que tant que `npm start` tourne : pour l'avoir 24 h/24, il faut un hébergement (VPS…).
- Sans base externe, les données sont dans `data/bot.sqlite`. Sauvegarde ce fichier si tu changes de machine.
- Tests : `npm test`
