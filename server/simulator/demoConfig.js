// server/simulator/demoConfig.js
// Shared by the loader (simulator/index.js) and the demo site (services/demoService.js).

// Every database the simulator builds keeps one document here: { pack, startedAt, finishedAt }
const MARKER = 'simulator_runs';

// Demo users share one password
const DEFAULT_PASSWORD = 'Cookie-Demo-2026!';
const demoPassword = () => process.env.DEMO_PASSWORD || DEFAULT_PASSWORD;

module.exports = { MARKER, demoPassword };
