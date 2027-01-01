// config/events.js
// The things that happen in a plant that someone can be told about, declared once
// (services/tellService.js reads them; Plant Settings > Who is told lists them). An event
// is raised where it happens with tellService.happened(key, what); one marked `state` is
// found by tellService.sweep(), which runs every minute. `plant: true`: with no
// rule written for it yet, it goes to the plant's own channels, as it did before rules.

module.exports = {
  'call.reported': { says: 'A call is reported', plant: true },
  'call.back': { says: 'A problem is back', plant: true },
  'hold.placed': { says: 'Product is put on hold' },
  'check.failed': { says: 'A check is finished with a failed answer' },
  'action.passed_up': { says: 'An action is passed up' },
  'purchase.asked': { says: 'A purchase request waits for approval' },
  'purchase.approved': { says: 'A purchase request is ready to order' },
  // The person who asked is told when theirs is refused or has arrived (services/purchaseService.js)
  'purchase.refused': { says: 'A purchase request of yours is refused', own: true },
  'purchase.arrived': { says: 'What you asked for has arrived', own: true },
  // Time off (HR): the person is told of the answer; one not answered is told of by the plant's rules
  'leave.answered': { says: 'Your time off was answered', own: true },

  // A person's own saved view, sent to them on the schedule they set (services/viewService.js).
  // It is theirs alone: no rule is written for it.
  'view.scheduled': { says: 'A saved view is sent', own: true },

  // Something that has been in a state for so long (a rule says how long, in minutes;
  // `usual` is what the form starts at). A second rule with a longer wait is the escalation.
  'call.waiting': { says: 'A call has waited for someone to start on it', state: true, usual: 15 },
  'action.late': { says: 'An action is past its day', state: true, usual: 0 },
  'hold.open': { says: 'Product has been on hold', state: true, usual: 1440 },
  'tempfix.in_place': { says: 'A temporary fix has been in place', state: true, usual: 10080 },
  'check.not_done': { says: 'A check was not done in its period', state: true, usual: 0 },
  'purchase.late': { says: 'An order is past the day it was due', state: true, usual: 0 },
  'problem.step_late': { says: 'A step of a problem-solving record is past its day', state: true, usual: 0 },
  'leave.unanswered': { says: 'Time off has waited for an answer', state: true, usual: 1440 }
};
