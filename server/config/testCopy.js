// config/testCopy.js
// A test copy of a plant's install (a restore tried out, a new version tried first): it
// says TEST on every page and sends nothing outside (no chat channel, no email), so a copy
// of the real records never pages a real person. Set TEST_COPY=true in server/.env.

const isTestCopy = () => process.env.TEST_COPY === 'true';

module.exports = { isTestCopy };
