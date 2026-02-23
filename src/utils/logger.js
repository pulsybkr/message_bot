const LEVELS = { debug: 0, info: 1, warn: 2, error: 3 };
const COLORS = {
  debug: '\x1b[36m',  // cyan
  info: '\x1b[32m',   // green
  warn: '\x1b[33m',   // yellow
  error: '\x1b[31m',  // red
  reset: '\x1b[0m',
  dim: '\x1b[2m',
  bold: '\x1b[1m',
};

class Logger {
  constructor(prefix = '', level = 'info') {
    this.prefix = prefix;
    this.level = LEVELS[level] ?? LEVELS.info;
  }

  _format(level, msg, data) {
    const ts = new Date().toISOString();
    const color = COLORS[level];
    const tag = this.prefix ? `${COLORS.bold}[${this.prefix}]${COLORS.reset} ` : '';
    const dataStr = data !== undefined ? ` ${JSON.stringify(data)}` : '';
    return `${COLORS.dim}${ts}${COLORS.reset} ${color}${level.toUpperCase().padEnd(5)}${COLORS.reset} ${tag}${msg}${dataStr}`;
  }

  debug(msg, data) { if (this.level <= LEVELS.debug) console.log(this._format('debug', msg, data)); }
  info(msg, data)  { if (this.level <= LEVELS.info)  console.log(this._format('info', msg, data)); }
  warn(msg, data)  { if (this.level <= LEVELS.warn)  console.warn(this._format('warn', msg, data)); }
  error(msg, data) { if (this.level <= LEVELS.error) console.error(this._format('error', msg, data)); }

  child(prefix) {
    return new Logger(this.prefix ? `${this.prefix}:${prefix}` : prefix, Object.keys(LEVELS).find(k => LEVELS[k] === this.level));
  }
}

module.exports = { Logger };
