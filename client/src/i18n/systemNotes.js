// client/src/i18n/systemNotes.js
// Automatic work notes in the person's language. The
// server stores each one's messageKey and params, built here in any language. Older notes
// are English text with an eventType ("Status changed from Open to In Progress", "Fix applied,
// monitoring: ..."); these patterns turn the ones it writes, old and new, into the
// language's line, keeping the values in them (a fix, a reason, a name). In English, or
// for a note no pattern knows, the stored text shows as written.

import i18n, { DEFAULT_LANGUAGE } from './index';

// English status names the server writes, to their keys
const STATUS_KEYS = { open: 'open', 'in progress': 'in_progress', 'long-term action': 'long_term_action', resolved: 'resolved' };
const status = text => {
  const key = STATUS_KEYS[text.trim().toLowerCase()];
  return key ? i18n.t(`issues:statuses.${key}`) : text;
};

const PATTERNS = [
  [/^Status changed from (.+) to (.+)$/, m => ['statusChangedFrom', { from: status(m[1]), to: status(m[2]) }]],
  [/^Status changed to (.+)$/, m => ['statusChangedTo', { to: status(m[1]) }]],
  [/^(?:Issue resolved|Resolved): (.+)$/, m => ['resolved', { cause: m[1] }]],
  [/^Fix applied, monitoring: (.+)$/, m => ['monitoringStarted', { fix: m[1] }]],
  [/^Monitoring confirmed — fix was effective$/, () => ['monitoringConfirmed', {}]],
  [/^Fix was ineffective: (.+)$/, m => ['ineffective', { reason: m[1] }]],
  [/^Monitoring: problem came back, fix not effective$/, () => ['cameBack', {}]],
  [/^Issue deferred: (.+) — (.+)$/, m => ['deferred', { reason: m[1], action: m[2] }]],
  [/^Issue resumed from long-term action$/, () => ['resumed', {}]],
  [/^Issue recurred — reported by (.+?)\.( Reopened from long-term action\.)?$/, m => [m[2] ? 'recurredReopened' : 'recurred', { name: m[1] }]]
];

// Statuses as notes store them now (keys), to the language's words
const statusWord = key => i18n.t(`issues:statuses.${key}`, { defaultValue: key });

/** The text to show for a work note */
export function workNoteText(note) {
  if (!note?.isSystemGenerated) return note?.text;
  // Newer notes carry their message and values: built in any language
  if (note.messageKey && i18n.exists(`issues:notes.auto.${note.messageKey}`)) {
    const params = { ...(note.params || {}) };
    if (params.from) params.from = statusWord(params.from);
    if (params.to) params.to = statusWord(params.to);
    return i18n.t(`issues:notes.auto.${note.messageKey}`, params);
  }
  // Older notes: their English text, read back by pattern
  if (i18n.language === DEFAULT_LANGUAGE) return note.text;
  for (const [pattern, toKey] of PATTERNS) {
    const match = note.text?.match(pattern);
    if (match) {
      const [key, values] = toKey(match);
      return i18n.t(`issues:notes.auto.${key}`, values);
    }
  }
  return note.text;
}

export default workNoteText;
