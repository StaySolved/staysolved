// middleware/moduleGuard.js
// Refuses a request to a module that is switched off in Plant Settings. One guard for the
// whole API (routes/api.js): each module declares the paths it owns, wherever they are
// mounted (modules/index.js), so a module's routes under /lines are refused with the rest.

const { APIError } = require('../utils/APIError');
const { isModuleOn } = require('../services/plantSettingsService');
const { CORE, ownerOfApiPath, getModule } = require('../modules');

const moduleGuard = async (req, res, next) => {
  try {
    const key = ownerOfApiPath(req.path);
    // A path no module declares has no route either (tests/modules.test.js checks every route)
    if (!key || key === CORE || await isModuleOn(key)) return next();
    return next(new APIError({
      message: `${getModule(key).name} is turned off for this plant`,
      status: 403,
      code: 'MODULE_DISABLED',
      details: { module: key }
    }));
  } catch (error) {
    return next(error);
  }
};

module.exports = { moduleGuard };
