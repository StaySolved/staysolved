// server/simulator/loadModels.js
// Load every model file, as the server does at startup. Scripts that run app code
// outside the server (npm run seed, npm run record:merlin) need this, because some
// services look models up by name (mongoose.model('Permission')).

const fs = require('fs');
const path = require('path');

function loadModels() {
  const modelsDir = path.join(__dirname, '..', 'models');
  fs.readdirSync(modelsDir).filter(f => f.endsWith('.js')).forEach((f) => {
    require(path.join(modelsDir, f));
  });
}

module.exports = { loadModels };
