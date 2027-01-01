// client/src/components/landing/content.js
// The public pages' words, kept apart from their layout so they're easy to review. The words
// are in locales/<language>/site.json (English is the source); this file adds what isn't
// words: links and icons.
// Everything they say must stay true of the app as it is: no made-up numbers or
// customers. The demo plants' own numbers are in plants.js and site.json, labelled as demo data.

import { Calendar, ClipboardCheck, HelpCircle, Moon, Repeat, Server, Tablet, Wrench } from 'lucide-react';

import { localized, siteWords } from './localized';

/** The header's links; the landing page's sections are #how, #tour and #cost */
export const SITE_LINKS = localized('links', [
  { to: '/#how' },
  { to: '/#tour' },
  { to: '/#cost' },
  { to: '/install' }
]);

/** The footer's line, in the person's language */
export const footerLine = () => siteWords('footerLine');

export const HERO = localized('hero', {});

/** "Sound familiar?": problems a plant knows */
export const PROBLEMS = localized('problems', {
  cards: [{ icon: Moon }, { icon: Repeat }, { icon: HelpCircle }, { icon: Calendar }]
});

/** "How it works": three steps, one person each */
export const HOW = localized('how', {});

/** "Here is what it looks like": the captions of the app's own screens, the same for every plant */
export const SCREENS = localized('screens', {});

/**
 * The landing page's pictures, in this order; each plant's files and sizes are in plants.js
 * (board.jpg, in the same folders, is the README's)
 */
export const LANDING_SCREENS = ['report', 'fix', 'numbers', 'causes'];

/** The tour section; each plant's lead and stops are in plants.js */
export const TOUR = localized('tour', {});

/** "What it really takes": the honest list */
export const COST = localized('cost', {
  cards: [{ icon: Server }, { icon: Tablet }, { icon: Wrench }, { icon: ClipboardCheck, highlight: true }]
});

/** Questions people ask before they try it, by id */
export const FAQS = localized('faqs', [
  { id: 'free' },
  { id: 'needs' },
  { id: 'plc' },
  { id: 'oee' },
  { id: 'data' },
  { id: 'teams' },
  { id: 'who' },
  { id: 'demo' },
  { id: 'help' },
  { id: 'replaces' },
  { id: 'languages' },
  { id: 'validated' },
  { id: 'licence' },
  { id: 'security' },
  { id: 'hears' },
  { id: 'people' }
]);

export const faqHeading = () => siteWords('faqHeading');

/** The landing page's questions, in this order (the others are for the install page) */
export const LANDING_FAQ = ['free', 'licence', 'replaces', 'plc', 'oee', 'hears', 'people', 'data', 'security', 'teams', 'languages', 'validated', 'who'];

/** The navy band at the end */
export const FINAL = localized('final', {});
