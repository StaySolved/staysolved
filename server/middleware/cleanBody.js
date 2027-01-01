// middleware/cleanBody.js
// A request's body, once it is read, carries no database operators: a key starting with "$"
// is taken out wherever it is ({"email": {"$ne": null}} reaches the route as {"email": {}}).
// mongoSanitize in app.js runs before the body is read, so it cleans the address, its query
// and the headers only. Keys with a dot are left as they are: forms send them, and a dot is
// not an operator. The Claude connector (/api/mcp) is left out: its filters use operators on
// purpose, and they are checked against the operators it allows (sanitizeFilters in services/merlinSchemaMap.js).

const mongoSanitize = require('express-mongo-sanitize');

const LEFT_OUT = ['/api/mcp'];

function cleanBody(req, res, next) {
  const path = req.originalUrl.split('?')[0];
  if (req.body && typeof req.body === 'object' && !LEFT_OUT.some(start => path === start || path.startsWith(`${start}/`))) {
    mongoSanitize.sanitize(req.body, { allowDots: true });
  }
  next();
}

module.exports = { cleanBody, LEFT_OUT };
