// config/forms.js
// The forms a plant can set up: for each, which of its own fields can be
// hidden or made needed. A form keeps its layout; the plant chooses among what is listed
// here and adds fields of its own in one set place (services/formService.js).
//
//   key         the form's name in the API and in the wording files (forms.<key>)
//   record      what a filled form is saved on, in words
//   module      the module it belongs to; left off the set-up page while that module is off
//   always      how many fields the form asks whatever the plant chooses (they are not listed:
//               a product's name, the problem on a report), for the count on the set-up page
//   builtIn     the fields of the form that can be changed:
//     key         the field's name in the wording files (forms.<form>.<key>)
//     name        in words, for a refusal ("Revision is needed")
//     in          where the request carries it (a key of the body)
//     canHide     the plant may take it off the form
//     canRequire  the plant may refuse a save without it
//     neededAtFirst  needed until the plant says otherwise (what the form asked for before it
//                 could be set up)
//
// A field that is not listed is part of the form and stays as it is (a product's name, the
// problem on a report). Adding a form here is all it takes for the set-up page to offer it;
// the form's own route then calls formService.refuseMissing and formService.answersFor.

const FORMS = [
  {
    key: 'product',
    always: 2,
    record: 'a product',
    builtIn: [
      { key: 'family', name: 'Family', in: 'family', canHide: true, canRequire: true },
      { key: 'revision', name: 'Revision', in: 'revision', canHide: true, canRequire: true },
      { key: 'stage', name: 'Stage', in: 'stage', canHide: true, canRequire: true },
      { key: 'toolings', name: 'Tooling', in: 'associatedToolings', canHide: true, canRequire: false }
    ]
  },
  {
    // The form that adds a person and the one that changes one (their name, how they sign
    // in, their role and their crew or shift are the form's and stay)
    key: 'person',
    always: 3,
    record: 'a person',
    builtIn: [
      { key: 'trades', name: 'Trades', in: 'trades', canHide: true, canRequire: true },
      { key: 'areas', name: 'Areas', in: 'areas', canHide: true, canRequire: true },
      { key: 'lines', name: 'Lines', in: 'lines', canHide: true, canRequire: true },
      { key: 'reportsTo', name: 'Reports to', in: 'reportsTo', canHide: true, canRequire: true },
      { key: 'standIn', name: 'Stand-in', in: 'standIn', canHide: true, canRequire: false }
    ]
  },
  {
    // What a person fills to report a problem on a line (the problem itself is the form's
    // and stays). A report of a problem that is already open adds to that issue, and is
    // asked the same.
    key: 'issue_report',
    always: 1,
    record: 'a report',
    builtIn: [
      { key: 'station', name: 'Station', in: 'stationId', canHide: true, canRequire: false },
      { key: 'comments', name: 'Details', in: 'additionalComments', canHide: true, canRequire: true },
      { key: 'photo', name: 'A photo', in: 'images', canHide: true, canRequire: true }
    ]
  },
  {
    // What a person fills to record a fix, and to correct one. The root cause, the actions
    // taken and what it belongs to are the form's and stay. Details are already asked for
    // unless the fix is the usual one for that problem; "needed" asks for them every time.
    key: 'issue_resolve',
    always: 3,
    record: 'a fix',
    builtIn: [
      { key: 'details', name: 'Details of the fix', in: 'additionalComments', canHide: false, canRequire: true },
      { key: 'whoElse', name: 'Who else fixed it', in: 'alsoFixedBy', canHide: true, canRequire: false },
      { key: 'temporary', name: 'The temporary fix tick', in: 'isTemporary', canHide: true, canRequire: false },
      { key: 'photo', name: 'A photo', in: 'images', canHide: true, canRequire: true }
    ]
  },
  {
    // What quality fills to put product on hold for a quality problem (whether it is on hold,
    // the products, how much and where are the form's and stay). Both fields were asked on
    // every hold before; they stay needed until the plant says otherwise.
    key: 'hold',
    module: 'quality',
    always: 3,
    record: 'a hold',
    builtIn: [
      { key: 'cleanPoint', name: 'The clean point', in: 'cleanPointDescription', canHide: true, canRequire: true, neededAtFirst: true },
      { key: 'tag', name: 'The hold tag', in: 'holdTagNumber', canHide: true, canRequire: true, neededAtFirst: true }
    ]
  }
];

module.exports = { FORMS };
