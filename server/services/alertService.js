// services/alertService.js
// What the plant's own channels are sent (services/tellService.js decides when). Each
// channel is set up in the app (Plant Settings > Who is told) or, where the app holds
// nothing for it, in server/.env:
//   - Telegram: TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID (services/telegramService.js)
//   - Slack: SLACK_WEBHOOK_URL, an incoming webhook
//   - Microsoft Teams: TEAMS_WEBHOOK_URL, from the Workflows app ("Send webhook alerts to a
//     channel") or an older incoming webhook; both take an Adaptive Card
//   - Anything else (n8n, Node-RED, Power Automate, Zapier, a plant's own system):
//     ALERT_WEBHOOK_URL gets the alert as JSON, signed with ALERT_WEBHOOK_SECRET when set
// Nothing is sent on the demo site. Sending never holds up the request that caused it; a
// webhook that fails is tried again a few times and then logged, never shown to the person
// who reported the issue. Alerts are written in the plant's default language (Plant Settings),
// with the names its lines, stations and problems have in it (server/locales/<lang>/alerts.json).

const crypto = require('crypto');
const { logger } = require('../utils/errorHandler');
const { isDemoMode } = require('../config/demoMode');
const { isTestCopy } = require('../config/testCopy');
const { APP_NAME } = require('../constants/app');
const telegramService = require('./telegramService');
const channelService = require('./channelService');
const { t } = require('../i18n');
const plantSettingsService = require('./plantSettingsService');
const Line = require('../models/Line');
const Problem = require('../models/Problem');

const ATTEMPTS = 3;
const RETRY_DELAY_MS = 2000;
const TIMEOUT_MS = 10000;

/** The app's address for links in alerts (SITE_URL), or '' when it isn't set */
const appUrl = () => (process.env.SITE_URL || '').replace(/\/+$/, '');

/**
 * The title, facts and link of an alert, shared by every channel.
 * @param {Object} alert - see send()
 */
function describe(alert) {
  const lang = alert.language;
  // An event that is not a call says itself: a title and a line or two
  if (alert.plain) return { title: alert.title, facts: [], url: appUrl() && `${appUrl()}${alert.link || '/dashboard'}` };
  const title = alert.event === 'issue.recurred'
    ? t(lang, alert.wasReopened ? 'alerts:issueBackReopened' : 'alerts:issueBack', { line: alert.lineName })
    : t(lang, 'alerts:newIssue', { line: alert.lineName });
  const facts = [
    alert.station && [t(lang, 'alerts:station'), alert.station],
    alert.details && [t(lang, 'alerts:details'), alert.details],
    alert.reportedBy && [t(lang, 'alerts:reportedBy'), alert.reportedBy],
    alert.recurrenceCount && [t(lang, 'alerts:timesBack'), String(alert.recurrenceCount)],
    alert.photoCount && [t(lang, 'alerts:photos'), String(alert.photoCount)]
  ].filter(Boolean);
  const url = appUrl() && `${appUrl()}/dashboard`;
  return { title, facts, url };
}

// ─── Each channel's message ──────────────────────────────────────────

const slackEscape = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function slackMessage(alert) {
  const { title, facts, url } = describe(alert);
  const lines = [`*${slackEscape(title)}*`, slackEscape(alert.description),
    ...facts.map(([name, value]) => `${name}: ${slackEscape(value)}`)];
  return {
    text: `${title}: ${alert.description}`,
    blocks: [
      { type: 'section', text: { type: 'mrkdwn', text: lines.join('\n') } },
      ...(url ? [{
        type: 'actions',
        elements: [{ type: 'button', text: { type: 'plain_text', text: t(alert.language, 'alerts:open', { app: APP_NAME }) }, url }]
      }] : [])
    ]
  };
}

function teamsMessage(alert) {
  const { title, facts, url } = describe(alert);
  return {
    type: 'message',
    attachments: [{
      contentType: 'application/vnd.microsoft.card.adaptive',
      contentUrl: null,
      content: {
        $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
        type: 'AdaptiveCard',
        version: '1.4',
        body: [
          { type: 'TextBlock', text: title, weight: 'Bolder', size: 'Medium', color: 'Attention', wrap: true },
          { type: 'TextBlock', text: alert.description, wrap: true },
          ...(facts.length ? [{ type: 'FactSet', facts: facts.map(([name, value]) => ({ title: name, value })) }] : [])
        ],
        ...(url ? { actions: [{ type: 'Action.OpenUrl', title: t(alert.language, 'alerts:open', { app: APP_NAME }), url }] } : {})
      }
    }]
  };
}

function webhookMessage(alert) {
  const { title, url } = describe(alert);
  return {
    event: alert.event,
    title,
    priority: alert.priority,
    issueId: alert.issueId,
    line: { id: alert.lineId, name: alert.lineName },
    station: alert.station || null,
    description: alert.description,
    details: alert.details || null,
    reportedBy: alert.reportedBy || null,
    recurrenceCount: alert.recurrenceCount || 0,
    wasReopened: !!alert.wasReopened,
    photoCount: alert.photoCount || 0,
    url: url || null,
    sentAt: new Date().toISOString()
  };
}

// Telegram keeps the message it has always sent (telegramService.formatMessage)
function telegramMessage(alert) {
  const lang = alert.language;
  if (alert.plain) return { type: 'ISSUE', priority: 'MEDIUM', content: [alert.title, alert.description].filter(Boolean).join('\n'), metadata: { language: lang } };
  const content = alert.event === 'issue.recurred'
    ? t(lang, alert.wasReopened ? 'alerts:telegramRecurringReopened' : 'alerts:telegramRecurring', { problem: alert.description })
    : [alert.description, alert.station && t(lang, 'alerts:telegramStation', { station: alert.station }),
      alert.details && t(lang, 'alerts:telegramDetails', { details: alert.details })].filter(Boolean).join('\n');
  return {
    type: 'ISSUE',
    priority: alert.priority,
    content,
    metadata: {
      language: lang,
      lineName: alert.lineName,
      reportedBy: alert.reportedBy,
      issueId: alert.issueId,
      lineId: alert.lineId,
      hasAttachments: alert.photoCount > 0,
      attachmentCount: alert.photoCount || 0,
      ...(alert.event === 'issue.recurred' && { recurrenceCount: alert.recurrenceCount, wasReopened: !!alert.wasReopened })
    }
  };
}

// ─── Sending ─────────────────────────────────────────────────────────

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/** POST JSON, trying again on network errors, 429 and 5xx. Never throws. */
async function postJson(channel, url, payload, headersFor = () => ({}), attempts = ATTEMPTS) {
  const body = JSON.stringify(payload);
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headersFor(body) },
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS)
      });
      if (response.ok) return true;
      if (response.status !== 429 && response.status < 500) {
        logger.warn('Alert refused', { channel, status: response.status });
        return false;
      }
      logger.warn('Alert failed, trying again', { channel, status: response.status, attempt });
    } catch (error) {
      logger.warn('Alert failed, trying again', { channel, error: error.message, attempt });
    }
    if (attempt < attempts) await sleep(RETRY_DELAY_MS * attempt);
  }
  logger.error('Alert not delivered', { channel });
  return false;
}

/** Headers proving a generic webhook came from this server: HMAC-SHA256 of the body */
const signature = body => {
  const { secret } = channelService.get('webhook');
  if (!secret) return {};
  return { 'X-StaySolved-Signature': `sha256=${crypto.createHmac('sha256', secret).update(body).digest('hex')}` };
};

// (where each sends to is the plant's to set: services/channelService.js)
const CHANNELS = [
  { name: 'slack', message: slackMessage, headers: () => ({}) },
  { name: 'teams', message: teamsMessage, headers: () => ({}) },
  { name: 'webhook', message: webhookMessage, headers: signature }
];
const urlOf = name => { const channel = channelService.get(name); return channel.set ? channel.url : ''; };

/** Which alert channels are set up (for the admin status page and the startup log) */
function channels() {
  // (nothing is sent on the demo, or from a test copy of a plant's install)
  if (isDemoMode() || isTestCopy()) return [];
  return [
    ...(telegramService.isEnabled ? ['telegram'] : []),
    ...CHANNELS.filter(c => urlOf(c.name)).map(c => c.name)
  ];
}

/**
 * Send an alert to every channel that's set up, in the background.
 * @param {Object} alert
 * @param {'issue.reported'|'issue.recurred'} alert.event
 * @param {'HIGH'|'MEDIUM'} alert.priority
 * @param {string} alert.issueId
 * @param {string} alert.lineId
 * @param {string} alert.lineName
 * @param {string} alert.description - the problem
 * @param {string} [alert.station]
 * @param {Object} [alert.stationNames] - the station's names in other languages
 * @param {string} [alert.details] - what the reporter added
 * @param {string} [alert.reportedBy]
 * @param {number} [alert.photoCount]
 * @param {number} [alert.recurrenceCount]
 * @param {boolean} [alert.wasReopened]
 * @returns {Promise<void>} settles when every channel has finished (tests wait for it)
 */
function send(alert) {
  if (isDemoMode() || isTestCopy()) return Promise.resolve();
  return channelService.ready().then(() => (channels().length === 0 ? undefined : inPlantLanguage(alert).then(dispatch)));
}

/**
 * Send a test to one channel and say whether it went: { ok, why? }. The person who set the
 * channel up sees the answer at once.
 */
async function test(name, by) {
  if (isDemoMode()) return { ok: false, why: 'Nothing is sent on the demo' };
  if (isTestCopy()) return { ok: false, why: 'This is a test copy: it sends nothing' };
  await channelService.ready();
  const alert = await inPlantLanguage({ plain: true, title: `${APP_NAME}: a test`, description: `Sent by ${by} to check this channel. Nothing happened in the plant.` });
  if (name === 'telegram') {
    if (!telegramService.isEnabled) return { ok: false, why: 'Telegram is not set up' };
    try {
      const went = await telegramService.sendMessageWithRetry(telegramMessage(alert));
      return went ? { ok: true } : { ok: false, why: 'Telegram did not take the message' };
    } catch (error) {
      return { ok: false, why: error.message.slice(0, 200) };
    }
  }
  const channel = CHANNELS.find(one => one.name === name);
  const url = channel && urlOf(name);
  if (!url) return { ok: false, why: 'This channel is not set up' };
  const went = await postJson(name, url, channel.message(alert), channel.headers, 1);
  return went ? { ok: true } : { ok: false, why: 'The address did not accept the message' };
}

/**
 * The alert in the plant's default language: the language, and the line, problem and
 * station names it has in it (the names admins gave them; else the plant's own).
 */
async function inPlantLanguage(alert) {
  let language = 'en';
  try {
    language = (await plantSettingsService.getSettings()).defaultLanguage || 'en';
    if (alert.plain) return { ...alert, language, description: alert.description || '' };
    const [line, problem] = await Promise.all([
      Line.findById(alert.lineId).select('names').lean(),
      Problem.findOne({ problemName: alert.description }).select('names').lean()
    ]);
    const named = (names, fallback) => (names && (names[language] || (names.get && names.get(language)))) || fallback;
    return {
      ...alert,
      language,
      lineName: named(line?.names, alert.lineName),
      description: named(problem?.names, alert.description),
      station: alert.station && named(alert.stationNames, alert.station)
    };
  } catch (error) {
    logger.warn('Alert names not loaded, sending as written', { error: error.message });
    return { ...alert, language };
  }
}

function dispatch(alert) {
  const jobs = [];
  try {
    if (telegramService.isEnabled) telegramService.queueMessage(telegramMessage(alert));
    for (const channel of CHANNELS) {
      const url = urlOf(channel.name);
      if (url) jobs.push(postJson(channel.name, url, channel.message(alert), channel.headers));
    }
  } catch (error) {
    logger.error('Failed to send an alert', { event: alert.event, error: error.message });
  }
  return Promise.all(jobs).then(() => {});
}

module.exports = { send, test, channels };
