// client/src/components/landing/plants.js
// The demo site's plants: what the landing page says about each (the hero's three steps,
// the tour section's lead and stops) and each role's names. Each plant runs as its own
// copy of the app (server/simulator/packs/<key>.js on its own database); GET /api/demo
// gives this site's plant and sign-ins, and the other plants' addresses.
//
// The words are in locales/<language>/site.json under plants.<key> (English is the source).
// This file keeps what isn't words: the page and mark each tour stop opens, the line and
// note a history stop finds (they match the plant's own data, so they stay English), the
// bars' widths, the role names the sign-in buttons match, and the plant's pictures on the
// landing page (`screens`: its folder under client/public and each picture's file and size
// in pixels; their captions are the same for every plant, in site.json under screens).
//
// Every number in the words is the plant's own demo data and must match a fresh build of it
// (check each against a newly seeded demo plant and server/tests/simulator.test.js).
// Where a number moves from build to build, the words say "about" or "most".

import { localized } from './localized';

/** Each plant's data, by key, in the order the plant pills show them */
const PLANT_DATA = {
  cookie: {
    key: 'cookie',
    name: 'StaySolved Cookie Co.',
    hero: {
      report: {
        selected: 0
      },
      // (the app offers "Use this fix" only for one that has held there)
      fix: {
        held: true
      },
      forGood: {
        bars: [
          {
            width: 88
          },
          {
            width: 36
          },
          {
            width: 27
          }
        ]
      }
    },
    tourStops: [
      {
        live: 'topRootCause',
        page: '/issue-analytics?pareto=cause',
        target: 'pareto'
      },
      {
        page: '/issue-analytics?pareto=cause',
        target: 'shift-times',
        // The third shift's bar, the one this stop is about, is on the right
        side: 'left'
      },
      {
        history: {
          line: 'Line 3',
          note: 'parts crib is locked'
        }
      },
      {
        page: '/smed',
        target: 'changeover-times',
        // On a laptop the chart is too tall to clear; on the left the card covers only the
        // flat lines, not the allergen line's drop on the right
        side: 'left'
      }
    ],
    tourFinish: {
      role: 'technician',
      line: 'Line 3'
    },
    // The sizes are the files' own (plants.test.js checks them against client/public/demo)
    screens: {
      folder: '/demo/cookie',
      shots: {
        report: { file: 'report.jpg', width: 500, height: 794 },
        fix: { file: 'fix.jpg', width: 768, height: 662 },
        numbers: { file: 'numbers.jpg', width: 1100, height: 722 },
        causes: { file: 'causes.jpg', width: 1100, height: 473 }
      }
    },
    roles: {
      operator: {
        name: 'Operator'
      },
      technician: {
        name: 'Maintenance Technician'
      },
      supervisor: {
        name: 'Shift Supervisor'
      },
      quality_tech: {
        name: 'Quality Technician'
      },
      plant_manager: {
        name: 'Plant Manager'
      },
      admin: {
        name: 'Administrator'
      }
    }
  },
  medical: {
    key: 'medical',
    name: 'StaySolved Medical',
    hero: {
      report: {
        selected: 0
      },
      // (the app offers "Use this fix" only for one that has held there)
      fix: {
        held: true
      },
      forGood: {
        bars: [
          {
            width: 88
          },
          {
            width: 35
          }
        ]
      }
    },
    tourStops: [
      {
        analytics: {
          line: 'IV Cell 2',
          station: 'UV Bonding'
        },
        target: 'weekly-trend'
      },
      {
        history: {
          line: 'IV Cell 2',
          note: 'only on nest 2',
          search: 'nest 2'
        }
      },
      {
        history: {
          line: 'Extrusion 1',
          search: '',
          find: 'Changeover completed'
        }
      },
      {
        history: {
          line: 'Catheter Cell 3',
          note: 'Hourly peel tests',
          search: 'Seal strength',
          find: 'Seal strength failure'
        }
      }
    ],
    tourFinish: {
      role: 'technician',
      line: 'Catheter Cell 3'
    },
    // The sizes are the files' own (plants.test.js checks them against client/public/demo)
    screens: {
      folder: '/demo/medical',
      shots: {
        report: { file: 'report.jpg', width: 500, height: 794 },
        fix: { file: 'fix.jpg', width: 768, height: 771 },
        numbers: { file: 'numbers.jpg', width: 1100, height: 722 },
        causes: { file: 'causes.jpg', width: 1100, height: 478 }
      }
    },
    roles: {
      operator: {
        name: 'Assembler'
      },
      technician: {
        name: 'Maintenance Technician'
      },
      supervisor: {
        name: 'Production Supervisor'
      },
      quality_tech: {
        name: 'Quality Engineer'
      },
      plant_manager: {
        name: 'Plant Manager'
      },
      admin: {
        name: 'Administrator'
      }
    }
  },
  automotive: {
    key: 'automotive',
    name: 'StaySolved Auto Parts',
    hero: {
      report: {
        selected: 0
      },
      // (the app offers "Use this fix" only for one that has held there)
      fix: {
        held: false
      },
      forGood: {
        bars: [
          {
            width: 88
          },
          {
            width: 67
          },
          {
            width: 54
          }
        ]
      }
    },
    tourStops: [
      {
        page: '/smed',
        target: 'changeover-times'
      },
      {
        history: {
          line: 'Press 3',
          note: 'same corner',
          search: 'same corner'
        }
      },
      {
        analytics: {
          line: 'Weld Cell 4',
          station: 'Robot 1'
        },
        target: 'weekly-trend'
      },
      {
        history: {
          line: 'Weld Cell 4',
          note: 'vision check flagged',
          search: 'Missing weld nut',
          find: 'Missing weld nut'
        }
      }
    ],
    tourFinish: {
      role: 'technician',
      line: 'Weld Cell 4'
    },
    // The sizes are the files' own (plants.test.js checks them against client/public/demo)
    screens: {
      folder: '/demo/automotive',
      shots: {
        report: { file: 'report.jpg', width: 500, height: 794 },
        fix: { file: 'fix.jpg', width: 768, height: 750 },
        numbers: { file: 'numbers.jpg', width: 1100, height: 722 },
        causes: { file: 'causes.jpg', width: 1100, height: 473 }
      }
    },
    roles: {
      operator: {
        name: 'Production Operator'
      },
      technician: {
        name: 'Maintenance Technician'
      },
      supervisor: {
        name: 'Shift Supervisor'
      },
      quality_tech: {
        name: 'Quality Inspector'
      },
      plant_manager: {
        name: 'Plant Manager'
      },
      admin: {
        name: 'Administrator'
      }
    }
  }
};

export const DEMO_PLANTS = Object.keys(PLANT_DATA).map(key => localized(`plants.${key}`, PLANT_DATA[key]));

/** A plant's landing data, or the cookie plant's for a plant this file doesn't know */
export const plantFor = key => DEMO_PLANTS.find(p => p.key === key) || DEMO_PLANTS[0];
