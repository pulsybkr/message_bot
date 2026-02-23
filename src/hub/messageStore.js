const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const { Logger } = require('../utils/logger');

const log = new Logger('MessageStore');

class MessageStore {
    constructor(dbPath) {
        const dir = path.dirname(dbPath);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }

        this.db = new Database(dbPath);
        this.db.pragma('journal_mode = WAL');
        this._init();
        log.info(`Database opened at ${dbPath}`);
    }

    _init() {
        this.db.exec(`
      CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        bot_id TEXT NOT NULL,
        bot_name TEXT NOT NULL,
        chat_id TEXT NOT NULL,
        telegram_message_id TEXT,
        content TEXT NOT NULL,
        message_type TEXT DEFAULT 'text',
        reply_to TEXT,
        sender_type TEXT DEFAULT 'bot',
        timestamp INTEGER NOT NULL,
        created_at TEXT DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_messages_chat_id ON messages(chat_id);
      CREATE INDEX IF NOT EXISTS idx_messages_timestamp ON messages(timestamp);
      CREATE INDEX IF NOT EXISTS idx_messages_bot_id ON messages(bot_id);
    `);

        // Prepared statements
        this._insertStmt = this.db.prepare(`
      INSERT INTO messages (bot_id, bot_name, chat_id, telegram_message_id, content, message_type, reply_to, sender_type, timestamp)
      VALUES (@botId, @botName, @chatId, @telegramMessageId, @content, @messageType, @replyTo, @senderType, @timestamp)
    `);

        this._historyStmt = this.db.prepare(`
      SELECT * FROM messages WHERE chat_id = @chatId ORDER BY timestamp DESC LIMIT @limit
    `);

        this._sinceStmt = this.db.prepare(`
      SELECT * FROM messages WHERE chat_id = @chatId AND timestamp > @since ORDER BY timestamp ASC
    `);

        this._cleanupStmt = this.db.prepare(`
      DELETE FROM messages WHERE timestamp < @cutoff
    `);

        this._countStmt = this.db.prepare(`
      SELECT COUNT(*) as count FROM messages WHERE chat_id = @chatId
    `);
    }

    /**
     * Save a message to the store
     */
    saveMessage({ botId, botName, chatId, telegramMessageId = null, content, messageType = 'text', replyTo = null, senderType = 'bot', timestamp = Date.now() }) {
        const result = this._insertStmt.run({
            botId,
            botName,
            chatId: String(chatId),
            telegramMessageId: telegramMessageId ? String(telegramMessageId) : null,
            content,
            messageType,
            replyTo,
            senderType,
            timestamp,
        });
        log.debug(`Saved message #${result.lastInsertRowid} from ${botName} in chat ${chatId}`);
        return result.lastInsertRowid;
    }

    /**
     * Get the last N messages from a chat
     */
    getHistory(chatId, limit = 50) {
        const rows = this._historyStmt.all({ chatId: String(chatId), limit });
        return rows.reverse(); // Return in chronological order
    }

    /**
     * Get messages since a given timestamp
     */
    getMessagesSince(chatId, since) {
        return this._sinceStmt.all({ chatId: String(chatId), since });
    }

    /**
     * Get message count for a chat
     */
    getMessageCount(chatId) {
        const row = this._countStmt.get({ chatId: String(chatId) });
        return row.count;
    }

    /**
     * Cleanup old messages (default: older than 30 days)
     */
    cleanup(retentionDays = 30) {
        const cutoff = Date.now() - (retentionDays * 24 * 60 * 60 * 1000);
        const result = this._cleanupStmt.run({ cutoff });
        if (result.changes > 0) {
            log.info(`Cleaned up ${result.changes} old messages`);
        }
        return result.changes;
    }

    /**
     * Close the database connection
     */
    close() {
        this.db.close();
        log.info('Database closed');
    }
}

module.exports = { MessageStore };
