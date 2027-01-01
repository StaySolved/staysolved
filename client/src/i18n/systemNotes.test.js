// client/src/i18n/systemNotes.test.js
// Automatic notes: built from messageKey and params in the reader's
// language; older notes without them fall back to their stored text.

const mockState = { language: 'en' };
const lines = {
  en: { 'issues:notes.auto.statusChangedFrom': 'Status changed from {{from}} to {{to}}', 'issues:statuses.open': 'Open', 'issues:statuses.in_progress': 'In Progress' },
  es: { 'issues:notes.auto.statusChangedFrom': 'Estado cambiado de {{from}} a {{to}}', 'issues:statuses.open': 'Abierto', 'issues:statuses.in_progress': 'En proceso' }
};
vi.mock('./index', () => ({
  __esModule: true,
  DEFAULT_LANGUAGE: 'en',
  default: {
    get language() { return mockState.language; },
    exists: key => key in lines[mockState.language],
    t: (key, values = {}) => (lines[mockState.language][key] || values.defaultValue || key).replace(/{{(\w+)}}/g, (_, k) => values[k])
  }
}));

const { workNoteText } = await import('./systemNotes');
const note = { isSystemGenerated: true, text: 'Status changed from Open to In Progress', messageKey: 'statusChangedFrom', params: { from: 'open', to: 'in_progress' } };

test('built from its key and values, in English and Spanish', () => {
  mockState.language = 'en';
  expect(workNoteText(note)).toBe('Status changed from Open to In Progress');
  mockState.language = 'es';
  expect(workNoteText(note)).toBe('Estado cambiado de Abierto a En proceso');
});

test('a note people typed, and an old note without a key, show as stored', () => {
  mockState.language = 'en';
  expect(workNoteText({ text: 'Checked the belt' })).toBe('Checked the belt');
  expect(workNoteText({ isSystemGenerated: true, text: 'Something old' })).toBe('Something old');
});
