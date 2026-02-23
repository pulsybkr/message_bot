const { WebSocketServer } = require('ws');
const { MessageStore } = require('./messageStore');
const { Logger } = require('../utils/logger');
const {
    Events,
    parse,
    buildRelay,
    buildPresence,
    buildRegistered,
    buildHistoryResponse,
    buildError,
} = require('../utils/protocol');

const log = new Logger('Hub');

class HubServer {
    constructor({ port = 8080, secret = '', dbPath = './data/messages.db', retentionDays = 30 }) {
        this.port = port;
        this.secret = secret;
        this.retentionDays = retentionDays;
        this.dbPath = dbPath;

        // Connected bots registry: Map<botId, { ws, botName, connectedAt }>
        this.bots = new Map();

        // Message store (initialized in start())
        this.store = null;
    }

    async start() {
        // Initialize message store (async for sql.js)
        this.store = new MessageStore(this.dbPath);
        await this.store.init();

        // Cleanup old messages every hour
        this._cleanupInterval = setInterval(() => {
            this.store.cleanup(this.retentionDays);
        }, 60 * 60 * 1000);

        this.wss = new WebSocketServer({ port: this.port });

        this.wss.on('listening', () => {
            log.info(`Hub WebSocket server listening on port ${this.port}`);
        });

        this.wss.on('connection', (ws, req) => {
            const ip = req.socket.remoteAddress;
            log.info(`New connection from ${ip}`);

            ws._isRegistered = false;
            ws._botId = null;

            // Give 10 seconds to register
            const regTimeout = setTimeout(() => {
                if (!ws._isRegistered) {
                    log.warn(`Connection from ${ip} did not register in time, closing`);
                    ws.send(buildError('Registration timeout', 'TIMEOUT'));
                    ws.close();
                }
            }, 10000);

            ws.on('message', (raw) => {
                const msg = parse(raw.toString());
                if (!msg) {
                    ws.send(buildError('Invalid message format', 'PARSE_ERROR'));
                    return;
                }

                try {
                    this._handleMessage(ws, msg, regTimeout);
                } catch (err) {
                    log.error(`Error handling message: ${err.message}`);
                    ws.send(buildError(err.message, 'INTERNAL_ERROR'));
                }
            });

            ws.on('close', () => {
                clearTimeout(regTimeout);
                if (ws._botId) {
                    const bot = this.bots.get(ws._botId);
                    this.bots.delete(ws._botId);
                    log.info(`Bot disconnected: ${ws._botId} (${bot?.botName || 'unknown'})`);
                    // Notify others
                    this._broadcast(buildPresence(ws._botId, bot?.botName || ws._botId, 'offline'), ws._botId);
                }
            });

            ws.on('error', (err) => {
                log.error(`WebSocket error for ${ws._botId || ip}: ${err.message}`);
            });

            // Heartbeat
            ws.isAlive = true;
            ws.on('pong', () => { ws.isAlive = true; });
        });

        // Heartbeat interval
        this._heartbeat = setInterval(() => {
            this.wss.clients.forEach((ws) => {
                if (!ws.isAlive) {
                    log.warn(`Bot ${ws._botId || 'unknown'} heartbeat timeout, closing`);
                    return ws.terminate();
                }
                ws.isAlive = false;
                ws.ping();
            });
        }, 30000);

        this.wss.on('close', () => {
            clearInterval(this._heartbeat);
            clearInterval(this._cleanupInterval);
        });
    }

    _handleMessage(ws, msg, regTimeout) {
        const { event, data } = msg;

        switch (event) {
            case Events.REGISTER:
                this._handleRegister(ws, data, regTimeout);
                break;

            case Events.BOT_MESSAGE:
                if (!ws._isRegistered) {
                    ws.send(buildError('Not registered', 'NOT_REGISTERED'));
                    return;
                }
                this._handleBotMessage(ws, data);
                break;

            case Events.HISTORY_REQUEST:
                if (!ws._isRegistered) {
                    ws.send(buildError('Not registered', 'NOT_REGISTERED'));
                    return;
                }
                this._handleHistoryRequest(ws, data);
                break;

            case Events.PING:
                ws.send(JSON.stringify({ event: Events.PONG, data: { timestamp: Date.now() } }));
                break;

            default:
                ws.send(buildError(`Unknown event: ${event}`, 'UNKNOWN_EVENT'));
        }
    }

    _handleRegister(ws, data, regTimeout) {
        const { botId, botName, secret } = data;

        // Authenticate
        if (this.secret && secret !== this.secret) {
            log.warn(`Registration failed for ${botId}: invalid secret`);
            ws.send(buildError('Invalid secret', 'AUTH_FAILED'));
            ws.close();
            return;
        }

        // Check for duplicate
        if (this.bots.has(botId)) {
            const existing = this.bots.get(botId);
            log.warn(`Bot ${botId} already connected, closing old connection`);
            existing.ws.close();
            this.bots.delete(botId);
        }

        clearTimeout(regTimeout);

        ws._isRegistered = true;
        ws._botId = botId;

        this.bots.set(botId, {
            ws,
            botName,
            connectedAt: Date.now(),
        });

        log.info(`Bot registered: ${botId} (${botName})`);

        // Send confirmation with list of connected bots
        const connectedBots = Array.from(this.bots.entries())
            .filter(([id]) => id !== botId)
            .map(([id, b]) => ({ botId: id, botName: b.botName }));

        ws.send(buildRegistered(botId, connectedBots));

        // Notify others
        this._broadcast(buildPresence(botId, botName, 'online'), botId);
    }

    _handleBotMessage(ws, data) {
        const { botId, botName, chatId, messageId, content, messageType, replyTo, timestamp } = data;

        log.info(`Message from ${botName} (${botId}) in chat ${chatId}: ${content.substring(0, 80)}...`);

        // Save to store
        this.store.saveMessage({
            botId,
            botName,
            chatId,
            telegramMessageId: messageId,
            content,
            messageType,
            replyTo,
            senderType: 'bot',
            timestamp: timestamp || Date.now(),
        });

        // Relay to all other bots
        const relayData = { botId, botName, chatId, messageId, content, messageType, replyTo, timestamp: timestamp || Date.now() };
        this._broadcast(buildRelay(relayData), botId);
    }

    _handleHistoryRequest(ws, data) {
        const { chatId, limit = 50, since } = data;

        let messages;
        if (since) {
            messages = this.store.getMessagesSince(chatId, since);
        } else {
            messages = this.store.getHistory(chatId, limit);
        }

        log.debug(`History request from ${ws._botId}: ${messages.length} messages for chat ${chatId}`);
        ws.send(buildHistoryResponse(messages));
    }

    /**
     * Broadcast a message to all registered bots except the sender
     */
    _broadcast(message, excludeBotId = null) {
        for (const [botId, bot] of this.bots) {
            if (botId !== excludeBotId && bot.ws.readyState === 1) {
                bot.ws.send(message);
            }
        }
    }

    /**
     * Get connected bots info
     */
    getConnectedBots() {
        return Array.from(this.bots.entries()).map(([id, b]) => ({
            botId: id,
            botName: b.botName,
            connectedAt: b.connectedAt,
        }));
    }

    /**
     * Stop the hub server
     */
    stop() {
        if (this._heartbeat) clearInterval(this._heartbeat);
        if (this._cleanupInterval) clearInterval(this._cleanupInterval);
        if (this.wss) this.wss.close();
        this.store.close();
        log.info('Hub server stopped');
    }
}

module.exports = { HubServer };
