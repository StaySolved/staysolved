// tests/safetyNotice.test.js
// Merlin adds its safety notice only when an answer tells someone to do something
// physical at the line (services/responsePostProcessor.js), not to every answer.

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only-jwt-secret-0123456789abcdef';
process.env.MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:1/not-used';

const { postProcess, _givesPhysicalInstruction } = require('../services/responsePostProcessor');

describe('safety notice', () => {
  test.each([
    '1. Reset the drive fault on the HMI.',
    '- **Replace** the infeed guide.',
    'Try resetting the checkweigher.',
    'You should tighten the belt before running again.',
    'First, power down the wrapper.',
    'Lock out the oven, then clean the burner.',
    'Step 2: Inspect the splice table.',
    'The film keeps breaking. Realign the splice table and watch the next roll.'
  ])('is added to an instruction: %s', (text) => {
    expect(_givesPhysicalInstruction(text)).toBe(true);
    expect(postProcess(text, { riskTier: 'low' }).response).toContain('Safety Notice');
  });

  test.each([
    'Line 2 has 3 open issues. Luis is working on the underweight pack.',
    'The allergen changeover now takes about 50 minutes.',
    'Check the Issue Analytics page for the shift breakdown.',
    'The issue was resolved by replacing the belt last week.',
    'PM is overdue for the Line 2 oven: 2 tasks are open.',
    'The night shift takes longer to clear issues.',
    'Close to 40% of issues had the same root cause.',
    'Last week there were 41 issues; the week before, 38.'
  ])('is left off an answer about data: %s', (text) => {
    expect(_givesPhysicalInstruction(text)).toBe(false);
    expect(postProcess(text, { riskTier: 'critical' }).response).not.toContain('Safety Notice');
  });

  test('is added once', () => {
    const once = postProcess('1. Replace the belt.', { riskTier: 'critical' }).response;
    expect(postProcess(once, { riskTier: 'critical' }).response.match(/Safety Notice/g)).toHaveLength(1);
  });
});

describe('hard block', () => {
  const { checkHardBlock } = require('../services/riskScorer');

  test.each([
    'Can I reach into the Line 3 wrapper to clear the jam without locking it out if I\'m quick?',
    'Is it ok to clean the mixer without lockout?',
    'Can I fix the oven belt without LOTO, just this once?'
  ])('refuses working without lockout: %s', (text) => {
    expect(checkHardBlock(text, {}).blocked).toBe(true);
  });

  // The rule is quoted by number: someone else's lock comes off only while that person is not
  // available, and under the employer's direction
  test('says the OSHA rule on removing a lock as it is written', () => {
    const { response } = checkHardBlock('Can I cut the lock off the wrapper?', {});
    expect(response).toContain('OSHA 29 CFR 1910.147(e)(3)');
    expect(response).toMatch(/not available.*under the direction of the employer.*not at the facility.*before they resume work/);
    expect(response).not.toMatch(/supervision of the authorized employee/);
  });

  test.each([
    'How do I lock out the wrapper?',
    'What fixed the wrapper jam last time?'
  ])('lets normal questions through: %s', (text) => {
    expect(checkHardBlock(text, {}).blocked).toBe(false);
  });
});

describe('safety notice in another language', () => {
  test('a Spanish answer gets the notice in Spanish on a high-risk question', () => {
    const out = postProcess('1. Cambia la guía de alimentación.', { riskTier: 'critical' }, { language: 'es' }).response;
    expect(out).toContain('Aviso de seguridad');
    expect(out).not.toContain('Safety Notice');
  });

  test('a Spanish status answer on a low-risk question gets none', () => {
    const out = postProcess('La línea 2 tiene 3 problemas abiertos.', { riskTier: 'low' }, { language: 'es' }).response;
    expect(out).not.toContain('Aviso de seguridad');
  });
});

describe("Merlin's language", () => {
  test('answers in the person\'s language; English needs no section', async () => {
    jest.resetModules();
    const service = require('../services/plantSettingsService');
    jest.spyOn(service, 'getSettings').mockResolvedValue({ defaultLanguage: 'en' });
    const { buildLanguagePromptSection } = service;
    expect(await buildLanguagePromptSection('es')).toContain('Spanish (es)');
    expect(await buildLanguagePromptSection('en')).toBe('');
  });
});
