// services/connectorService.js
// The Claude connector: lets a person who works in Claude (or any other MCP client) ask
// about the plant's own records. Off by default; an administrator switches it on in Plant
// Settings and makes a token for each person who may use it.
//
// - One set of queries. The tools here are Merlin's read tools (services/merlinTools.js)
//   under plain names: a fix to a query fixes both. Nothing is copied.
// - Read only. No tool here writes to the plant's records.
// - No AI on the plant's side. Nothing here calls an AI provider: Claude does the thinking
//   under the plant's own Claude account. So Merlin's search tool is left out (it asks the
//   AI provider for embeddings), and so are Merlin's memory and proposal tools.
// - A token acts as one person: that person's permissions and the plant's module switches
//   decide what it can read, exactly as they do for Merlin.
// - What the first version covers: issues with their root causes and fixes, PM,
//   changeovers, quality holds, the analytics numbers, and the setup those records name
//   (lines, stations, tooling, products, setup sheets, the plant's lists). Not people,
//   training, safety, purchasing or documents.

const crypto = require('crypto');
const ConnectorToken = require('../models/ConnectorToken');
const User = require('../models/User');
const merlinTools = require('./merlinTools');
const { APIError } = require('../utils/APIError');
const { holdsPermission } = require('../config/permissions');
const { APP_NAME } = require('../constants/app');

const TOKEN_PREFIX = 'ssc_';
// The longest a read-only token for the numbers out can work, in days
const MAX_API_TOKEN_DAYS = 366;
const hashOf = token => `sha256:${crypto.createHash('sha256').update(String(token)).digest('hex')}`;

// What query_records may read (Merlin's query_data reads more)
const COLLECTIONS = [
  'issues', 'quality_holds', 'pm_tasks', 'changeovers', 'runs', 'checklist_templates',
  'lines', 'assets', 'tooling', 'products', 'setup_sheets',
  'problems', 'root_causes', 'actions_taken'
];
const STATISTICS = ['issues', 'changeovers', 'pm_suggestions'];

/**
 * The connector's tools. Each is one of Merlin's read tools: `merlin` names it, `limit`
 * narrows one of its arguments to what the connector covers.
 */
const TOOLS = [
  {
    name: 'query_records',
    merlin: 'query_data',
    title: 'Look up records',
    description: `Look up records in this plant's ${APP_NAME}, a plant-floor app where operators report problems and technicians log the fix and its root cause. Collections: issues (reported problems, with who reported and fixed them, the root cause and what was done), quality_holds, pm_tasks (preventive maintenance), changeovers, checklist_templates, lines, assets (lines and their stations), tooling, products, setup_sheets, and the plant's own lists: problems, root_causes, actions_taken. Filter by field, search by keyword, sort and limit. Read only. The times on an issue are entered by people: they give the time to respond and the time to fix, not measured downtime.`,
    limit: { argument: 'collection', to: COLLECTIONS }
  },
  {
    name: 'get_line_overview',
    merlin: 'get_line_context',
    title: 'One line at a glance',
    description: 'Everything about one line in one call: what it is making now and what is next, what is open on it now and which of it is waiting for parts, the temporary fixes still in place on it, its tooling and settings, its recent changeovers and its stations. Use it before several separate look-ups about the same line.'
  },
  {
    name: 'get_statistics',
    merlin: 'get_statistics',
    title: 'Counts and trends',
    description: 'Counts and trends, the same numbers as the app\'s Issue Analytics page. "issues": how many, by problem, root cause, line, shift, week or hour of the week, with the time to respond and the time to fix; by root cause it also says how many of each cause\'s fixes had the same problem back within a week and how many are too new to judge, and the summary says how much of the fix time was spent waiting for parts. "changeovers": how long changeovers take. "pm_suggestions": the preventive maintenance tasks the app suggests from root causes that keep coming back on a line, and what became of the ones that were added. Issue times are entered by people; do not call them downtime.',
    limit: { argument: 'domain', to: STATISTICS }
  },
  {
    name: 'get_issue_notes',
    merlin: 'query_work_notes',
    title: 'The history of one issue',
    description: 'The notes and history of one issue: who did what and when, and what they wrote. Needs the issue\'s id, which query_records returns.'
  },
  {
    name: 'get_troubleshooting_guide',
    merlin: 'get_diagnostic_tree',
    title: 'Troubleshooting guides',
    description: 'The plant\'s own step-by-step troubleshooting guides (diagnostic trees), found by symptom, by line or by name. Empty where the plant has not written any.'
  },
  {
    name: 'get_line_settings',
    merlin: 'get_line_parameters',
    title: 'A line\'s settings',
    description: 'The settings of a line from its setup sheet: each parameter\'s value, unit and allowed range, and on request its recent changes.'
  }
];
const TOOL_BY_NAME = new Map(TOOLS.map(tool => [tool.name, tool]));

/** Merlin's argument schema for a tool, with the limited argument's choices narrowed */
function inputSchema(tool) {
  const parameters = JSON.parse(JSON.stringify(merlinTools.TOOL_DEFINITIONS[tool.merlin].schema.function.parameters));
  if (tool.limit) {
    const property = parameters.properties[tool.limit.argument];
    property.enum = (property.enum || tool.limit.to).filter(value => tool.limit.to.includes(value));
  }
  return parameters;
}

/**
 * The tools a person may use, as MCP lists them.
 * @param {string[]} permissions - the person's permission keys
 */
function listTools(permissions) {
  const allowed = new Set(merlinTools.getAvailableTools(permissions).map(schema => schema.function.name));
  return TOOLS.filter(tool => allowed.has(tool.merlin)).map(tool => ({
    name: tool.name,
    title: tool.title,
    description: tool.description,
    inputSchema: inputSchema(tool),
    annotations: { title: tool.title, readOnlyHint: true, destructiveHint: false, openWorldHint: false }
  }));
}

/**
 * Runs one tool as a person. Permissions and module switches are checked by Merlin's own
 * tool code; the connector only refuses what it does not cover.
 * @returns {Promise<{ result: Object, isError: boolean }>}
 */
async function callTool(name, args = {}, person) {
  const tool = TOOL_BY_NAME.get(name);
  if (!tool) return { result: { error: `Unknown tool: ${name}` }, isError: true };
  if (tool.limit && !tool.limit.to.includes(args[tool.limit.argument])) {
    return {
      result: { error: `The connector does not cover "${args[tool.limit.argument]}". Use one of: ${tool.limit.to.join(', ')}` },
      isError: true
    };
  }
  const { result } = await merlinTools.execute(tool.merlin, args, { permissions: person.permissions, userId: person.id });
  return { result, isError: Boolean(result && result.error) };
}

/**
 * Makes a token for a person. The token itself is returned once and never kept.
 * @returns {Promise<{ token: string, record: Document }>}
 */
async function makeToken({ userId, label = '', createdBy, kind = 'connector', days }) {
  const user = await User.findById(userId).select('name isDisplayAccount deletedAt');
  if (!user || user.deletedAt) throw APIError.notFound('That person was not found');
  // A display link signs in with no password, so only an account made for a display has one
  if (kind === 'display' && !user.isDisplayAccount) throw APIError.validation('A display link is made for a display account only');
  // A read-only token for the numbers out always ends: after so many days, at most a year
  let expiresAt = null;
  if (kind === 'api') {
    const lasts = Number(days);
    if (!Number.isInteger(lasts) || lasts < 1 || lasts > MAX_API_TOKEN_DAYS) throw APIError.validation(`Say for how many days it works, from 1 to ${MAX_API_TOKEN_DAYS}`);
    expiresAt = new Date(Date.now() + lasts * 24 * 3600 * 1000);
  }
  const token = `${TOKEN_PREFIX}${crypto.randomBytes(32).toString('hex')}`;
  const record = await ConnectorToken.create({
    user: user._id,
    kind,
    expiresAt,
    label: String(label).trim(),
    tokenHash: hashOf(token),
    hint: token.slice(-4),
    createdBy
  });
  return { token, record };
}

/** Revokes a token: it stops at once and stays in the list */
async function revokeToken(tokenId, revokedBy) {
  const record = await ConnectorToken.findById(tokenId).populate('user', 'name');
  if (!record) throw APIError.notFound('Token not found');
  if (!record.revokedAt) {
    record.revokedAt = new Date();
    record.revokedBy = revokedBy;
    await record.save();
  }
  return record;
}

/** Every token, newest first, for the administrator's list (never the hash) */
const listTokens = (kind = 'connector') => ConnectorToken.find(['api', 'display'].includes(kind) ? { kind } : { kind: { $nin: ['api', 'display'] } })
  .populate('user', 'name email badgeNumber')
  .populate('createdBy', 'name')
  .sort({ createdAt: -1 })
  .lean();

/**
 * The person a token acts as, with their permissions today. Refuses a token that is
 * unknown or revoked, and a person who was removed or whose account is locked: taking a
 * role or the account away takes this access away the same moment.
 * @returns {Promise<{ tokenId: string, id: string, name: string, role: string, permissions: string[] }>}
 */
async function personForToken(token, kind = 'connector') {
  if (!token || !String(token).startsWith(TOKEN_PREFIX)) throw APIError.unauthorized('Invalid connector token');
  const record = await ConnectorToken.findOne({ tokenHash: hashOf(token), revokedAt: null });
  // (a token of the other kind, or one past its last day, is no token here)
  if (!record || (record.kind || 'connector') !== kind || (record.expiresAt && record.expiresAt <= new Date())) throw APIError.unauthorized('Invalid connector token');
  const user = await User.findById(record.user).withPermissions();
  // (removed, past its last day or locked: a token never outlives its account)
  if (!user || !user.mayStillEnter()) {
    throw APIError.unauthorized('This token\'s account is not active');
  }
  const permissions = User._extractPermissions(user);
  // Once a minute is enough for "last used" in the list
  if (!record.lastUsedAt || Date.now() - record.lastUsedAt.getTime() > 60 * 1000) {
    await ConnectorToken.updateOne({ _id: record._id }, { $set: { lastUsedAt: new Date() } });
  }
  return {
    tokenId: String(record._id),
    id: String(user._id),
    name: user.name,
    role: user.dynamicRole?.key || 'no_role',
    permissions,
    hasPermission: key => holdsPermission(permissions, key)
  };
}

module.exports = { TOOLS, COLLECTIONS, STATISTICS, MAX_API_TOKEN_DAYS, listTools, callTool, makeToken, revokeToken, listTokens, personForToken };
