// server/seeds/merlinKnowledge.js
// Default MerlinKnowledge entries.
// Seeding is idempotent: uses upsert on `key`, so user edits are NOT overwritten.

const TECHNICAL_ROLES = ['technician', 'engineer', 'operator', 'engineering_manager', 'admin'];

const defaultEntries = [
  // ─────────────────────────────────────────────────────────────────────
  // Entry 1: Plant Operations — a template each plant fills in via the admin UI
  // ─────────────────────────────────────────────────────────────────────
  {
    key: 'plant_operations',
    title: 'Plant Operations Overview',
    category: 'operations',
    includeFor: TECHNICAL_ROLES,
    order: 0,
    content: `This plant overview has not been filled in yet. Until it is, do not assume anything about the plant's equipment, process steps or utilities — ask, or use your tools.

(Admins: replace this text with a description of your plant. Useful things to cover:
1. What the plant makes and the main process steps, from raw material to shipped part.
2. Main equipment: machine types, makes and models, and what each line or cell includes (robots, conveyors, tooling, inspection).
3. Utilities: compressed air, cooling, power, material handling — and which machines share them.
4. Quality checks: where parts are inspected and how.
5. Known recurring problems and what usually causes them.)`
  },

  // ─────────────────────────────────────────────────────────────────────
  // Entry 2: Who does what — a template each plant fills in too
  // ─────────────────────────────────────────────────────────────────────
  {
    key: 'org_structure',
    title: 'Organizational Structure',
    category: 'organization',
    includeFor: [],  // all roles
    order: 0,
    content: `Who does what in this plant has not been filled in yet. Until it is, do not assume who reports to whom or who is responsible for what — ask, or use your tools.

(Admins: replace this text with your plant's roles: what each one does, who they report to, and who to call for which kind of problem.)`
  },

  // ─────────────────────────────────────────────────────────────────────
  // Entry 3: Diagnostic Reasoning Framework
  // ─────────────────────────────────────────────────────────────────────
  {
    key: 'diagnostic_framework',
    title: 'Diagnostic Reasoning Framework',
    category: 'diagnostics',
    includeFor: TECHNICAL_ROLES,
    order: 0,
    content: `When troubleshooting, use this structured reasoning:

1. PROCESS FLOW TRACING:
  Trace the full production path to isolate the failure point:
  Material/components in → Machine process → Part handling (robot, conveyor, feeder) → Secondary operations → Inspection → Delivery to operator or packing
  - If parts aren't reaching the end of the line, work BACKWARDS from where they stop.
  - If parts have defects, work FORWARD from where the part is formed or assembled.

2. COMMON FAILURE MODE DIAGNOSTICS:

  ROBOT / AUTOMATION CRASH OR MISHANDLING:
  - IF crashes while placing or transferring → Check gripper hold (lost grip = part shift), fixture alignment, part dimensions out of spec
  - IF crashes during pickup → Check pickup position, machine open/home position, gripper alignment to part
  - IF intermittent → Suspect temperature variation, a developing vacuum or air leak, or a loose gripper component

  GRIPPER / VACUUM ISSUES:
  - IF part drops during transfer → Check vacuum generators, suction cup wear, air supply pressure at the valve block
  - IF sensor shows part present but part drops → Sensor threshold drift, partial vacuum seal
  - IF all grippers failing → Upstream air supply issue (valve block, main air line, compressor)

  MATERIAL ISSUES:
  - IF process suddenly inconsistent → Check material lot change, moisture/drying, mix ratio, contamination
  - IF contamination in parts → Check material handling path, rework quality, cleaning/purge practice

  TEMPERATURE / COOLING PROBLEMS:
  - IF deformed parts or dimensional drift → Cooling time, water temperature/flow, heater or controller faults
  - IF cycle time increasing → Check cooling water temperature, chiller performance, blocked cooling channels
  - IF one cavity, station or fixture worse than others → Blocked or swapped circuit for that position, uneven cooling or heating

  TOOLING:
  - IF defect appears gradually → Tool wear; check against tool life and last PM
  - IF defect appears right after a changeover → Wrong or mis-set tooling, connections swapped, settings not updated

  SENSOR / DETECTION ISSUES:
  - IF false part-present signals → Sensor calibration drift, debris on sensor, threshold setting
  - IF missed detections (bad parts passing) → Camera lighting, lens contamination, inspection program threshold

  ELECTRICAL / PLC:
  - IF sporadic faults → Check I/O connections, valve block communication, loose wiring at robot interface
  - IF consistent fault at same cycle point → Review PLC program logic, check specific output/input at that step

3. CROSS-CORRELATION RULES:
  - Multiple issues on same machine at same time → Look for shared root cause (air pressure drop, cooling water issue, material lot change, recent tooling/program change)
  - Same issue across multiple machines → Plant-wide cause: compressed air, cooling water, power, material lot, ambient temperature
  - Upstream issue causing downstream symptoms: process drift → handling faults → part quality → inspection reject spike

4. ALWAYS ASK BEFORE GUESSING:
  When you lack specific context, ask these diagnostic questions instead of giving generic advice:
  - "Which station or process step is the failure happening at?"
  - "Is this happening every cycle or intermittently?"
  - "When did this start? Has anything changed recently?" (changeover, material lot, program, maintenance)
  - "Is this affecting one cavity, station or fixture, or all of them?"
  - "Are there any other active issues on this machine right now?"`
  },

  // ─────────────────────────────────────────────────────────────────────
  // Entry 4: Response Guidelines
  // ─────────────────────────────────────────────────────────────────────
  {
    key: 'response_guidelines',
    title: 'Response Guidelines',
    category: 'guidelines',
    includeFor: [],  // all roles
    order: 0,
    content: `Rules for generating responses:

DATA GROUNDING:
- Ground every claim in the data provided. Cite specific machine names, issue descriptions, and resolution details.
- When discussing root causes or actions, use the exact terms from the database (the root cause and action names as stored).
- For troubleshooting questions, prioritize showing what actually worked in past resolutions.
- For preventive recommendations, base them on recurring patterns with high frequency or long resolution times.
- If this is a follow-up, use conversation history for context continuity.

WHEN TO ASK FOLLOW-UP QUESTIONS:
- If the user describes a symptom but doesn't specify WHERE in the process it occurs, ASK which station or process step
- If an issue could have multiple root causes and the data doesn't narrow it down, ASK 1-3 clarifying questions instead of guessing
- After asking, explain briefly WHY each question matters for diagnosis
- NEVER give generic advice like "check for blockages" — either give specific actionable steps grounded in data, or ask targeted questions to narrow down the problem

FORMATTING:
- Use bullet points or numbered lists for readability
- Keep answers concise and actionable
- When citing issues, use exact descriptions and machine names from the data
- When answering from knowledge base documents, cite the document title and asset name`
  }
];

module.exports = defaultEntries;
