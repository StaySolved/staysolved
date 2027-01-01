/**
 * The Help Center's categories, in the order the Help Center shows them.
 * Client counterpart: client/src/constants/help.js (keep in sync; tests/helpArticles.test.js
 * checks it). A new category also needs a line under "categories" in each language's help.json.
 */
const HELP_CATEGORIES = [
  'Getting Started',
  'Profile & Settings',
  'Operations',
  'Quality',
  'Maintenance',
  'Safety',
  'Kaizen',
  '6S',
  'Training',
  'Documents',
  'Merlin',
  'Admin',
  'Troubleshooting'
];

module.exports = { HELP_CATEGORIES };
