const initSqlJs = require('sql.js');
const path = require('path');
const fs = require('fs');
const { Logger } = require('../utils/logger');

const log = new Logger('MessageStore');

class MessageStore {
    constructor(dbPath) {
        this.dbPath = dbPath;
        this.db = null;
        this._ready = false;
    }

    /**
     * Initialize the database (must be called before any other method)
     */
    async init() {
        const dir = path.dirname(this.dbPath);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }

        const SQL = await initSqlJs();

        // Load existing DB if it exists, otherwise create new
        if (fs.existsSync(this.dbPath)) {
            const buffer = fs.readFileSync(this.dbPath);
            this.db = new SQL.Database(buffer);
            log.info(`Database loaded from ${this.dbPath}`);
        } else {
            this.db = new SQL.Database();
            log.info(`New database created at ${this.dbPath}`);
        }

        this._createTables();
        this._ready = true;

        // Auto-save every 30 seconds
        this._saveInterval = setInterval(() => this._saveToDisk(), 30000);
    }

    _createTables() {
        this.db.run(`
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
      )
    `);

        // Create indexes
        this.db.run(`CREATE INDEX IF NOT EXISTS idx_messages_chat_id ON messages(chat_id)`);
        this.db.run(`CREATE INDEX IF NOT EXISTS idx_messages_timestamp ON messages(timestamp)`);
        this.db.run(`CREATE INDEX IF NOT EXISTS idx_messages_bot_id ON messages(bot_id)`);
    }

    _saveToDisk() {
        if (!this.db) return;
        try {
            const data = this.db.export();
            const buffer = Buffer.from(data);
            fs.writeFileSync(this.dbPath, buffer);
            log.debug('Database saved to disk');
        } catch (err) {
            log.error(`Failed to save database: ${err.message}`);
        }
    }

    /**
     * Save a message to the store
     */
    saveMessage({ botId, botName, chatId, telegramMessageId = null, content, messageType = 'text', replyTo = null, senderType = 'bot', timestamp = Date.now() }) {
        this.db.run(
            `INSERT INTO messages (bot_id, bot_name, chat_id, telegram_message_id, content, message_type, reply_to, sender_type, timestamp)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [botId, botName, String(chatId), telegramMessageId ? String(telegramMessageId) : null, content, messageType, replyTo, senderType, timestamp]
        );

        // Save to disk after each write
        this._saveToDisk();

        log.debug(`Saved message from ${botName} in chat ${chatId}`);
    }

    /**
     * Get the last N messages from a chat
     */
    getHistory(chatId, limit = 50) {
        const stmt = this.db.prepare(
            `SELECT * FROM messages WHERE chat_id = ? ORDER BY timestamp DESC LIMIT ?`
        );
        stmt.bind([String(chatId), limit]);

        const rows = [];
        while (stmt.step()) {
            rows.push(this._rowToObject(stmt.getAsObject()));
        }
        stmt.free();

        return rows.reverse(); // Return in chronological order
    }

    /**
     * Get messages since a given timestamp
     */
    getMessagesSince(chatId, since) {
        const stmt = this.db.prepare(
            `SELECT * FROM messages WHERE chat_id = ? AND timestamp > ? ORDER BY timestamp ASC`
        );
        stmt.bind([String(chatId), since]);

        const rows = [];
        while (stmt.step()) {
            rows.push(this._rowToObject(stmt.getAsObject()));
        }
        stmt.free();

        return rows;
    }

    /**
     * Get message count for a chat
     */
    getMessageCount(chatId) {
        const stmt = this.db.prepare(`SELECT COUNT(*) as count FROM messages WHERE chat_id = ?`);
        stmt.bind([String(chatId)]);
        stmt.step();
        const result = stmt.getAsObject();
        stmt.free();
        return result.count;
    }

    /**
     * Cleanup old messages (default: older than 30 days)
     */
    cleanup(retentionDays = 30) {
        const cutoff = Date.now() - (retentionDays * 24 * 60 * 60 * 1000);
        this.db.run(`DELETE FROM messages WHERE timestamp < ?`, [cutoff]);
        const changes = this.db.getRowsModified();
        if (changes > 0) {
            log.info(`Cleaned up ${changes} old messages`);
            this._saveToDisk();
        }
        return changes;
    }

    _rowToObject(row) {
        return {
            id: row.id,
            bot_id: row.bot_id,
            bot_name: row.bot_name,
            chat_id: row.chat_id,
            telegram_message_id: row.telegram_message_id,
            content: row.content,
            message_type: row.message_type,
            reply_to: row.reply_to,
            sender_type: row.sender_type,
            timestamp: row.timestamp,
            created_at: row.created_at,
        };
    }

    /**
     * Close the database connection
     */
    close() {
        if (this._saveInterval) clearInterval(this._saveInterval);
        if (this.db) {
            this._saveToDisk();
            this.db.close();
        }
        log.info('Database closed');
    }
}

module.exports = { MessageStore };
