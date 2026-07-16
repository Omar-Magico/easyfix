const config = require("./config");

const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };
const activeLevel = LEVELS[config.logLevel] ?? LEVELS.info;

function sanitizeMeta(meta = {}) {
  const blocked = /password|secret|token|cookie|authorization|hash/i;
  return Object.fromEntries(
    Object.entries(meta).filter(([key]) => !blocked.test(key))
  );
}

function log(level, message, meta) {
  if ((LEVELS[level] ?? LEVELS.info) > activeLevel) return;
  const payload = {
    time: new Date().toISOString(),
    level,
    message,
    ...sanitizeMeta(meta)
  };
  const line = JSON.stringify(payload);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

module.exports = {
  error: (message, meta) => log("error", message, meta),
  warn: (message, meta) => log("warn", message, meta),
  info: (message, meta) => log("info", message, meta),
  debug: (message, meta) => log("debug", message, meta)
};
