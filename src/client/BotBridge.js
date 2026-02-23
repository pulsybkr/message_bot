const WebSocket = require('ws');
const { Logger } = require('../utils/logger');
const {
    Events,
    parse,
    buildRegister,
    buildBotMessage,
    buildHistoryRequest,
} = require('../utils/protocol');

const log = new Logger('BotBridge');

/**
 * BotBridge - Reusable WebSocket client that connects a bot to the Hub.
 * 
 * Usage:
 *   const bridge = new BotBridge({ botId: 'bot1', botName: 'Agent1', hubUrl: 'ws://...', secret: '...' });
 *   bridge.onMessage((msg) => { ... });     // Receive relayed messages
 *   bridge.onPresence((info) => { ... });   // Bot connect/disconnect events
 *   await bridge.connect();
 *   bridge.sendMessage({ chatId, messageId, content });
 *   const history = await bridge.getHistory(chatId, 50);
 */
class BotBridge {
    constructor({ botId, botName, hubUrl, secret = '' }) {
        this.botId = botId;
        this.botName = botName;
        this.hubUrl = hubUrl;
        this.secret = secret;

        this.ws = null;
        this._connected = false;
        this._registered = false;
        this._reconnectAttempts = 0;
        this._maxReconnectDelay = 30000; // 30s max
        this._shouldReconnect = true;

        // Event handlers
        this._onMessageHandlers = [];
        this._onPresenceHandlers = [];
        this._onConnectHandlers = [];
        this._onDisconnectHandlers = [];

        // Pending history requests
        this._historyResolvers = [];

        // Deduplication: keep last 200 message IDs
        this._seenMessages = new Set();
        this._seenMessagesOrder = [];

        this.log = log.child(botId);
    }

    /**
     * Connect to the Hub with auto-reconnect
     */
    connect() {
        return new Promise((resolve, reject) => {
            this._connect(resolve, reject);
        });
    }

    _connect(resolve = null, reject = null) {
        if (this.ws) {
            try { this.ws.close(); } catch (_) { }
        }

        this.log.info(`Connecting to Hub at ${this.hubUrl}...`);
        this.ws = new WebSocket(this.hubUrl);

        this.ws.on('open', () => {
            this.log.info('Connected to Hub, registering...');
            this._connected = true;
            this._reconnectAttempts = 0;
            this.ws.send(buildRegister(this.botId, this.botName, this.secret));
        });

        this.ws.on('message', (raw) => {
            const msg = parse(raw.toString());
            if (!msg) return;
            this._handleMessage(msg, resolve);
        });

        this.ws.on('close', () => {
            this._connected = false;
            this._registered = false;
            this.log.warn('Disconnected from Hub');
            this._onDisconnectHandlers.forEach(h => h());

            if (this._shouldReconnect) {
                this._scheduleReconnect();
            }
        });

        this.ws.on('error', (err) => {
            this.log.error(`WebSocket error: ${err.message}`);
            if (!this._connected && reject) {
                // First connection failed, but we'll still auto-reconnect
                reject = null;
                resolve = null;
            }
        });
    }

    _scheduleReconnect() {
        const delay = Math.min(1000 * Math.pow(2, this._reconnectAttempts), this._maxReconnectDelay);
        this._reconnectAttempts++;
        this.log.info(`Reconnecting in ${delay}ms (attempt ${this._reconnectAttempts})...`);
        this._reconnectTimer = setTimeout(() => {
            this._connect();
        }, delay);
    }

    _handleMessage(msg, resolve) {
        const { event, data } = msg;

        switch (event) {
            case Events.REGISTERED:
                this._registered = true;
                this.log.info(`Registered! Connected bots: ${data.connectedBots?.map(b => b.botName).join(', ') || 'none'}`);
                this._onConnectHandlers.forEach(h => h(data));
                if (resolve) resolve(data);
                break;

            case Events.RELAY:
                this._handleRelay(data);
                break;

            case Events.HISTORY_RESPONSE:
                if (this._historyResolvers.length > 0) {
                    const resolver = this._historyResolvers.shift();
                    resolver(data.messages);
                }
                break;

            case Events.PRESENCE:
                this.log.info(`Bot ${data.botName} (${data.botId}) is now ${data.status}`);
                this._onPresenceHandlers.forEach(h => h(data));
                break;

            case Events.ERROR:
                this.log.error(`Hub error: ${data.message} (${data.code})`);
                break;

            case Events.PONG:
                break;

            default:
                this.log.debug(`Unknown event: ${event}`);
        }
    }

    _handleRelay(data) {
        // Deduplication
        const msgKey = `${data.botId}:${data.messageId || data.timestamp}`;
        if (this._seenMessages.has(msgKey)) return;

        this._seenMessages.add(msgKey);
        this._seenMessagesOrder.push(msgKey);
        if (this._seenMessagesOrder.length > 200) {
            this._seenMessages.delete(this._seenMessagesOrder.shift());
        }

        this.log.info(`Relayed message from ${data.botName}: ${data.content?.substring(0, 80)}...`);
        this._onMessageHandlers.forEach(h => h(data));
    }

    /**
     * Send a message that this bot posted on Telegram
     */
    sendMessage({ chatId, messageId, content, messageType = 'text', replyTo = null }) {
        if (!this._registered) {
            this.log.warn('Cannot send message: not registered');
            return false;
        }

        this.ws.send(buildBotMessage({
            botId: this.botId,
            botName: this.botName,
            chatId,
            messageId,
            content,
            messageType,
            replyTo,
        }));
        return true;
    }

    /**
     * Request message history from the Hub
     * @returns {Promise<Array>} Array of message objects
     */
    getHistory(chatId, limit = 50, since = null) {
        return new Promise((resolve, reject) => {
            if (!this._registered) {
                reject(new Error('Not registered'));
                return;
            }

            this._historyResolvers.push(resolve);
            this.ws.send(buildHistoryRequest(chatId, limit, since));

            // Timeout after 10 seconds
            setTimeout(() => {
                const idx = this._historyResolvers.indexOf(resolve);
                if (idx !== -1) {
                    this._historyResolvers.splice(idx, 1);
                    reject(new Error('History request timeout'));
                }
            }, 10000);
        });
    }

    /**
     * Register a handler for incoming relayed messages
     */
    onMessage(handler) {
        this._onMessageHandlers.push(handler);
        return this;
    }

    /**
     * Register a handler for presence events
     */
    onPresence(handler) {
        this._onPresenceHandlers.push(handler);
        return this;
    }

    /**
     * Register a handler for successful connection
     */
    onConnect(handler) {
        this._onConnectHandlers.push(handler);
        return this;
    }

    /**
     * Register a handler for disconnection
     */
    onDisconnect(handler) {
        this._onDisconnectHandlers.push(handler);
        return this;
    }

    /**
     * Check if connected and registered
     */
    isConnected() {
        return this._connected && this._registered;
    }

    /**
     * Disconnect and stop auto-reconnect
     */
    disconnect() {
        this._shouldReconnect = false;
        if (this._reconnectTimer) clearTimeout(this._reconnectTimer);
        if (this.ws) this.ws.close();
        this.log.info('Disconnected (manual)');
    }
}

module.exports = { BotBridge };
