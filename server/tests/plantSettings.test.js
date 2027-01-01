// tests/plantSettings.test.js
// The plant's name, timezone and shift hours: defaults, saving, and that
// the rest of the server, including the scheduled jobs, uses the saved values right away.
// And what the About window is told: the version, and where the source code is.

const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');
const { getFacilityTimezone, SHIFTS, DEFAULT_TIMEZONE } = require('../config/timezone.config');
const schedulerService = require('../services/schedulerService');
const { SOURCE_URL } = require('../constants/app');

// The three shifts an install starts with, moved to 6, 2 and 10
const SIX_TWO_TEN = [{ key: 'first', start: '06:00', end: '14:00' }, { key: 'second', start: '14:00', end: '22:00' }, { key: 'third', start: '22:00', end: '06:00' }];

const jobTimezones = () => Object.values(schedulerService.getJobStatus().jobs).map(job => job.timezone);

let app;
let agent;

beforeAll(async () => {
  app = await startTestApp();
  agent = await createAdminAgent(app);
  schedulerService.initialize();
});

// Jest loads modules fresh for each test file, so the timezone saved here doesn't leak
afterAll(async () => {
  schedulerService.cleanup();
  await stopTestApp();
});

describe('plant name, timezone and shifts', () => {
  test('a fresh plant uses the server defaults', async () => {
    const { settings } = (await agent.get('/api/plant-settings')).body.data;
    expect(settings).toMatchObject({ plantName: '', timezone: DEFAULT_TIMEZONE });
    expect(settings.shifts.map(shift => `${shift.key} ${shift.start}`)).toEqual(['first 08:00', 'second 16:00', 'third 00:00']);
    expect(jobTimezones().length).toBeGreaterThan(0);
    expect(new Set(jobTimezones())).toEqual(new Set([DEFAULT_TIMEZONE]));
  });

  test('saving them changes the timezone and shifts the server uses', async () => {
    const res = await agent.put('/api/plant-settings/plant')
      .send({ plantName: '  StaySolved Cookie Co.  ', timezone: 'Europe/Berlin', shifts: SIX_TWO_TEN });
    expect(res.status).toBe(200);
    expect(res.body.data.settings).toMatchObject({ plantName: 'StaySolved Cookie Co.', timezone: 'Europe/Berlin' });
    expect(res.body.data.settings.shifts.map(shift => shift.start)).toEqual(['06:00', '14:00', '22:00']);

    expect(getFacilityTimezone()).toBe('Europe/Berlin');
    expect(SHIFTS.third).toMatchObject({ start: 22, end: 30 });
    expect(new Set(jobTimezones())).toEqual(new Set(['Europe/Berlin']));

    const analytics = await agent.get('/api/analytics/issues');
    expect(analytics.body.data.range.timezone).toBe('Europe/Berlin');
  });

  test('bad values are refused and nothing changes', async () => {
    const badZone = await agent.put('/api/plant-settings/plant')
      .send({ plantName: 'X', timezone: 'Mars/Olympus', shifts: SIX_TWO_TEN });
    expect(badZone.status).toBe(400);

    const sameHours = await agent.put('/api/plant-settings/plant')
      .send({ plantName: 'X', timezone: 'UTC', shifts: [SIX_TWO_TEN[0], { ...SIX_TWO_TEN[1], start: '06:00' }, SIX_TWO_TEN[2]] });
    expect(sameHours.status).toBe(400);

    const { settings } = (await agent.get('/api/plant-settings')).body.data;
    expect(settings).toMatchObject({ plantName: 'StaySolved Cookie Co.', timezone: 'Europe/Berlin' });
  });
});

// The licence asks that the people who use the app can get its source. The link was empty
// unless GITHUB_URL was set, so a stock install's About window had none.
describe('the About window', () => {
  const kept = process.env.GITHUB_URL;
  afterAll(() => {
    if (kept === undefined) delete process.env.GITHUB_URL;
    else process.env.GITHUB_URL = kept;
  });
  const about = async () => (await agent.get('/api/plant-settings')).body.data.settings.about;

  test('links to this project\'s source with nothing set, and to a plant\'s own copy where GITHUB_URL names one', async () => {
    delete process.env.GITHUB_URL;
    expect(SOURCE_URL).toBe('https://github.com/staysolved/staysolved');
    expect(await about()).toEqual({ version: require('../package.json').version, sourceUrl: SOURCE_URL });

    // (as server/.env.example leaves it: set, and empty)
    process.env.GITHUB_URL = '';
    expect((await about()).sourceUrl).toBe(SOURCE_URL);

    process.env.GITHUB_URL = 'https://git.example.com/our-plant/staysolved';
    expect((await about()).sourceUrl).toBe('https://git.example.com/our-plant/staysolved');
  });
});
