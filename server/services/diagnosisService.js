// services/diagnosisService.js
// Diagnostic trees on the issue. A person working a call walks a tree
// that fits it, and what was asked and answered is kept with the issue. A draft tree can be
// made from a problem's past fixes: a rule, no AI.

const DiagnosticTree = require('../models/DiagnosticTree');
const Issue = require('../models/Issue');
const { APIError } = require('../utils/APIError');
const { resolutionLabels } = require('./pastFixesService');

const isId = value => /^[a-f0-9]{24}$/i.test(String(value || ''));

// ---------- On an issue ----------

/**
 * The trees that fit an issue, best first: one made for its problem, then one linked to its
 * line, then one whose keyword is in the problem's name. Drafts are left out.
 */
async function offered(issue) {
  const words = String(issue.description || '').toLowerCase();
  const trees = await DiagnosticTree.find({ draft: { $ne: true }, 'nodes.0': { $exists: true } })
    .select('name description triggerKeywords linkedLines problems nodes').lean();
  const fit = (tree) => {
    if (issue.problem && (tree.problems || []).some(id => String(id) === String(issue.problem))) return 3;
    if ((tree.linkedLines || []).some(id => String(id) === String(issue.line))) return 2;
    if ((tree.triggerKeywords || []).some(keyword => keyword && words.includes(keyword))) return 1;
    return 0;
  };
  return trees.map(tree => ({ tree, score: fit(tree) })).filter(one => one.score > 0)
    .sort((a, b) => b.score - a.score || a.tree.name.localeCompare(b.tree.name))
    .map(({ tree, score }) => ({ _id: tree._id, name: tree.name, description: tree.description, nodes: tree.nodes, fits: ['', 'keyword', 'line', 'problem'][score] }));
}

/**
 * A walk of a tree on an issue, saved as it goes: { tree, steps: [{ nodeId, answer? }], finished? }.
 * The steps are stored with the tree's words as they are now. A person's unfinished walk of
 * the same tree is replaced by what they send; a finished one stays, and a new walk is added.
 */
async function walk(issue, sent, user) {
  if (issue.status === 'resolved') throw APIError.conflict('This one is resolved: a tree is walked while it is being worked on', { reason: 'ISSUE_RESOLVED' });
  const tree = isId(sent.tree) && await DiagnosticTree.findById(sent.tree).select('name nodes').lean();
  if (!tree) throw APIError.notFound('That tree was not found');
  if (!Array.isArray(sent.steps) || !sent.steps.length || sent.steps.length > 100) throw APIError.validation('Send the steps walked');
  const byId = new Map(tree.nodes.map(node => [node.nodeId, node]));
  const now = new Date();
  const steps = sent.steps.map((step) => {
    const node = byId.get(String(step?.nodeId));
    if (!node) throw APIError.validation('A step is not in this tree');
    const answer = typeof step.answer === 'string' ? step.answer.trim() : '';
    if (answer && !(node.options || []).some(option => option.label === answer)) throw APIError.validation(`"${answer}" is not an answer to "${node.label}"`);
    return { nodeId: node.nodeId, nodeType: node.nodeType, label: node.label, answer: answer || undefined, at: step.at ? new Date(step.at) : now };
  });
  const last = steps[steps.length - 1];
  const open = issue.diagnoses.find(one => String(one.tree) === String(tree._id) && String(one.by) === String(user.id) && !one.endedAt);
  const record = open || issue.diagnoses.create({ tree: tree._id, treeName: tree.name, by: user.id, name: user.name, startedAt: now });
  record.steps = steps;
  if (sent.finished === true) {
    record.endedAt = now;
    record.outcome = { nodeType: last.nodeType, label: last.label };
    issue.addWorkNote(`Diagnostic tree "${tree.name}" walked: ended at "${last.label}"`, user.id, {
      isSystemGenerated: true, eventType: 'diagnosis', messageKey: 'diagnosisWalked', params: { tree: tree.name, outcome: last.label }
    });
  }
  if (!open) issue.diagnoses.push(record);
  await issue.save();
  return issue.diagnoses.id(record._id);
}

// ---------- A draft from past fixes ----------

const MOST = 5;       // the causes a draft asks about, most frequent first
const MIN_FIXES = 3;  // fewer fixes than this say too little to draft from

/**
 * A draft tree for a problem from how it was fixed before (on one line, when one is named):
 * its root causes, most frequent first, each as a check with the action most often taken
 * for it. Trial runs are left out, as everywhere. The draft is saved, marked as a draft, and
 * is not offered on an issue until someone who manages trees says it is ready.
 */
async function draftFrom({ problemId, lineId }, user) {
  const Problem = require('../models/Problem');
  const problem = isId(problemId) && await Problem.findById(problemId).select('problemName').lean();
  if (!problem) throw APIError.validation('Pick a problem to draft a tree for');
  const line = isId(lineId) ? await require('../models/Line').findById(lineId).select('name').lean() : null;
  if (lineId && !line) throw APIError.validation('That line was not found');

  const fixes = await Issue.find({
    status: 'resolved', isProblem: { $ne: false }, trial: { $ne: true }, 'resolution.rootCause': { $nin: [null, ''] },
    $or: [{ problem: problem._id }, { problem: { $exists: false }, description: problem.problemName }],
    ...(line && { line: line._id })
  }).select('resolution.rootCause resolution.actionsTaken').lean();
  if (fixes.length < MIN_FIXES) {
    throw APIError.validation(`"${problem.problemName}" has ${fixes.length} recorded fix${fixes.length === 1 ? '' : 'es'}${line ? ` on ${line.name}` : ''}: a draft needs at least ${MIN_FIXES}`);
  }

  // Each cause with how often it was the cause, and the actions taken for it, most used first
  const causes = new Map();
  fixes.forEach(({ resolution }) => {
    const cause = causes.get(resolution.rootCause) || { key: resolution.rootCause, count: 0, actions: new Map() };
    cause.count += 1;
    (resolution.actionsTaken || []).forEach(action => cause.actions.set(action, (cause.actions.get(action) || 0) + 1));
    causes.set(resolution.rootCause, cause);
  });
  const ranked = [...causes.values()].sort((a, b) => b.count - a.count || a.key.localeCompare(b.key)).slice(0, MOST);
  const label = await resolutionLabels(ranked.map(cause => cause.key), ranked.flatMap(cause => [...cause.actions.keys()]));

  // A chain of checks: "is it this cause?" Yes leads to what was done for it; No to the next
  const nodes = [];
  ranked.forEach((cause, index) => {
    const check = `check_${index + 1}`;
    const next = index + 1 < ranked.length ? `check_${index + 2}` : 'none_of_these';
    const actions = [...cause.actions.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3).map(([key]) => label.action(key));
    nodes.push({
      nodeId: check, parentId: index === 0 ? null : `check_${index}`, nodeType: 'check', order: index,
      label: `Is it: ${label.rootCause(cause.key)}?`,
      notes: `The cause in ${cause.count} of ${fixes.length} recorded fixes.`,
      options: [{ label: 'Yes', targetNodeId: `cause_${index + 1}` }, { label: 'No', targetNodeId: next }]
    });
    nodes.push({
      nodeId: `cause_${index + 1}`, parentId: check, nodeType: 'root_cause', order: 0, label: label.rootCause(cause.key),
      notes: actions.length ? `What was done before: ${actions.join('; ')}.` : '', options: []
    });
  });
  nodes.push({
    nodeId: 'none_of_these', parentId: `check_${ranked.length}`, nodeType: 'info', order: 1, options: [],
    label: 'None of the causes recorded so far. Find the cause, and record it when you resolve the issue.'
  });

  const stamp = Date.now().toString(36);
  return DiagnosticTree.create({
    name: `${problem.problemName}${line ? `, ${line.name}` : ''}`.slice(0, 200),
    key: `draft_${String(problem._id).slice(-6)}_${stamp}`,
    description: `Drafted from ${fixes.length} recorded fixes${line ? ` on ${line.name}` : ''}. Read it, change it, then mark it ready.`,
    problems: [problem._id], linkedLines: [], triggerKeywords: [], nodes,
    draft: true, draftedFrom: { problem: problem._id, line: line?._id, fixes: fixes.length, at: new Date() },
    createdBy: user.id, updatedBy: user.id
  });
}

module.exports = { offered, walk, draftFrom, MIN_FIXES };
