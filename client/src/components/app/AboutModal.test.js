// client/src/components/app/AboutModal.test.js
// About this app: the version, the copyright, the licence and its text, and a link to the
// source code the server names (this project's repository, or a plant's own changed copy).

import fs from 'node:fs';
import path from 'node:path';
import React, { act } from 'react';

import { applyLanguage } from '../../i18n';
import { createScreen, fakeServer } from '../../testUtils/screen';
import AboutModal, { COPYRIGHT } from './AboutModal';

let screen;
beforeEach(() => { screen = createScreen(); fakeServer({}); });
afterEach(() => screen.close());

const sourceLink = () => [...document.querySelectorAll('a')].find(link => link.textContent === 'Source code');

describe('the About window', () => {
  it('says the version and the licence, and links to the source the server names', () => {
    screen.show(<AboutModal onClose={() => {}} />, { plant: { about: { version: '0.1.0', sourceUrl: 'https://github.com/staysolved/staysolved' } } });
    expect(screen.text()).toContain('Version 0.1.0');
    expect(screen.text()).toContain('AGPL-3.0');
    expect(sourceLink().getAttribute('href')).toBe('https://github.com/staysolved/staysolved');
    expect(screen.text()).toContain('Licences of the software in the browser app');
  });

  it('says whose copyright it is, as NOTICE does, and the licence\'s name opens its text, in each language', async () => {
    expect(fs.readFileSync(path.resolve(__dirname, '../../../../NOTICE'), 'utf8').split('\n')).toContain(COPYRIGHT);
    const licence = () => [...document.querySelectorAll('a')].find(link => link.textContent === 'AGPL-3.0');
    screen.show(<AboutModal onClose={() => {}} />);
    expect(screen.text()).toContain(COPYRIGHT);
    expect(licence().getAttribute('href')).toBe('https://www.gnu.org/licenses/agpl-3.0.html');
    expect(licence().parentElement.textContent).toBe('StaySolved is free software under the GNU Affero General Public License 3.0 (AGPL-3.0), with no warranty.');
    await act(() => applyLanguage('es'));
    expect(licence().parentElement.textContent).toBe('StaySolved es software libre bajo la Licencia Pública General Affero de GNU 3.0 (AGPL-3.0), sin garantía.');
    await act(() => applyLanguage('en'));
  });

  it('shows no source link before the server has said where it is', () => {
    screen.show(<AboutModal onClose={() => {}} />);
    expect(sourceLink()).toBeUndefined();
    expect(screen.text()).toContain('AGPL-3.0');
  });
});
