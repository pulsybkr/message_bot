/**
 * WebSocket Protocol - Event types and message builders
 */

const Events = {
    // Client → Hub
    REGISTER: 'register',
    BOT_MESSAGE: 'bot_message',
    HISTORY_REQUEST: 'history_request',
    PING: 'ping',

    // Hub → Client
    RELAY: 'relay',
    HISTORY_RESPONSE: 'history_response',
    PRESENCE: 'presence',
    REGISTERED: 'registered',
    ERROR: 'error',
    PONG: 'pong',
};

/**
 * Build a register message
 */
function buildRegister(botId, botName, secret) {
    return JSON.stringify({
        event: Events.REGISTER,
        data: { botId, botName, secret },
    });
}

/**
 * Build a bot_message (sent when a bot posts to Telegram)
 */
function buildBotMessage({ botId, botName, chatId, messageId, content, messageType = 'text', replyTo = null }) {
    return JSON.stringify({
        event: Events.BOT_MESSAGE,
        data: {
            botId,
            botName,
            chatId: String(chatId),
            messageId: String(messageId),
            content,
            messageType,
            replyTo,
            timestamp: Date.now(),
        },
    });
}

/**
 * Build a relay message (hub sends to other bots)
 */
function buildRelay(messageData) {
    return JSON.stringify({
        event: Events.RELAY,
        data: messageData,
    });
}

/**
 * Build a history request
 */
function buildHistoryRequest(chatId, limit = 50, since = null) {
    return JSON.stringify({
        event: Events.HISTORY_REQUEST,
        data: { chatId: String(chatId), limit, since },
    });
}

/**
 * Build a history response
 */
function buildHistoryResponse(messages) {
    return JSON.stringify({
        event: Events.HISTORY_RESPONSE,
        data: { messages },
    });
}

/**
 * Build a presence notification
 */
function buildPresence(botId, botName, status) {
    return JSON.stringify({
        event: Events.PRESENCE,
        data: { botId, botName, status, timestamp: Date.now() },
    });
}

/**
 * Build a registered (ack) message
 */
function buildRegistered(botId, connectedBots) {
    return JSON.stringify({
        event: Events.REGISTERED,
        data: { botId, connectedBots, timestamp: Date.now() },
    });
}

/**
 * Build an error message
 */
function buildError(message, code = 'UNKNOWN') {
    return JSON.stringify({
        event: Events.ERROR,
        data: { message, code },
    });
}

/**
 * Parse an incoming WebSocket message
 */
function parse(raw) {
    try {
        const msg = JSON.parse(raw);
        if (!msg.event || !msg.data) throw new Error('Invalid message format');
        return msg;
    } catch (err) {
        return null;
    }
}

module.exports = {
    Events,
    buildRegister,
    buildBotMessage,
    buildRelay,
    buildHistoryRequest,
    buildHistoryResponse,
    buildPresence,
    buildRegistered,
    buildError,
    parse,
};
