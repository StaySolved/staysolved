// server/config/outsideServices.js
// The server's settings that reach a service outside it: an AI, the plant's channels,
// email and file storage. One list, by the names the code reads, for whatever must cost
// nothing and send nothing: loading a demo plant (simulator/index.js), the demo shown in
// person (scripts/meeting.js) and recording Merlin's answers (simulator/merlinSession.js).
//
// A service is off when the setting that switches it on is blank, so blanking these is
// enough; what only tunes a service (EMAIL_SMTP_PORT, S3_REGION, AI_MODEL) is not listed.
// A new setting that holds a key or an address goes here, or into the short list in
// tests/outsideServices.test.js of the ones that reach nothing outside.
//
// Nothing is required here, so a script can load it before anything reads a setting.

const OUTSIDE_SERVICES = {
  // services/llm (the paid providers, or a plant's own AI server: services/llm/localAI.js)
  ai: ['OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GOOGLE_API_KEY', 'AI_BASE_URL', 'AI_API_KEY'],
  // services/channelService.js, which services/alertService.js asks where to send
  channels: ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID', 'SLACK_WEBHOOK_URL', 'TEAMS_WEBHOOK_URL', 'ALERT_WEBHOOK_URL', 'ALERT_WEBHOOK_SECRET'],
  // config.js (EMAIL_SMTP), used by services/emailService.js
  email: ['EMAIL_SMTP_HOST', 'EMAIL_SMTP_USER', 'EMAIL_SMTP_PASS'],
  // utils/fileStorage.js
  files: ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET', 'S3_BUCKET', 'S3_ENDPOINT', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY']
};

/**
 * The settings' names.
 * @param {Object} [options]
 * @param {string[]} [options.keep] - groups to leave out (recording Merlin's answers keeps 'ai')
 */
const outsideServiceSettings = ({ keep = [] } = {}) => Object.entries(OUTSIDE_SERVICES)
  .filter(([group]) => !keep.includes(group))
  .flatMap(([, names]) => names);

/**
 * Blanks them in `env`, so the services stay off. Blank, not removed: dotenv leaves a
 * variable that is set alone, an empty one too, so server/.env cannot bring a key back.
 * @param {Object} [env] - process.env, or the environment for a program about to be started
 * @param {Object} [options] - as outsideServiceSettings
 */
function switchOffOutsideServices(env = process.env, options) {
  for (const key of outsideServiceSettings(options)) env[key] = '';
  return env;
}

module.exports = { OUTSIDE_SERVICES, outsideServiceSettings, switchOffOutsideServices };
