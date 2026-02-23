/**
 * Centralized bot configuration.
 * Reads from environment variables and exports config objects for each bot.
 * To add a new bot, simply add a new entry here and create its bot file.
 */

require('dotenv').config();

const config = {
    hub: {
        port: parseInt(process.env.HUB_PORT || '8080', 10),
        secret: process.env.HUB_SECRET || '',
        url: process.env.HUB_URL || 'ws://localhost:8080',
        dbPath: process.env.DB_PATH || './data/messages.db',
        retentionDays: parseInt(process.env.MESSAGE_RETENTION_DAYS || '30', 10),
    },

    telegramChatId: process.env.TELEGRAM_CHAT_ID || '',

    bots: {
        bot1: {
            id: process.env.BOT1_ID || 'bot1',
            name: process.env.BOT1_NAME || 'Agent1',
            token: process.env.BOT1_TOKEN || '',
        },
        bot2: {
            id: process.env.BOT2_ID || 'bot2',
            name: process.env.BOT2_NAME || 'Agent2',
            token: process.env.BOT2_TOKEN || '',
        },
        // Add more bots here as needed:
        // bot3: {
        //   id: process.env.BOT3_ID || 'bot3',
        //   name: process.env.BOT3_NAME || 'Agent3',
        //   token: process.env.BOT3_TOKEN || '',
        // },
    },
};

/**
 * Get config for a specific bot by key
 */
function getBotConfig(botKey) {
    const bot = config.bots[botKey];
    if (!bot) throw new Error(`Unknown bot: ${botKey}`);
    return {
        ...bot,
        hubUrl: config.hub.url,
        hubSecret: config.hub.secret,
        chatId: config.telegramChatId,
    };
}

module.exports = { config, getBotConfig };
