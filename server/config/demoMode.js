// server/config/demoMode.js
// The public demo site (staysolved.com) runs with DEMO_MODE=true. Demo mode:
// - never calls an AI provider, even when a key is set (services/llm),
// - keeps the plant's setup, users, roles and accounts view-only (middleware/demoLock.js),
// - refuses photo and file uploads (middleware/demoLock.js),
// - sends no email or Telegram messages (services/emailService.js, services/telegramService.js).
// There is no setting to allow any of these in demo mode: to test AI, run with demo mode off.
//
// A meeting copy (DEMO_MEETING=true beside DEMO_MODE, started by `npm run meeting`) is the
// demo shown in person: the same plant, role buttons and recorded answers, but nothing is
// view-only, because one person drives it and it is thrown away when it stops. Uploads,
// AI, email and Telegram stay off. It is honoured only on a database on this computer, so
// a demo site whose settings carry the flag by mistake is still locked.

const isDemoMode = () => process.env.DEMO_MODE === 'true';

const LOCAL_DATABASE = /^mongodb:\/\/(?:[^@/]*@)?(?:127\.0\.0\.1|localhost)(?::\d+)?(?:\/|$|\?)/;

const isMeeting = () => isDemoMode() && process.env.DEMO_MEETING === 'true' && LOCAL_DATABASE.test(process.env.MONGO_URI || '');

/** The demo's lock is on: the demo site, never a meeting copy */
const isDemoLocked = () => isDemoMode() && !isMeeting();

module.exports = { isDemoMode, isMeeting, isDemoLocked };
