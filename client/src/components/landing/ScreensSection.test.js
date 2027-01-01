// client/src/components/landing/ScreensSection.test.js
// The landing page's pictures of the app: four screens of this site's demo plant, from that
// plant's folder, each with words for someone who can't see it and a size that holds its
// place while it loads; and their words in every language.

import fs from 'node:fs';
import path from 'node:path';

import React, { act } from 'react';

import { createScreen, fakeServer } from '../../testUtils/screen';
import LandingPage from './LandingPage';
import ScreensSection from './ScreensSection';
import { plantFor } from './plants';

const LOCALES = path.resolve(__dirname, '../../locales');
const words = language => JSON.parse(fs.readFileSync(path.join(LOCALES, language, 'site.json'), 'utf8'));

let screen;

beforeEach(() => { screen = createScreen(); });
afterEach(() => screen.close());

const section = () => document.getElementById('screens');
const pictures = () => [...section().querySelectorAll('img')];
const fileOf = img => img.getAttribute('src').split('/').pop();

describe('the pictures of the app on the landing page', () => {
  test('are four screens of the plant, each with alt text, a size and a caption', () => {
    const plant = plantFor('cookie');
    screen.show(<ScreensSection plant={plant} />);

    expect(screen.byText('Here is what it looks like.').tagName).toBe('H2');
    expect(pictures().map(fileOf)).toEqual(['report.jpg', 'fix.jpg', 'numbers.jpg', 'causes.jpg']);

    const said = words('en').screens.shots;
    pictures().forEach((img) => {
      const name = fileOf(img).replace('.jpg', '');
      const { width, height } = plant.screens.shots[name];
      expect(img.getAttribute('src')).toBe(`/demo/cookie/${name}.jpg`);
      expect(img.getAttribute('alt')).toBe(said[name].alt);
      expect(img.getAttribute('alt').length).toBeGreaterThan(20);
      expect(img.getAttribute('width')).toBe(String(width));
      expect(img.getAttribute('height')).toBe(String(height));
      expect(img.getAttribute('loading')).toBe('lazy');
      expect(img.getAttribute('decoding')).toBe('async');
      // A link to the picture itself, to open and zoom on a phone
      expect(img.closest('a').getAttribute('href')).toBe(`/demo/cookie/${name}.jpg`);
      // Its caption, in the same figure: who is doing what
      const figure = img.closest('figure');
      expect(figure.querySelector('figcaption h3').textContent).toBe(said[name].title);
      expect(figure.querySelector('figcaption p').textContent).toBe(said[name].text);
    });

    // Only the demo plant's numbers appear, and they are called demo data
    expect(screen.byText('Screens from the demo plant, StaySolved Cookie Co., with its demo data.')).toBeTruthy();
  });

  test('on a plant\'s own demo site are that plant\'s, between "How it works" and the tour', async () => {
    fakeServer({ 'GET /demo': { enabled: true, plant: { key: 'medical' }, logins: [], password: 'x', sites: {} } });
    screen.show(<LandingPage />);
    await screen.settle();

    const medical = plantFor('medical').screens.shots;
    expect(pictures()).toHaveLength(4);
    pictures().forEach((img) => {
      const name = fileOf(img).replace('.jpg', '');
      expect(img.getAttribute('src')).toBe(`/demo/medical/${medical[name].file}`);
      expect(img.getAttribute('alt')).toBeTruthy();
      expect(img.getAttribute('width')).toBe(String(medical[name].width));
      expect(img.getAttribute('height')).toBe(String(medical[name].height));
    });
    expect(screen.byText('Screens from the demo plant, StaySolved Medical, with its demo data.')).toBeTruthy();

    // The hero draws the board's three steps, so the board's picture stays in the README
    expect(document.querySelector('img[src$="board.jpg"]')).toBeNull();

    const order = [...document.querySelectorAll('main section')].map(s => s.id);
    expect(order.slice(order.indexOf('how'), order.indexOf('tour') + 1)).toEqual(['how', 'screens', 'tour']);
  });

  test('are not fetched until the site has said which plant it is', () => {
    screen.show(<ScreensSection plant={plantFor('cookie')} ready={false} />);

    // Their places are held (a size each), with no address a browser could fetch yet
    expect(pictures()).toHaveLength(4);
    pictures().forEach((img) => {
      expect(img.hasAttribute('src')).toBe(false);
      expect(img.getAttribute('width')).toBeTruthy();
      expect(img.getAttribute('height')).toBeTruthy();
    });
  });

  test('leave out a picture the server does not have, and the section with none', () => {
    const fails = img => act(() => { img.dispatchEvent(new Event('error')); });
    screen.show(<ScreensSection plant={plantFor('cookie')} />);

    fails(pictures()[1]);
    expect(pictures().map(fileOf)).toEqual(['report.jpg', 'numbers.jpg', 'causes.jpg']);
    expect(section().querySelectorAll('figure')).toHaveLength(3);

    // One at a time, as a browser says so (the rows are laid out again after each)
    fails(pictures()[0]);
    fails(pictures()[0]);
    expect(pictures().map(fileOf)).toEqual(['causes.jpg']);
    fails(pictures()[0]);
    expect(section()).toBeNull();
  });

  test('are no section at all for a plant with no pictures', () => {
    screen.show(<ScreensSection plant={{ ...plantFor('cookie'), screens: undefined }} />);
    expect(section()).toBeNull();
  });
});

describe('the public pages\' words', () => {
  const keys = (value, at = '') => (value && typeof value === 'object'
    ? Object.entries(value).flatMap(([key, inner]) => keys(inner, `${at}/${key}`))
    : [at]);
  const languages = fs.readdirSync(LOCALES).filter(name => fs.existsSync(path.join(LOCALES, name, 'site.json')));

  test('are there in every language, key for key', () => {
    expect(languages).toEqual(expect.arrayContaining(['en', 'es']));
    const english = keys(words('en')).sort();
    expect(english).toEqual(expect.arrayContaining(['/screens/heading', '/screens/shots/report/alt', '/landingPage/screensFrom']));
    languages.forEach((language) => {
      expect({ language, keys: keys(words(language)).sort() }).toEqual({ language, keys: english });
    });
  });

  test('say something for each picture: a title, a caption and alt text', () => {
    languages.forEach((language) => {
      const { shots } = words(language).screens;
      expect(Object.keys(shots)).toEqual(['report', 'fix', 'numbers', 'causes']);
      Object.values(shots).forEach((shot) => {
        expect(Object.keys(shot)).toEqual(['title', 'text', 'alt']);
        Object.values(shot).forEach(text => expect(text.trim().length).toBeGreaterThan(10));
      });
    });
  });
});
