// utils/clientKey.js
// The key a device sends with a report or a check's finish (the X-Client-Key header). A
// report held on a tablet while the network was down may reach the server twice (the first
// try got through but its answer did not come back): the key lets the second be taken for
// the first instead of counting again.

const KEY = /^[A-Za-z0-9_-]{8,64}$/;

/** The request's key, or null where it sends none (or one that is not a key) */
const clientKeyOf = (req) => {
  const key = req.get ? req.get('X-Client-Key') : req.headers?.['x-client-key'];
  return typeof key === 'string' && KEY.test(key) ? key : null;
};

module.exports = { clientKeyOf };
