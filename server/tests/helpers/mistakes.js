// tests/helpers/mistakes.js
// Loaded into the real server by tests/staysUp.test.js: on a message from the test, it makes a
// mistake any part of the code could make one day.

process.on('message', (mistake) => {
  if (mistake === 'promise') Promise.reject(new Error('A promise nobody caught'));
  if (mistake === 'exception') setImmediate(() => { throw new Error('An exception nobody caught'); });
});
