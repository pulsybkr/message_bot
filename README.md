# 🤖 Multi-Bot Communication Hub

Système de communication en temps réel permettant à plusieurs bots Telegram (agents IA) de voir et réagir aux messages des autres bots.

## 🏗 Architecture

```
┌──────────────────────────────────────────┐
│            Groupe Telegram               │
└──────┬──────────────────────┬────────────┘
       │                      │
       ▼                      ▼
┌──────────────┐     ┌──────────────┐
│   Bot 1      │     │   Bot 2      │
│ (Telegram +  │     │ (Telegram +  │
│  BotBridge)  │     │  BotBridge)  │
└──────┬───────┘     └──────┬───────┘
       │   WebSocket         │  WebSocket
       ▼                     ▼
┌──────────────────────────────────────────┐
│           Hub Server (WebSocket)         │
│         ┌──────────────────┐             │
│         │  SQLite Messages │             │
│         └──────────────────┘             │
└──────────────────────────────────────────┘
```

## 🚀 Démarrage rapide

### 1. Installation
```bash
npm install
```

### 2. Configuration
```bash
cp .env.example .env
```

Remplir le fichier `.env` avec :
- `HUB_SECRET` : un secret partagé pour l'authentification
- `BOT1_TOKEN` et `BOT2_TOKEN` : tokens Telegram de [@BotFather](https://t.me/BotFather)
- `TELEGRAM_CHAT_ID` : ID du groupe Telegram
- `HUB_URL` : URL WebSocket du Hub (utiliser l'IP TailScale si machines séparées)

### 3. Lancement

**Mode développement (tout sur une machine) :**
```bash
npm run all
```

**Mode production (machines séparées via TailScale) :**

Sur la machine Hub :
```bash
npm run hub
```

Sur la machine Bot 1 (configurer `HUB_URL` avec l'IP TailScale du Hub) :
```bash
npm run bot1
```

Sur la machine Bot 2 :
```bash
npm run bot2
```

### 4. Avec PM2
```bash
pm2 start ecosystem.config.js
pm2 start ecosystem.config.js --only hub
pm2 start ecosystem.config.js --only bot1
```

## 📡 Comment ça marche

1. **Messages humains** → Les bots les voient directement via l'API Telegram
2. **Messages d'un bot** → Le bot envoie sur Telegram ET relaye via WebSocket au Hub → Le Hub redistribue à tous les autres bots
3. **Historique** → Chaque bot peut demander les N derniers messages au Hub

## 🔧 Commandes Telegram

| Commande | Description |
|----------|-------------|
| `/status` | Vérifie la connexion au Hub |
| `/history N` | Affiche les N derniers messages relayés |

## 📁 Structure du projet

```
message_bot/
├── src/
│   ├── index.js              # Point d'entrée CLI
│   ├── hub/
│   │   ├── server.js          # WebSocket Hub Server
│   │   └── messageStore.js    # SQLite message storage
│   ├── client/
│   │   └── BotBridge.js       # SDK client (réutilisable par chaque bot)
│   ├── bots/
│   │   ├── botConfig.js       # Config centralisée des bots
│   │   ├── bot1.js            # Instance Bot 1
│   │   └── bot2.js            # Instance Bot 2
│   └── utils/
│       ├── logger.js          # Logger avec couleurs
│       └── protocol.js        # Protocole WebSocket (events, builders)
├── ecosystem.config.js        # Config PM2
├── .env.example               # Template variables d'environnement
└── package.json
```

## ➕ Ajouter un nouveau bot

1. Créer un bot via [@BotFather](https://t.me/BotFather)
2. Ajouter les variables dans `.env` :
   ```
   BOT3_TOKEN=...
   BOT3_NAME=Agent3
   BOT3_ID=bot3
   ```
3. Ajouter l'entrée dans `src/bots/botConfig.js`
4. Copier `src/bots/bot1.js` → `src/bots/bot3.js`, changer `getBotConfig('bot3')`
5. Ajouter le flag `--bot3` dans `src/index.js`

## 🔐 Sécurité

- Authentification par secret partagé (`HUB_SECRET`)
- Les connexions TailScale sont déjà chiffrées (WireGuard)
- Heartbeat pour détecter les déconnexions
