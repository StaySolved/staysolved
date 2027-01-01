// server/simulator/recordMerlin.js
// Record Merlin's answers for the demo site:  npm run record:merlin  (from server/)
//
//   node simulator/recordMerlin.js [--pack cookie] [--only 4,5]
//
// --only asks just those questions (numbered from 1) again and keeps the other answers.
//
// The demo site never calls an AI (config/demoMode.js). Its Merlin page shows the
// pack's merlinQuestions with answers recorded here, once, by someone with an AI key:
// - Builds the pack in memory as of now (merlinSession.js), asks each question as the
//   plant's plant manager, and saves the answers in simulator/packs/<pack>.merlin.json.
// - Needs an AI key in server/.env and DEMO_MODE off. It costs a few cents.
// Run it again after changing the questions or the pack's stories, and check
// Merlin with npm run bench:merlin first.

const fs = require('fs');
const path = require('path');
const { openPlant } = require('./merlinSession');

async function main() {
  const argv = process.argv.slice(2);
  const packName = argv.includes('--pack') ? argv[argv.indexOf('--pack') + 1] : 'cookie';
  const only = argv.includes('--only') ? argv[argv.indexOf('--only') + 1].split(',').map(Number) : null;

  const plant = await openPlant(packName, line => console.log(line));
  try {
    const questions = plant.pack.merlinQuestions || [];
    if (questions.length === 0) throw new Error(`The "${packName}" pack has no merlinQuestions`);

    const file = path.join(__dirname, 'packs', `${plant.pack.key}.merlin.json`);
    const kept = only ? JSON.parse(fs.readFileSync(file, 'utf8')).answers : [];
    const answers = [];
    for (const [i, question] of questions.entries()) {
      const old = kept.find(a => a.question === question);
      if (only && !only.includes(i + 1)) {
        if (!old) throw new Error(`No recorded answer for question ${i + 1}; record it too`);
        answers.push(old);
        continue;
      }
      console.log(`\nQ: ${question}`);
      const { answer, context } = await plant.ask(question, 'plant_manager');
      console.log(`A: ${answer}`);
      answers.push({ question, answer, toolResults: context.toolResults || [] });
    }

    fs.writeFileSync(file, `${JSON.stringify({ recordedAt: new Date().toISOString(), answers }, null, 2)}\n`);
    console.log(`\nSaved ${answers.length} answers to ${path.relative(process.cwd(), file)} (about $${plant.totalCost().toFixed(3)})`);
  } finally {
    await plant.close();
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(`\nRecording failed: ${err.stack || err.message}`);
    process.exit(1);
  });
