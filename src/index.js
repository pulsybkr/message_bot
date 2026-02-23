#!/usr/bin/env node

/**
 * Multi-Bot Communication System - Entry Point
 * 
 * Usage:
 *   node src/index.js --hub          Start the Hub server only
 *   node src/index.js --bot1         Start Bot 1 only
 *   node src/index.js --bot2         Start Bot 2 only
 *   node src/index.js --all          Start Hub + all bots (dev mode)
 * 
 * In production, run each component on separate machines:
 *   Machine 1 (Hub):   node src/index.js --hub
 *   Machine 2 (Bot 1): node src/index.js --bot1
 *   Machine 3 (Bot 2): node src/index.js --bot2
 */

require('dotenv').config();

const { Logger } = require('./utils/logger');
const log = new Logger('Main');

const args = process.argv.slice(2);
const flags = new Set(args.map(a => a.toLowerCase()));

async function main() {
    log.info('═══════════════════════════════════════════════════════');
    log.info('  Multi-Bot Communication System');
    log.info('═══════════════════════════════════════════════════════');

    const startHub = flags.has('--hub') || flags.has('--all');
    const startBot1 = flags.has('--bot1') || flags.has('--all');
    const startBot2 = flags.has('--bot2') || flags.has('--all');

    if (!startHub && !startBot1 && !startBot2) {
        log.error('No component specified. Use --hub, --bot1, --bot2, or --all');
        log.info('');
        log.info('Usage:');
        log.info('  node src/index.js --hub     Start the WebSocket Hub server');
        log.info('  node src/index.js --bot1    Start Bot 1 (Telegram + Bridge)');
        log.info('  node src/index.js --bot2    Start Bot 2 (Telegram + Bridge)');
        log.info('  node src/index.js --all     Start everything (dev mode)');
        process.exit(1);
    }

    // Start Hub
    if (startHub) {
        const { HubServer } = require('./hub/server');
        const { config } = require('./bots/botConfig');

        const hub = new HubServer({
            port: config.hub.port,
            secret: config.hub.secret,
            dbPath: config.hub.dbPath,
            retentionDays: config.hub.retentionDays,
        });

        await hub.start();
        log.info('Hub server started');
    }

    // Small delay if running all together to let the hub start first
    if (flags.has('--all')) {
        await new Promise(r => setTimeout(r, 1000));
    }

    // Start Bot 1
    if (startBot1) {
        const bot1 = require('./bots/bot1');
        await bot1.start();
        log.info('Bot 1 started');
    }

    // Start Bot 2
    if (startBot2) {
        const bot2 = require('./bots/bot2');
        await bot2.start();
        log.info('Bot 2 started');
    }

    log.info('═══════════════════════════════════════════════════════');
    log.info('  All requested components are running');
    log.info('═══════════════════════════════════════════════════════');
}

main().catch(err => {
    log.error(`Fatal error: ${err.message}`);
    console.error(err);
    process.exit(1);
});
