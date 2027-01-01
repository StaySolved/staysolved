// tests/fields.test.js
// Questions the plant writes: one definition of a field and one shape of
// an answer (services/fieldService.js), whatever record they sit on.

const { startTestApp, stopTestApp, createAdminAgent } = require('./helpers/testApp');
const { createLine } = require('./helpers/fixtures');
const fieldService = require('../services/fieldService');
const User = require('../models/User');

let admin;
let person;
let line;
const says = async (run) => { try { await run(); } catch (err) { return err.message; } return 'accepted'; };
const one = (field, was) => fieldService.fieldsFrom([field], was)[0];

beforeAll(async () => {
  const app = await startTestApp();
  admin = await createAdminAgent(app);
  person = await User.findOne({}).lean();
  line = await createLine(admin, 'Line Fields');
});
afterAll(stopTestApp);

describe('a field', () => {
  test('gets a key from its name that never changes, and keeps its order and its names by language', () => {
    const fields = fieldService.fieldsFrom([
      { name: 'Oven zone 2', type: 'reading', unit: '°C', min: 180, max: '195', names: { es: 'Zona 2 del horno', fr: ' ' } },
      { name: 'Oven zone 2', type: 'text' },
      { name: 'Año de fabricación', type: 'number', required: true }
    ]);
    expect(fields.map(field => field.key)).toEqual(['oven_zone_2', 'oven_zone_2_2', 'ano_de_fabricacion']);
    expect(fields[0]).toMatchObject({ order: 0, unit: '°C', min: 180, max: 195, names: { es: 'Zona 2 del horno' }, required: false, retired: false });
    expect(fields[2]).toMatchObject({ order: 2, required: true });
    // Renamed later: the key stays
    const renamed = fieldService.fieldsFrom([{ ...fields[0], name: 'Zone 2 temperature' }], fields);
    expect(renamed[0]).toMatchObject({ key: 'oven_zone_2', name: 'Zone 2 temperature' });
  });

  test('that leaves the list is retired, not lost; its kind of answer never changes', async () => {
    const was = fieldService.fieldsFrom([{ name: 'Serial', type: 'text' }, { name: 'Weight', type: 'number', unit: 'kg' }]);
    const now = fieldService.fieldsFrom([{ key: 'weight', name: 'Weight', type: 'number', unit: 'kg' }], was);
    expect(now.map(field => [field.key, field.retired])).toEqual([['weight', false], ['serial', true]]);
    expect(fieldService.asked(now).map(field => field.key)).toEqual(['weight']);
    expect(await says(() => fieldService.fieldsFrom([{ key: 'weight', name: 'Weight', type: 'text' }], was))).toMatch(/cannot change once the field exists/);
  });

  test('a choice keeps its options\' keys, and a score its top', () => {
    const colour = one({ name: 'Colour', type: 'choice', options: ['Red', { name: 'Blue', names: { es: 'Azul' } }] });
    expect(colour.options).toEqual([{ key: 'red', name: 'Red', names: {} }, { key: 'blue', name: 'Blue', names: { es: 'Azul' } }]);
    const renamed = one({ ...colour, options: [{ key: 'red', name: 'Crimson' }, { key: 'blue', name: 'Blue' }] }, [colour]);
    expect(renamed.options.map(option => option.key)).toEqual(['red', 'blue']);
    expect(one({ name: 'Tidiness', type: 'score' }).max).toBe(5);
    expect(one({ name: 'Tidiness', type: 'score', max: 10 }).max).toBe(10);
  });

  test('is refused in words when it is not one', async () => {
    const refused = async (field, words) => expect(await says(() => one(field))).toMatch(words);
    await refused({ type: 'text' }, /Field 1 has no name/);
    await refused({ name: 'X' }, /pick what kind of answer/);
    await refused({ name: 'X', type: 'essay' }, /pick what kind of answer/);
    await refused({ name: 'X', type: 'reading', min: 5, max: 1 }, /lowest allowed is above the highest/);
    await refused({ name: 'X', type: 'reading', min: 'warm' }, /a limit is a number/);
    await refused({ name: 'X', type: 'choice', options: [] }, /at least one option/);
    await refused({ name: 'X', type: 'score', max: 50 }, /from 2 to 10/);
    await refused({ name: 'X', type: 'text', key: 'Bad Key' }, /small letters, numbers and _/);
    await refused({ name: 'X', type: 'text', names: { klingon: 'x' } }, /is not a language/);
    expect(await says(() => fieldService.fieldsFrom([{ key: 'a', name: 'A', type: 'text' }, { key: 'a', name: 'B', type: 'text' }]))).toMatch(/share the key a/);
    expect(await says(() => fieldService.fieldsFrom('fields'))).toMatch(/must be a list/);
    expect(await says(() => fieldService.fieldsFrom([{ name: 'X', type: 'photo' }], [], { types: ['text', 'number'] }))).toMatch(/not asked for here/);
    expect(await says(() => fieldService.fieldsFrom(Array.from({ length: 61 }, (_, i) => ({ name: `F${i}`, type: 'text' }))))).toMatch(/up to 60 fields/);
  });
});

describe('an answer', () => {
  let fields;
  beforeAll(() => {
    fields = fieldService.fieldsFrom([
      { name: 'Serial', type: 'text', required: true },
      { name: 'Weight', type: 'number', unit: 'kg' },
      { name: 'Zone 2', type: 'reading', unit: '°C', min: 180, max: 195 },
      { name: 'Colour', type: 'choice', options: ['Red', 'Blue'] },
      { name: 'Guard fitted', type: 'yes_no' },
      { name: 'Seal', type: 'pass_fail' },
      { name: 'Tidiness', type: 'score' },
      { name: 'Calibrated on', type: 'date' },
      { name: 'Owner', type: 'person' },
      { name: 'Gauge', type: 'thing' },
      { name: 'Picture', type: 'photo' }
    ]);
  });

  test('has one shape, and keeps the question, its unit and its limits as they read that day', async () => {
    const answers = await fieldService.answersFrom(fields, {
      serial: ' SN-1 ', weight: '12.5', zone_2: 190, colour: 'blue', guard_fitted: 'yes', seal: 'fail', tidiness: 4,
      calibrated_on: '2026-11-02', owner: String(person._id), gauge: String(line._id), picture: '/uploads/a.jpg'
    }, { by: person._id });
    const by = Object.fromEntries(answers.map(answer => [answer.field, answer]));
    expect(by.serial).toMatchObject({ name: 'Serial', type: 'text', value: 'SN-1', ok: null, source: 'person' });
    expect(by.weight).toMatchObject({ value: 12.5, unit: 'kg', ok: null });
    expect(by.zone_2).toMatchObject({ value: 190, unit: '°C', min: 180, max: 195, ok: true });
    expect(by.colour.value).toBe('blue');
    expect(by.guard_fitted.value).toBe(true);
    expect(by.seal).toMatchObject({ value: 'fail', ok: false });
    expect(by.tidiness.value).toBe(4);
    expect(by.owner.value).toBe(String(person._id));
    expect(String(by.serial.by)).toBe(String(person._id));
    expect(by.serial.at).toBeInstanceOf(Date);
    expect(fieldService.valuesOf(answers)).toMatchObject({ serial: 'SN-1', weight: 12.5, seal: 'fail' });

    // The plant changes the question: the answer given still says what was asked
    const changed = fieldService.fieldsFrom(fields.map(field => (field.key === 'zone_2' ? { ...field, name: 'Zone two', max: 185 } : field)), fields);
    const kept = await fieldService.answersFrom(changed, {}, { was: answers });
    expect(kept.find(answer => answer.field === 'zone_2')).toMatchObject({ name: 'Zone 2', max: 195, ok: true });
    const again = await fieldService.answersFrom(changed, { zone_2: 190 }, { was: answers });
    expect(again.find(answer => answer.field === 'zone_2')).toMatchObject({ name: 'Zone 2', value: 190 });
    const fresh = await fieldService.answersFrom(changed, { zone_2: 191 }, { was: answers });
    expect(fresh.find(answer => answer.field === 'zone_2')).toMatchObject({ name: 'Zone two', max: 185, ok: false });
  });

  test('a value a device sent is marked apart from one a person typed', async () => {
    const [typed] = await fieldService.answersFrom(fields, { serial: 'A', zone_2: 200 }, { partial: true }).then(list => list.filter(a => a.field === 'zone_2'));
    const [sent] = await fieldService.answersFrom(fields, { zone_2: 200 }, { source: 'device', partial: true });
    expect([typed.source, sent.source, sent.ok, sent.by]).toEqual(['person', 'device', false, null]);
    expect(await says(() => fieldService.answersFrom(fields, { zone_2: 1 }, { source: 'guess', partial: true }))).toMatch(/a person or from a device/);
  });

  test('a needed answer is asked for, unless the form is saved before it is finished; an empty answer takes one away', async () => {
    expect(await says(() => fieldService.answersFrom(fields, { weight: 3 }))).toBe('Serial is needed');
    expect(await says(() => fieldService.answersFrom(fields, { serial: '' }))).toBe('Serial is needed');
    const draft = await fieldService.answersFrom(fields, { weight: 3 }, { partial: true });
    expect(draft.map(answer => answer.field)).toEqual(['weight']);
    const cleared = await fieldService.answersFrom(fields, { serial: 'A', weight: '' }, { was: draft });
    expect(cleared.map(answer => answer.field)).toEqual(['serial']);
  });

  test('is refused in words when it does not fit its field', async () => {
    const refused = async (sent, words) => expect(await says(() => fieldService.answersFrom(fields, sent, { partial: true }))).toMatch(words);
    await refused({ weight: 'heavy' }, /Weight: the answer is a number/);
    await refused({ colour: 'green' }, /Colour: pick one of its options/);
    await refused({ guard_fitted: 'maybe' }, /yes or no/);
    await refused({ seal: true }, /pass or fail/);
    await refused({ tidiness: 6 }, /whole number from 0 to 5/);
    await refused({ calibrated_on: '2026-02-31' }, /a day written as YYYY-MM-DD/);
    await refused({ owner: 'Pam' }, /pick a person/);
    await refused({ owner: String(line._id) }, /not on record/);
    await refused({ gauge: String(person._id) }, /not in the plant's tree/);
    await refused({ serial: { $ne: null } }, /write the answer as text/);
    // A photo is one the app stored, never another site's address
    await refused({ picture: 'https://example.com/login' }, /Picture: add a photo/);
    await refused({ picture: 'javascript:alert(1)' }, /Picture: add a photo/);
    await refused({ picture: '/uploads/../../etc/passwd' }, /Picture: add a photo/);
    await refused({ made_up: 1 }, /made_up is not one of this form's fields/);
    await refused(['a'], /given by field/);
  });

  test('to a field since retired stays on the record, and is not asked again', async () => {
    const answers = await fieldService.answersFrom(fields, { serial: 'A', weight: 3 });
    const fewer = fieldService.fieldsFrom(fields.filter(field => field.key !== 'weight'), fields);
    const after = await fieldService.answersFrom(fewer, { serial: 'B' }, { was: answers });
    expect(after.map(answer => [answer.field, answer.value])).toEqual([['serial', 'B'], ['weight', 3]]);
    expect(await says(() => fieldService.answersFrom(fewer, { weight: 4 }, { was: answers }))).toMatch(/weight is not one of this form's fields/);
  });
});
