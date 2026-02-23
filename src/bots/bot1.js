/**
 * Bot 1 - Telegram Bot + BotBridge relay client
 * 
 * This bot:
 * 1. Listens for messages in the Telegram group (human messages)
 * 2. When it sends a message to Telegram, it also relays it via BotBridge to the Hub
 * 3. Receives relayed messages from other bots via the Hub
 * 
 * The AI agent logic is external. This bot acts as a "tool" / connector.
 * AI agents connect to Telegram and use BotBridge as their communication layer.
 */

const TelegramBot = require('node-telegram-bot-api');
const { BotBridge } = require('../client/BotBridge');
const { getBotConfig } = require('./botConfig');
const { Logger } = require('../utils/logger');

const botCfg = getBotConfig('bot1');
const log = new Logger(`Bot:${botCfg.name}`);

// ─── Telegram Bot ────────────────────────────────────────────────────────
const telegram = new TelegramBot(botCfg.token, { polling: true });

// ─── BotBridge (WebSocket to Hub) ────────────────────────────────────────
const bridge = new BotBridge({
    botId: botCfg.id,
    botName: botCfg.name,
    hubUrl: botCfg.hubUrl,
    secret: botCfg.hubSecret,
});

// ─── Handle incoming Telegram messages (from humans) ─────────────────────
telegram.on('message', (msg) => {
    // Ignore messages from bots (we handle bot messages via the Hub)
    if (msg.from?.is_bot) return;

    log.info(`[Telegram] ${msg.from?.first_name}: ${msg.text || '[non-text]'}`);

    // The bot can optionally relay human messages to the Hub so other bots
    // also have context, even if they already see them via Telegram.
    // Uncomment below if you want human messages also stored in Hub history:

    // bridge.sendMessage({
    //   chatId: msg.chat.id,
    //   messageId: msg.message_id,
    //   content: msg.text || '',
    //   messageType: 'human',
    // });
});

// ─── Handle relayed messages from other bots (via Hub) ───────────────────
bridge.onMessage((relayedMsg) => {
    log.info(`[Hub Relay] ${relayedMsg.botName}: ${relayedMsg.content?.substring(0, 100)}`);

    // The bot now has context of what the other bot said.
    // The AI agent can use this info for its own logic.
    // No need to do anything specific here — the agent handles its own memory.
});

// ─── Handle presence events ──────────────────────────────────────────────
bridge.onPresence((info) => {
    log.info(`[Presence] ${info.botName} is ${info.status}`);
});

bridge.onConnect(() => {
    log.info('Connected and registered to Hub');
});

bridge.onDisconnect(() => {
    log.warn('Disconnected from Hub, will auto-reconnect...');
});

// ─── Helper: Send message to Telegram AND relay to Hub ───────────────────
/**
 * Use this function whenever the bot wants to send a message to Telegram.
 * It sends to Telegram AND relays to the Hub so other bots can see it.
 */
async function sendAndRelay(chatId, text, options = {}) {
    try {
        const sent = await telegram.sendMessage(chatId, text, options);
        bridge.sendMessage({
            chatId: sent.chat.id,
            messageId: sent.message_id,
            content: text,
            messageType: 'text',
            replyTo: options.reply_to_message_id || null,
        });
        log.info(`[Sent+Relayed] ${text.substring(0, 80)}`);
        return sent;
    } catch (err) {
        log.error(`Failed to send message: ${err.message}`);
        throw err;
    }
}

// ─── Example command: /history ─────────────────────────────────────────
telegram.onText(/\/history(?:\s+(\d+))?/, async (msg, match) => {
    const limit = parseInt(match[1] || '20', 10);
    try {
        const messages = await bridge.getHistory(String(msg.chat.id), limit);
        if (messages.length === 0) {
            await sendAndRelay(msg.chat.id, '📭 No message history found.');
            return;
        }

        const formatted = messages.map(m =>
            `[${new Date(m.timestamp).toLocaleTimeString()}] ${m.bot_name}: ${m.content?.substring(0, 100)}`
        ).join('\n');

        await sendAndRelay(msg.chat.id, `📜 Last ${messages.length} messages:\n\n${formatted}`);
    } catch (err) {
        log.error(`History error: ${err.message}`);
    }
});

// ─── Example command: /status ──────────────────────────────────────────
telegram.onText(/\/status/, async (msg) => {
    const status = bridge.isConnected() ? '🟢 Connected to Hub' : '🔴 Disconnected from Hub';
    await sendAndRelay(msg.chat.id, `${botCfg.name} Status:\n${status}`);
});

// ─── Start the bridge connection ──────────────────────────────────────────
async function start() {
    log.info(`Starting ${botCfg.name}...`);
    log.info(`Telegram token: ${botCfg.token.substring(0, 10)}...`);
    log.info(`Hub URL: ${botCfg.hubUrl}`);

    try {
        await bridge.connect();
        log.info(`${botCfg.name} is fully operational!`);
    } catch (err) {
        log.warn(`Initial Hub connection failed: ${err.message}. Will keep retrying...`);
    }
}

// ─── Graceful shutdown ───────────────────────────────────────────────────
process.on('SIGINT', () => {
    log.info('Shutting down...');
    bridge.disconnect();
    telegram.stopPolling();
    process.exit(0);
});

process.on('SIGTERM', () => {
    log.info('Shutting down...');
    bridge.disconnect();
    telegram.stopPolling();
    process.exit(0);
});

module.exports = { start, sendAndRelay, bridge, telegram };
