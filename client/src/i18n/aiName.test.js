// client/src/i18n/aiName.test.js
// What the plant calls the AI assistant is a word every sentence can use: {{ai}}.

import i18n, { setAiName, setNames, setTermVariables, DEFAULT_AI_NAME, METHOD_NAMES } from './index';

afterEach(() => setNames({ ai: DEFAULT_AI_NAME, ...METHOD_NAMES }));

describe('the plant\'s name for the AI assistant', () => {
  it('is Merlin until the plant says otherwise, in a name and inside a sentence', () => {
    expect(i18n.t('merlin:constants.merlin')).toBe('Merlin');
    expect(i18n.t('ai', { defaultValue: 'Ask {{ai}} about this' })).toBe('Ask Merlin about this');
  });

  it('follows the plant\'s settings, and tells the screens that are showing', () => {
    let told = 0;
    const count = () => { told += 1; };
    i18n.on('languageChanged', count);
    setAiName('Sparky');
    expect(i18n.t('merlin:constants.merlin')).toBe('Sparky');
    expect(i18n.t('ai', { defaultValue: 'Ask {{ai}} about this' })).toBe('Ask Sparky about this');
    // The same name again draws nothing again
    setAiName('Sparky');
    expect(told).toBe(1);
    i18n.off('languageChanged', count);
  });

  it('6S and Kaizen are the plant\'s names too: a plant that says 5S reads 5S', () => {
    expect(i18n.t('nav:menu.6sTrends')).toBe('6S Trends');
    expect(i18n.t('improve:kaizenList.kaizenSuggestions')).toBe('Kaizen Suggestions');
    setNames({ sixs: '5S', kaizen: 'Ideas' });
    expect(i18n.t('nav:menu.6sTrends')).toBe('5S Trends');
    expect(i18n.t('improve:kaizenList.kaizenSuggestions')).toBe('Ideas Suggestions');
    // The assistant keeps its name when only the others are given
    expect(i18n.t('merlin:constants.merlin')).toBe('Merlin');
  });

  it('the plant\'s word for a station is in every sentence that names one, without the screen passing it', () => {
    const keys = [{ key: 'station', plural: 'stations' }];
    expect(i18n.t('issues:report.station')).toBe('Station (optional)');
    expect(i18n.t('analytics:issues.allStations')).toBe('All stations');
    setTermVariables({ station: 'Cell', stations: 'Cells', lower: { station: 'cell', stations: 'cells' } }, keys);
    expect(i18n.t('issues:report.station')).toBe('Cell (optional)');
    expect(i18n.t('analytics:issues.allStations')).toBe('All cells');
    // A screen that passes its own value still wins
    expect(i18n.t('analytics:issues.allStations', { stations: 'benches' })).toBe('All benches');
    setTermVariables({ station: 'Station', stations: 'Stations', lower: { station: 'station', stations: 'stations' } }, keys);
  });

  it('no sentence on a screen spells the name out: each says {{ai}}', () => {
    const spelled = [];
    const walk = (value, path) => {
      if (typeof value === 'string') { if (/Merlin|\b6S\b|\bKaizen\b/.test(value)) spelled.push(path); return; }
      Object.entries(value || {}).forEach(([key, inner]) => walk(inner, `${path}.${key}`));
    };
    ['en', 'es'].forEach(language => Object.entries(i18n.store.data[language] || {}).forEach(([namespace, bundle]) => walk(bundle, `${language}:${namespace}`)));
    // (the set-up page does, on purpose: it says which name is being changed)
    expect(spelled.filter(path => !path.includes(':admin.wordingSettings.'))).toEqual([]);
  });
});
