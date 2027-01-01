#!/usr/bin/env node
// connector/staysolved-connector.js
// The local connection for the Claude connector: for a StaySolved that is only on the plant
// network, where Claude's own servers can't reach it. Claude Desktop starts this program on
// the person's computer; it passes each message on to StaySolved over the plant network
// (POST /api/mcp, with the person's connector token) and passes the answer back.
//
// It holds no logic of its own: what can be read, and by whom, is decided by StaySolved
// (server/services/connectorService.js). It never calls an AI provider.
//
// Settings (environment variables):
//   STAYSOLVED_URL    where StaySolved is, for example http://plant-server:5000
//   STAYSOLVED_TOKEN  the connector token an administrator made for you in Plant Settings

const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');

// Only protocol messages may go to standard output: everything for a person goes to stderr
const say = text => process.stderr.write(`staysolved-connector: ${text}\n`);

const address = process.env.STAYSOLVED_URL;
const token = process.env.STAYSOLVED_TOKEN;
if (!address || !token) {
  say('set STAYSOLVED_URL (where StaySolved is, for example http://plant-server:5000) and STAYSOLVED_TOKEN (your connector token).');
  process.exit(1);
}

let endpoint;
try {
  endpoint = new URL('/api/mcp', address);
} catch (error) {
  say(`STAYSOLVED_URL is not an address: ${address}`);
  process.exit(1);
}

const toClaude = new StdioServerTransport();
const toPlant = new StreamableHTTPClientTransport(endpoint, {
  requestInit: { headers: { Authorization: `Bearer ${token}` } }
});

/** Why StaySolved refused, in words the person can act on */
function reasonFor(error) {
  const text = String(error?.message || error);
  // The HTTP status where StaySolved answered (the SDK keeps it in `code`), and its words
  const status = Number(error?.code) || 0;
  if (status === 401 || /connector token|token's account/i.test(text)) return 'StaySolved did not accept the connector token. Ask an administrator for a new one.';
  if (status === 403 || /MODULE_DISABLED/.test(text)) return 'The Claude connector is switched off in this plant\'s StaySolved (Plant Settings > Modules).';
  if (status === 429 || /RATE_LIMIT/.test(text)) return 'Too many requests. Wait a minute and ask again.';
  if (/ECONNREFUSED|ENOTFOUND|EAI_AGAIN|fetch failed|ETIMEDOUT/i.test(text)) return `StaySolved could not be reached at ${endpoint.origin}. Is this computer on the plant network?`;
  return `StaySolved answered with an error: ${text}`;
}

// Claude -> StaySolved. A request that can't be delivered is answered with the reason, so
// Claude can tell the person instead of waiting.
toClaude.onmessage = (message) => {
  toPlant.send(message).catch((error) => {
    const reason = reasonFor(error);
    say(reason);
    if (message && message.id !== undefined && message.method) {
      toClaude.send({ jsonrpc: '2.0', id: message.id, error: { code: -32000, message: reason } }).catch(() => {});
    }
  });
};

// StaySolved -> Claude
toPlant.onmessage = (message) => {
  toClaude.send(message).catch(error => say(`could not answer Claude: ${error.message}`));
};
// The server keeps no stream open between requests; that is expected, not a fault
toPlant.onerror = (error) => {
  if (!/405|SSE stream|Method not allowed/i.test(String(error?.message))) say(reasonFor(error));
};

const stop = () => {
  toPlant.close().catch(() => {}).finally(() => process.exit(0));
};
toClaude.onclose = stop;
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

(async () => {
  await toPlant.start();
  await toClaude.start();
  say(`passing requests to ${endpoint.href}`);
})().catch((error) => {
  say(reasonFor(error));
  process.exit(1);
});
