// services/channelService.js
// The plant's own channels (Slack, Teams, Telegram, another system's webhook): where each
// sends to. Set in the app (models/ChannelSettings.js, kept encrypted), or, where the app
// has nothing for a channel, by the server's own settings as before. services/alertService.js
// asks here where to send; nothing else reads those settings.

const ChannelSettings = require('../models/ChannelSettings');
const { encrypt, decrypt, mask } = require('../utils/secretBox');
const { APIError } = require('../utils/APIError');
const { isDemoMode } = require('../config/demoMode');

// Each channel: its fields, the server setting behind each, and what a value must look like
const CHANNELS = {
  slack: { fields: { url: { env: 'SLACK_WEBHOOK_URL', web: true } } },
  teams: { fields: { url: { env: 'TEAMS_WEBHOOK_URL', web: true } } },
  webhook: { fields: { url: { env: 'ALERT_WEBHOOK_URL', web: true }, secret: { env: 'ALERT_WEBHOOK_SECRET', optional: true } } },
  telegram: { fields: { token: { env: 'TELEGRAM_BOT_TOKEN', looks: /^\d+:[A-Za-z0-9_-]+$/ }, chat: { env: 'TELEGRAM_CHAT_ID', looks: /^-?\d+$/ } } }
};

// What is set in the app, read once and again after each change: { [channel]: { [field]: value } }
let inApp = null;

async function load() {
  const kept = await ChannelSettings.findOne({ key: 'main' }).lean();
  inApp = Object.fromEntries(Object.keys(CHANNELS).map(name => [name,
    Object.fromEntries(Object.keys(CHANNELS[name].fields).map(field => [field, decrypt(kept?.channels?.[name]?.[field]) || '']))]));
  tellTelegram();
  return inApp;
}
const ready = () => (inApp ? Promise.resolve(inApp) : load().catch(() => { inApp = {}; return inApp; }));

/** A channel's settings as they stand: what the app holds, else the server's own */
function get(name) {
  const channel = CHANNELS[name];
  const mine = (inApp && inApp[name]) || {};
  const needed = Object.entries(channel.fields).filter(([, field]) => !field.optional).map(([key]) => key);
  // (a channel is set in the app as a whole: its address from one place and its secret from the other would not go together)
  const fromApp = needed.every(key => mine[key]);
  const values = Object.fromEntries(Object.entries(channel.fields).map(([key, field]) => [key, fromApp ? mine[key] || '' : process.env[field.env] || '']));
  return { ...values, set: needed.every(key => values[key]), from: fromApp ? 'app' : 'server' };
}

/** The Telegram service follows what is set (it keeps its own queue) */
function tellTelegram() {
  const telegram = get('telegram');
  require('./telegramService').configure(telegram.set ? { botToken: telegram.token, chatId: telegram.chat } : null);
}

/** The channels as the set-up page shows them: whether each is set, where from, and its value masked */
async function status() {
  await ready();
  return Object.keys(CHANNELS).map((name) => {
    const now = get(name);
    return {
      name, set: now.set && !isDemoMode(), from: now.set ? now.from : null,
      fields: Object.keys(CHANNELS[name].fields).map(field => ({ field, optional: CHANNELS[name].fields[field].optional === true, shows: mask(now[field]) }))
    };
  });
}

/** Set a channel in the app: { url } / { url, secret } / { token, chat }. Every field empty: the app holds nothing for it. */
async function save(name, sent, user) {
  const channel = CHANNELS[name];
  if (!channel) throw APIError.notFound('That channel is not one of the app\'s');
  await ready();
  const values = Object.fromEntries(Object.keys(channel.fields).map(field => [field, typeof sent?.[field] === 'string' ? sent[field].trim() : '']));
  const clearing = Object.values(values).every(value => !value);
  if (!clearing) {
    for (const [key, field] of Object.entries(channel.fields)) {
      const value = values[key];
      if (!value && !field.optional) throw APIError.validation('Fill in every box for this channel, or empty them all');
      if (value.length > 500) throw APIError.validation('That is too long');
      if (value && field.web) {
        let address;
        try { address = new URL(value); } catch (error) { throw APIError.validation('The address starts with https://'); }
        if (address.protocol !== 'https:' && address.protocol !== 'http:') throw APIError.validation('The address starts with https://');
      }
      if (value && field.looks && !field.looks.test(value)) throw APIError.validation(key === 'token' ? 'That does not look like a bot token' : 'A group\'s id is a number');
    }
  }
  const kept = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, clearing ? null : encrypt(value)]));
  await ChannelSettings.findOneAndUpdate({ key: 'main' }, { $set: { [`channels.${name}`]: kept, changedBy: user.id } }, { upsert: true });
  await load();
  return status();
}

module.exports = { CHANNELS, ready, load, get, status, save };
