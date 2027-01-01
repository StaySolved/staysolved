/**
 * Character length limits for model fields and validation rules.
 * Grouped by semantic size tier for consistency.
 */

module.exports = {
  // ── Minimum lengths ──
  MIN_KEY: 2,
  MIN_NAME: 1,
  MIN_TITLE: 3,
  MIN_DESCRIPTION_SHORT: 5,
  MIN_DESCRIPTION_MEDIUM: 10,

  // ── Short fields (labels, keys, identifiers) ──
  MAX_KEY: 50,               // role key, parameter key, area key
  MAX_KEY_SHORT: 30,          // short keys
  MAX_NAME_SHORT: 50,         // first/last name, unit, line number, PO number, phone
  MAX_NAME_MEDIUM: 100,       // role name, permission name, area name, title, reporter name
  MAX_ICON: 50,               // icon identifiers

  // ── Medium fields (titles, single-line descriptions) ──
  MAX_TITLE: 200,             // item name, location, vendor, problem name

  // ── Long fields (descriptions, comments, notes) ──
  MAX_DESCRIPTION_SHORT: 500, // role desc, permission desc, issue notes, safety actions, denial reason, 6S, cancel reason
  MAX_DESCRIPTION_LONG: 1000, // kaizen description, instructions, 6S recommendations, purchase notes, training instructions
  MAX_DESCRIPTION_XLARGE: 2000, // safety incident full description, asset notes

  // ── Very long fields (body text, free-form content) ──
  MAX_BODY: 5000,             // training text response

  // ── Password ──
  MIN_PASSWORD: 8,

  // ── MFA code ──
  MIN_MFA_CODE: 6,
  MAX_MFA_CODE: 8,

  // ── Specialized limits ──
  MAX_REASON: 200,            // edit reason
  MAX_NOTES: 500,             // reviewer notes, completion notes
  MAX_COMMENT: 500,           // comments
  MAX_INSTRUCTIONS: 1000,     // completion instructions

  // ── Duration (minutes) ──
  MIN_DURATION_MINUTES: 1,
  MAX_DURATION_MINUTES: 480,  // 8 hours
  MAX_TRAINING_DURATION: 180, // 3 hours
};
