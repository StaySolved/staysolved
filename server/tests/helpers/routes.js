// tests/helpers/routes.js
// Every route the API has, read from the router itself: [{ method, path }], with the path as
// a request would give it under /api and each parameter as ":name".

const paramPattern = /\(\?:\\\/\(\[\^\/\]\+\?\)\)|\(\?:\(\[\^\\\/\]\+\?\)\)/g;

/** The path a mounted router answers under, from the pattern Express made of it */
const mountPath = (layer) => {
  if (layer.regexp.fast_slash) return '';
  const names = (layer.keys || []).map(k => k.name);
  let i = 0;
  return layer.regexp.source
    .replace(/^\^/, '')
    .replace(/\\\/\?\(\?=\\\/\|\$\)$/, '')
    .replace(paramPattern, () => `/:${names[i++] || 'param'}`)
    .replace(/\\\//g, '/');
};

const walk = (stack, prefix, out) => {
  for (const layer of stack) {
    if (layer.route) {
      const path = `${prefix}${layer.route.path === '/' ? '' : layer.route.path}` || '/';
      for (const method of Object.keys(layer.route.methods)) out.push({ method: method.toUpperCase(), path });
    } else if (layer.name === 'router' && layer.handle.stack) {
      walk(layer.handle.stack, prefix + mountPath(layer), out);
    }
  }
  return out;
};

/** @returns {{method: string, path: string}[]} */
const listApiRoutes = () => walk(require('../../routes/api').stack, '', []);

module.exports = { listApiRoutes };
