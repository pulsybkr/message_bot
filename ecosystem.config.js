/**
 * PM2 Ecosystem Configuration
 * 
 * Run all components:
 *   pm2 start ecosystem.config.js
 * 
 * Run specific:
 *   pm2 start ecosystem.config.js --only hub
 *   pm2 start ecosystem.config.js --only bot1
 *   pm2 start ecosystem.config.js --only bot2
 */

module.exports = {
    apps: [
        {
            name: 'hub',
            script: 'src/index.js',
            args: '--hub',
            env: {
                NODE_ENV: 'production',
            },
            // Restart on crash
            autorestart: true,
            max_restarts: 10,
            restart_delay: 3000,
            // Logs
            log_date_format: 'YYYY-MM-DD HH:mm:ss',
            error_file: './logs/hub-error.log',
            out_file: './logs/hub-out.log',
            merge_logs: true,
        },
        {
            name: 'bot1',
            script: 'src/index.js',
            args: '--bot1',
            env: {
                NODE_ENV: 'production',
            },
            autorestart: true,
            max_restarts: 10,
            restart_delay: 5000,
            log_date_format: 'YYYY-MM-DD HH:mm:ss',
            error_file: './logs/bot1-error.log',
            out_file: './logs/bot1-out.log',
            merge_logs: true,
            // Wait for hub to be ready
            wait_ready: false,
        },
        {
            name: 'bot2',
            script: 'src/index.js',
            args: '--bot2',
            env: {
                NODE_ENV: 'production',
            },
            autorestart: true,
            max_restarts: 10,
            restart_delay: 5000,
            log_date_format: 'YYYY-MM-DD HH:mm:ss',
            error_file: './logs/bot2-error.log',
            out_file: './logs/bot2-out.log',
            merge_logs: true,
        },
    ],
};
