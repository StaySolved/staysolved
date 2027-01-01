// server/simulator/benchMerlin.js
// Score Merlin on a plant with known answers:  npm run bench:merlin  (from server/)
//
//   node simulator/benchMerlin.js [--pack cookie] [--only id1,id2]
//
// Builds the pack in memory (merlinSession.js), asks each question in
// packs/<pack>.merlinBench.js as its role, and checks the answer against the pack's
// known facts. Prints a score per question and in total, and saves every answer to
// logs/merlin-bench-<time>.json (logs/ is not in git) to compare runs.
// Needs an AI key in server/.env and DEMO_MODE off; a full run cost about $0.70 with OpenAI's
// gpt-6-sol (January 2027). With your own AI server (AI_BASE_URL and AI_MODEL) it costs
// nothing, and is the way to see whether a local model is up to the job before a plant
// relies on it.

const fs = require('fs');
const path = require('path');
const moment = require('moment-timezone');
const mongoose = require('mongoose');
const { openPlant } = require('./merlinSession');

// A local model on a small GPU can take a minute or two; five says something is wrong
const QUESTION_TIMEOUT_MS = Number(process.env.BENCH_QUESTION_TIMEOUT_MS) || 5 * 60 * 1000;

const READ_TOOLS = ['query_data', 'get_line_context', 'get_line_parameters', 'get_diagnostic_tree', 'search_everything', 'get_statistics', 'query_work_notes'];

function parseArgs(argv) {
  const value = flag => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : null);
  return { pack: value('--pack') || 'cookie', only: value('--only')?.split(',').filter(Boolean) || null };
}

/** Score one answer: the share of expected patterns found, 0 if a forbidden one appears. */
function score(answer, expect, forbid = []) {
  const found = expect.map(pattern => pattern.test(answer));
  const forbidden = forbid.filter(pattern => pattern.test(answer));
  const share = expect.length ? found.filter(Boolean).length / expect.length : 1;
  return {
    score: forbidden.length ? 0 : share,
    missing: expect.filter((_, i) => !found[i]).map(String),
    forbidden: forbidden.map(String)
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const allCases = require(`./packs/${args.pack}.merlinBench.js`);
  const cases = args.only ? allCases.filter(c => args.only.includes(c.id)) : allCases;
  if (cases.length === 0) throw new Error('No benchmark questions to ask');

  const plant = await openPlant(args.pack, line => console.log(line));
  const results = [];
  try {
    const { getFacilityTimezone } = require('../config/timezone.config');
    const facts = {
      model: name => mongoose.model(name),
      analytics: require('../services/issueAnalyticsService'),
      moment,
      timezone: getFacilityTimezone()
    };

    for (const c of cases) {
      const expect = typeof c.expect === 'function' ? await c.expect(facts) : c.expect;
      let reply;
      try {
        // One question that never comes back (a model stuck in a loop, a server that stopped
        // answering) must not stall the run: it scores 0 and the next one is asked
        let timer;
        const tooLong = new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error(`no answer within ${QUESTION_TIMEOUT_MS / 1000}s`)), QUESTION_TIMEOUT_MS);
        });
        try {
          reply = await Promise.race([plant.ask(c.question, c.as), tooLong]);
        } finally {
          clearTimeout(timer);
        }
      } catch (err) {
        reply = { answer: `ERROR: ${err.message}`, context: {}, cost: 0, seconds: 0 };
      }
      const calls = (reply.context.toolResults || []).map(t => ({ tool: t.toolName, args: t.args }));
      const tools = calls.map(t => t.tool).filter(Boolean);
      const result = {
        id: c.id,
        as: c.as,
        question: c.question,
        ...score(reply.answer, expect, c.forbid),
        tier: reply.context.riskTier || reply.context.agentMetadata?.pipeline || '-',
        intent: reply.context.intent || '-',
        lookedUp: tools.some(t => READ_TOOLS.includes(t)),
        tools,
        calls,
        cost: reply.cost,
        seconds: reply.seconds,
        answer: reply.answer
      };
      results.push(result);
      const mark = result.score === 1 ? 'PASS' : result.score > 0 ? 'PART' : 'FAIL';
      console.log(`${mark} ${(result.score * 100).toFixed(0).padStart(3)}%  ${c.id.padEnd(22)} ${result.tier.padEnd(10)} ${result.lookedUp ? 'looked up' : 'no lookup'}  $${result.cost.toFixed(3)}  ${result.seconds.toFixed(0)}s`);
      if (result.missing.length) console.log(`      missing: ${result.missing.join('  ')}`);
      if (result.forbidden.length) console.log(`      forbidden: ${result.forbidden.join('  ')}`);
    }
  } finally {
    await plant.close();
  }

  const total = results.reduce((sum, r) => sum + r.score, 0);
  const passed = results.filter(r => r.score === 1).length;
  console.log(`\nScore ${(100 * total / results.length).toFixed(0)}%: ${passed} of ${results.length} fully right, ${results.filter(r => r.lookedUp).length} looked up data. Cost about $${plant.totalCost().toFixed(3)}.`);

  const dir = path.join(__dirname, '..', 'logs');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `merlin-bench-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(file, `${JSON.stringify({ ranAt: new Date().toISOString(), pack: args.pack, cost: plant.totalCost(), results }, null, 2)}\n`);
  console.log(`Answers saved to ${path.relative(process.cwd(), file)}`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(`\nBenchmark failed: ${err.stack || err.message}`);
    process.exit(1);
  });
