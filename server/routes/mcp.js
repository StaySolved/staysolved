// routes/mcp.js
// The Claude connector's endpoint, POST /api/mcp: the Model Context Protocol over HTTP, as
// Claude's custom connectors and the local program in connector/ speak it. Each request
// carries a connector token (Authorization: Bearer ...) and is answered on its own: no
// session is kept. The tools and what they may read are in services/connectorService.js.
//
// Behind the claude_connector module switch (routes/api.js), so switching it off stops
// every connection at once. On the demo site the switch can never be on.

const express = require('express');
const router = express.Router();
const { Server } = require('@modelcontextprotocol/sdk/server/index.js');
const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const { ListToolsRequestSchema, CallToolRequestSchema } = require('@modelcontextprotocol/sdk/types.js');
const { APIError, catchAsync } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');
const { auditLog } = require('../utils/auditLogger');
const { connectorLimiter } = require('../utils/rateLimitUtils');
const connector = require('../services/connectorService');

const { APP_NAME } = require('../constants/app');

const APP_VERSION = require('../package.json').version;
const INSTRUCTIONS = `The records of one plant in ${APP_NAME}: problems reported on its lines, how each was fixed and its root cause, preventive maintenance, changeovers and quality holds. Read only. Times on an issue are entered by people, so speak of "time to respond" and "time to fix", never downtime.`;

/** The person the request's token acts as (req.user, as for a signed-in person) */
const connectorAuth = catchAsync(async (req, res, next) => {
  const [scheme, token] = String(req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) {
    res.set('WWW-Authenticate', 'Bearer');
    throw APIError.unauthorized('A connector token is required');
  }
  req.user = await connector.personForToken(token);
  next();
});

/** An MCP server for one request, speaking for one person */
function serverFor(req) {
  const person = req.user;
  const server = new Server(
    { name: 'staysolved', title: APP_NAME, version: APP_VERSION },
    { capabilities: { tools: {} }, instructions: INSTRUCTIONS }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: connector.listTools(person.permissions) }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    const { result, isError } = await connector.callTool(name, args || {}, person);
    // Every read through the connector is on record: who, which tool, with what
    auditLog(req, {
      action: 'VIEW',
      category: 'system',
      entityType: 'ConnectorCall',
      entityId: person.tokenId,
      entityName: name,
      after: { arguments: args || {}, refused: isError }
    });
    return { content: [{ type: 'text', text: JSON.stringify(result) }], isError };
  });

  return server;
}

router.post('/', connectorAuth, connectorLimiter, catchAsync(async (req, res) => {
  const server = serverFor(req);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on('close', () => {
    transport.close().catch(() => {});
    server.close().catch(() => {});
  });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    logger.error('Connector request failed', { error: error.message, tokenId: req.user.tokenId });
    if (!res.headersSent) {
      res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal server error' }, id: null });
    }
  }
}));

// No sessions and no server-sent stream: only POST
const postOnly = (req, res) => res.status(405).set('Allow', 'POST')
  .json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null });
router.get('/', postOnly);
router.delete('/', postOnly);

module.exports = router;
