# NOESCAPEOTHERBOT

Bot de modération Discord : sanctions, avertissements, auto-modération et logs.

## Installation

Il faut [Node.js](https://nodejs.org) **22.13 ou plus récent**.

### 1. Créer le bot sur Discord

1. Va sur <https://discord.com/developers/applications> puis **New Application**.
2. Onglet **Bot** : clique sur **Reset Token** et copie le token. Ne le partage jamais : il donne le contrôle total du bot.
3. Même onglet, active **Server Members Intent** et **Message Content Intent**, puis enregistre.
4. Onglet **OAuth2**, dans le générateur d'URL, coche `bot` et `applications.commands`, puis ces permissions :
   - Voir les salons, Envoyer des messages, Envoyer des messages dans les fils, Intégrer des liens, Voir les anciens messages
   - Gérer les messages, Gérer les salons, Gérer les rôles (nécessaire à `/lock`)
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

## Auto-modération

Les trois filtres sont **activés par défaut** :

- **Spam** : 5 messages en 5 secondes
- **Invitations Discord** : toutes, y compris celles de ton propre serveur
- **Mots interdits** : la liste est vide au départ (`/config mot-ajouter`)

Le message est supprimé et le membre reçoit un avertissement. Les membres ayant la permission **Gérer les messages** sont ignorés.

Sanctions automatiques, avertissements manuels compris : **mute d'1 h** à 3 et 4 avertissements, **expulsion** à partir de 5. Les avertissements n'expirent pas : retire-les avec `/unwarn`.

## Bon à savoir

- Le bot ne fonctionne que tant que `npm start` tourne : pour l'avoir 24 h/24, il faut un hébergement (VPS…).
- Les données sont dans `data/bot.sqlite`. Sauvegarde ce fichier si tu changes de machine.
- Tests : `npm test`
