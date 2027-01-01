// services/merlinTools.js - Merlin AI tool definitions and executor
// 10 tools:
// 5 read tools (query_data, get_line_context, search_everything, get_statistics, query_work_notes)
// 5 proposal tools (propose_pm_task, propose_issue_update, flag_recurring_pattern, propose_safety_action, propose_training_assignment)

const { logger } = require('../utils/errorHandler');
const Issue = require('../models/Issue');
// Max characters for tool result payloads sent to the cognitive agent
const MAX_TOOL_RESULT_LENGTH = 4000;
const schemaMap = require('./merlinSchemaMap');
const {
  handleQueryData,
  handleGetLineContext,
  handleSearchEverything,
  handleGetStatistics,
  handleGetDiagnosticTree,
  handleGetLineParameters,
  handleViewDocumentPage
} = require('./merlinToolHandlers');

// ============================================================================
// Tool Definitions (OpenAI function-calling schema)
// ============================================================================

const TOOL_DEFINITIONS = {
  // ─────────── READ TOOLS ───────────

  query_data: {
    type: 'read',
    requiredPermissions: [], // Dynamic — checked per collection
    dynamicPermissions: true,
    schema: {
      type: 'function',
      function: {
        name: 'query_data',
        description: 'Universal data query tool. Query any collection in the facility database — issues, lines, tooling, products, runs (what a line is making and made: its products, its job or batch number, when), changeovers, training, purchase requests, safety incidents, PM tasks, quality holds, kaizen, 6S audits, help articles, PLC signals, setup sheets, assets, documents, training compliance, problems (known problem catalog), root_causes (root cause library), actions_taken (action library), checklist_templates (changeover procedures). Use filters to narrow results. For uploaded documents (manuals, SOPs, specs), use collection "documents" to browse by title, category, or processing status.',
        parameters: {
          type: 'object',
          properties: {
            collection: {
              type: 'string',
              description: 'The data collection to query',
              enum: schemaMap.listCollections()
            },
            filters: {
              type: 'object',
              description: 'Filter conditions. Keys are field names, values are exact matches or operator objects (e.g. {"status": "open"} or {"createdAt": {"$gte": "2024-01-01"}}). For line/tooling fields, use the name as a string — fuzzy matching is automatic. Issues can also be filtered by station name (e.g. {"line": "Line 2", "station": "Oven"}).'
            },
            keyword: {
              type: 'string',
              description: 'Free text search across text fields in the collection'
            },
            sort: {
              type: 'object',
              description: 'Sort order (e.g. {"createdAt": -1} for newest first)'
            },
            limit: {
              type: 'number',
              description: 'Maximum number of results to return'
            }
          },
          required: ['collection']
        }
      }
    }
  },

  get_line_context: {
    type: 'read',
    requiredPermissions: ['VIEW_LINES'],
    schema: {
      type: 'function',
      function: {
        name: 'get_line_context',
        description: 'Get a holistic view of a machine: current status, what it is making now and what is next, active issues (with which of them is waiting for parts), temporary fixes still in place, parameters, tooling, recent changeovers, and linked assets — all in one call. Use this instead of multiple query_data calls when the user asks about a specific machine.',
        parameters: {
          type: 'object',
          properties: {
            lineName: {
              type: 'string',
              description: 'Machine name or number (fuzzy matching supported)'
            },
            include: {
              type: 'array',
              items: { type: 'string', enum: ['issues', 'parameters', 'tooling', 'changeovers', 'assets'] },
              description: 'Which sections to include. Default: all sections.'
            }
          },
          required: ['lineName']
        }
      }
    }
  },

  search_everything: {
    type: 'read',
    requiredPermissions: ['VIEW_LINES'],
    schema: {
      type: 'function',
      function: {
        name: 'search_everything',
        description: 'Unified search across knowledge base documents, similar past issues, assets, and help articles. Uses semantic (vector) search for knowledge and issues, keyword search for assets and articles. Use for "how to", troubleshooting, document lookup, or any free-text search.',
        parameters: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              description: 'The search query (natural language)'
            },
            lineName: {
              type: 'string',
              description: 'Optional: filter results to a specific machine'
            },
            sources: {
              type: 'array',
              items: { type: 'string', enum: ['knowledge', 'issues', 'assets', 'help_articles'] },
              description: 'Which sources to search. Default: all sources.'
            },
            limit: {
              type: 'number',
              description: 'Maximum results per source (default 5, max 10)'
            }
          },
          required: ['query']
        }
      }
    }
  },

  get_statistics: {
    type: 'read',
    requiredPermissions: [], // Dynamic per domain
    dynamicPermissions: true,
    schema: {
      type: 'function',
      function: {
        name: 'get_statistics',
        description: 'Get aggregated statistics and trends. Domains: "issues" (counts, time to respond and time to fix, the same numbers as the Issue Analytics page; group by problem/rootCause/line/shift/weekday_hour/week; "line" also lists the busiest stations of each machine, so use groupBy "line" with lineName to compare the stations of one machine; "rootCause" also says how many of each cause\'s fixes came back within a week with the same root cause, and how many are too new to judge; the summary says how much of the fix time was spent waiting for parts), "changeovers" (duration analytics), "pm_suggestions" (the PM tasks the app suggests from root causes that keep coming back on a machine, and what became of the ones that were added; look here before proposing a PM task), "training" (completion rates by category), "safety" (incident counts by type/status), "plc_signals" (signal value statistics over time).',
        parameters: {
          type: 'object',
          properties: {
            domain: {
              type: 'string',
              enum: ['issues', 'changeovers', 'pm_suggestions', 'training', 'safety', 'plc_signals'],
              description: 'The statistics domain'
            },
            groupBy: {
              type: 'string',
              enum: ['problem', 'rootCause', 'line', 'shift', 'weekday_hour', 'week'],
              description: 'How to group issue statistics (only for domain="issues"; default problem)'
            },
            shift: {
              type: 'string',
              enum: ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'],
              description: 'Only issues reported during this shift (only for domain="issues")'
            },
            lineName: {
              type: 'string',
              description: 'Filter to a specific machine'
            },
            days: {
              type: 'number',
              description: 'Number of days to look back, up to now (default 30)'
            },
            weeks: {
              type: 'number',
              description: 'Instead of days: the last N whole weeks before this one, leaving out the week in progress. Use for "last week" (1) or "the last 4 full weeks" (4).'
            },
            signalName: {
              type: 'string',
              description: 'Signal name (required for domain="plc_signals")'
            },
            hoursBack: {
              type: 'number',
              description: 'Hours to look back for PLC signal history (default 24, max 168)'
            }
          },
          required: ['domain']
        }
      }
    }
  },

  query_work_notes: {
    type: 'read',
    requiredPermissions: ['VIEW_LINES'],
    schema: {
      type: 'function',
      function: {
        name: 'query_work_notes',
        description: 'Retrieve work notes (comments, status changes, activity log) for a specific issue. Requires the issue ID.',
        parameters: {
          type: 'object',
          properties: {
            issueId: {
              type: 'string',
              description: 'The MongoDB ObjectId of the issue'
            },
            onlyManual: {
              type: 'boolean',
              description: 'If true, only return manually-written notes (exclude system-generated events). Default: false'
            },
            limit: {
              type: 'number',
              description: 'Maximum number of notes to return (default 20)'
            }
          },
          required: ['issueId']
        }
      }
    }
  },

  get_diagnostic_tree: {
    type: 'read',
    requiredPermissions: ['VIEW_DIAGNOSTIC_TREES'],
    schema: {
      type: 'function',
      function: {
        name: 'get_diagnostic_tree',
        description: 'Find and retrieve diagnostic decision trees for troubleshooting. Searches by symptom keywords or machine name. Returns the full decision tree as structured text showing questions, checks, actions, and root causes in a walk-through format. Use when the user describes a problem and you want to guide them through systematic diagnosis.',
        parameters: {
          type: 'object',
          properties: {
            symptom: {
              type: 'string',
              description: 'Problem symptom or keyword to match against diagnostic trees (e.g. "film break", "wrapper misfeed", "seal leak", "oven temperature", "product jam")'
            },
            lineName: {
              type: 'string',
              description: 'Optional: filter to trees linked to a specific machine'
            },
            treeName: {
              type: 'string',
              description: 'Optional: fetch a specific tree by name (exact or partial match)'
            }
          },
          required: []
        }
      }
    }
  },

  get_line_parameters: {
    type: 'read',
    requiredPermissions: ['VIEW_PARAMETERS'],
    schema: {
      type: 'function',
      function: {
        name: 'get_line_parameters',
        description: 'Get a machine\'s settings as they stand now: for each setting the value set at the machine, the standard from its setup sheet, whether it was changed at the machine (by whom and why), limits (min/max), units, its heading, and optional recent change history. The sheet is the one for the tooling in the machine and the product it is making, where the plant keeps sheets that way. Use when the user asks about specific process settings, whether values are in range, or what changed recently. Can filter by setting name or heading.',
        parameters: {
          type: 'object',
          properties: {
            lineName: {
              type: 'string',
              description: 'Machine name or number (fuzzy matching supported)'
            },
            parameterName: {
              type: 'string',
              description: 'Optional: filter by parameter name (partial match). E.g. "pressure", "speed", "temperature"'
            },
            groupName: {
              type: 'string',
              description: 'Optional: filter by parameter group name (e.g. "Heating", "Pressure", "Cooling")'
            },
            includeHistory: {
              type: 'boolean',
              description: 'If true, include recent change history for each parameter (last 5 changes). Default: false'
            },
            limit: {
              type: 'number',
              description: 'Maximum parameters to return (default 20, max 50)'
            }
          },
          required: ['lineName']
        }
      }
    }
  },

  // ─────────── VISION TOOLS ───────────

  view_document_page: {
    type: 'read',
    requiredPermissions: ['VIEW_DOCUMENTS'],
    schema: {
      type: 'function',
      function: {
        name: 'view_document_page',
        description: 'Look at a specific page from an uploaded document by rendering it as an image and analyzing it with vision AI. Use when: the user asks about a diagram, schematic, wiring diagram, or table on a specific page; you need to read visual content that text extraction may have missed; the user references a page-ref link and wants details about what they see. Returns a detailed description of the visual content on the page. Requires a documentId (from search results or page-ref links) and a page number.',
        parameters: {
          type: 'object',
          properties: {
            documentId: {
              type: 'string',
              description: 'MongoDB ObjectId of the document (from search results, page-ref links, or query_data on documents collection)'
            },
            pageNumber: {
              type: 'number',
              description: 'Page number to examine (1-indexed)'
            },
            question: {
              type: 'string',
              description: 'Optional: what to look for on the page (e.g., "describe the wiring diagram", "read the parameter table", "what components are shown"). If omitted, describes everything visible.'
            }
          },
          required: ['documentId', 'pageNumber']
        }
      }
    }
  },

  // ─────────── MEMORY TOOLS ───────────

  remember_insight: {
    type: 'memory',
    requiredPermissions: [],
    schema: {
      type: 'function',
      function: {
        name: 'remember_insight',
        description: 'Store a notable insight, pattern, or learning for future recall. Use when you notice something worth remembering: a recurring issue pattern, a diagnostic learning, an operational observation, or a notable event. Memories persist across conversations and can be recalled later by semantic similarity.',
        parameters: {
          type: 'object',
          properties: {
            type: {
              type: 'string',
              enum: ['event', 'pattern', 'learning', 'observation'],
              description: 'event = notable incident; pattern = recurring theme across issues/lines; learning = diagnostic insight or resolution technique; observation = general operational note'
            },
            content: {
              type: 'string',
              description: 'The memory content — what you want to remember. Be specific: include machine names, tooling names, timeframes, and causal links. Write it as you would explain it to a colleague.'
            },
            summary: {
              type: 'string',
              description: 'A one-line summary (optional — auto-generated if omitted)'
            },
            lines: {
              type: 'array',
              items: { type: 'string' },
              description: 'Machine names involved (e.g. ["Line 1", "Line 2"])'
            },
            toolings: {
              type: 'array',
              items: { type: 'string' },
              description: 'Tooling names involved (if relevant)'
            },
            topic: {
              type: 'string',
              enum: ['troubleshooting', 'quality', 'changeover', 'maintenance', 'safety', 'production', 'material', 'personnel', 'process', 'equipment', 'general'],
              description: 'Topic category'
            },
            importance: {
              type: 'number',
              description: 'Importance 1-5 (1=trivial, 3=normal, 5=critical). Default: 3'
            }
          },
          required: ['type', 'content']
        }
      }
    }
  },

  recall_memories: {
    type: 'memory',
    requiredPermissions: [],
    schema: {
      type: 'function',
      function: {
        name: 'recall_memories',
        description: 'Search your episodic memory for past insights, patterns, and learnings. Use when the current situation reminds you of something you noticed before, when you want to check if a pattern has been seen previously, or when historical context would help your diagnosis. Searches by semantic similarity — the query doesn\'t need to match exact words.',
        parameters: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              description: 'What you\'re trying to remember — a situation description, symptom, or topic. Uses semantic search so natural language works best.'
            },
            lines: {
              type: 'array',
              items: { type: 'string' },
              description: 'Filter to memories involving specific machines'
            },
            topic: {
              type: 'string',
              enum: ['troubleshooting', 'quality', 'changeover', 'maintenance', 'safety', 'production', 'material', 'personnel', 'process', 'equipment', 'general'],
              description: 'Filter by topic category'
            },
            type: {
              type: 'string',
              enum: ['event', 'pattern', 'learning', 'observation'],
              description: 'Filter by memory type'
            },
            topK: {
              type: 'number',
              description: 'Max results to return (default 5, max 10)'
            }
          },
          required: ['query']
        }
      }
    }
  },

  // ─────────── RELATIONSHIP TOOLS ───────────

  observe_user: {
    type: 'memory',
    requiredPermissions: [],
    schema: {
      type: 'function',
      function: {
        name: 'observe_user',
        description: 'Record what the person you\'re talking to is interested in or how they like answers (short or detailed, steps or explanation). Never record how skilled they are, what they don\'t know or what they got wrong: people are not rated. They can see and clear these notes. Use sparingly.',
        parameters: {
          type: 'object',
          properties: {
            note: {
              type: 'string',
              description: 'What they are interested in or prefer. Nothing about their ability.'
            },
            type: {
              type: 'string',
              enum: ['interest', 'preference'],
              description: 'interest = topic they care about; preference = communication or workflow preference'
            },
            domain: {
              type: 'string',
              enum: ['troubleshooting', 'quality', 'changeover', 'maintenance', 'safety', 'production', 'material', 'personnel', 'process', 'equipment', 'parameters', 'automation', 'general'],
              description: 'Related subject (optional)'
            },
            context: {
              type: 'string',
              description: 'Brief context for why you made this observation'
            }
          },
          required: ['note', 'type']
        }
      }
    }
  },

  // ─────────── PROPOSAL TOOLS ───────────

  propose_pm_task: {
    type: 'proposal',
    requiredPermissions: ['VIEW_LINES'],
    schema: {
      type: 'function',
      function: {
        name: 'propose_pm_task',
        description: 'Propose a new preventive maintenance task based on observed issues or patterns. First look at get_statistics with domain "pm_suggestions": when the app already suggests a task for that root cause and machine, say so and point the person to the PM Overview page, where they can add it to a PM area.',
        parameters: {
          type: 'object',
          properties: {
            title: { type: 'string', description: 'PM task title' },
            description: { type: 'string', description: 'What needs to be done' },
            frequency: { type: 'string', enum: ['weekly', 'biweekly', 'monthly', 'quarterly', 'semiannual', 'annual'], description: 'How often' },
            lineName: { type: 'string', description: 'Related machine' },
            rationale: { type: 'string', description: 'Why this PM task is recommended' }
          },
          required: ['title', 'description', 'frequency', 'rationale']
        }
      }
    }
  },

  propose_issue_update: {
    type: 'proposal',
    requiredPermissions: ['VIEW_LINES'],
    schema: {
      type: 'function',
      function: {
        name: 'propose_issue_update',
        description: 'Propose an update to an existing issue (add work note, defer, or escalate).',
        parameters: {
          type: 'object',
          properties: {
            issueId: { type: 'string', description: 'Issue ID to update' },
            suggestedAction: { type: 'string', enum: ['add_work_note', 'defer', 'escalate'], description: 'Type of update' },
            details: { type: 'string', description: 'Details of the proposed update' },
            rationale: { type: 'string', description: 'Why this update is recommended' }
          },
          required: ['issueId', 'suggestedAction', 'details', 'rationale']
        }
      }
    }
  },

  flag_recurring_pattern: {
    type: 'proposal',
    requiredPermissions: ['VIEW_LINES'],
    schema: {
      type: 'function',
      function: {
        name: 'flag_recurring_pattern',
        description: 'Flag a recurring issue pattern that has been identified across multiple issues or machines.',
        parameters: {
          type: 'object',
          properties: {
            patternDescription: { type: 'string', description: 'Description of the recurring pattern' },
            rootCause: { type: 'string', description: 'Suspected root cause' },
            occurrenceCount: { type: 'number', description: 'How many times this has occurred' },
            affectedLines: { type: 'array', items: { type: 'string' }, description: 'List of affected machines' },
            suggestedAction: { type: 'string', description: 'Recommended action to break the pattern' },
            timeframe: { type: 'string', description: 'Period over which the pattern was observed' }
          },
          required: ['patternDescription', 'rootCause', 'occurrenceCount', 'suggestedAction']
        }
      }
    }
  },

  propose_safety_action: {
    type: 'proposal',
    requiredPermissions: ['VIEW_SAFETY_INCIDENTS'],
    schema: {
      type: 'function',
      function: {
        name: 'propose_safety_action',
        description: 'Propose a safety corrective action based on incident analysis.',
        parameters: {
          type: 'object',
          properties: {
            incidentNumber: { type: 'string', description: 'Related incident number' },
            actionDescription: { type: 'string', description: 'Proposed corrective action' },
            actionType: { type: 'string', enum: ['immediate', 'short_term', 'long_term'], description: 'Urgency level' },
            rationale: { type: 'string', description: 'Why this action is needed' },
            affectedArea: { type: 'string', description: 'Area affected by this action' }
          },
          required: ['actionDescription', 'actionType', 'rationale']
        }
      }
    }
  },

  propose_training_assignment: {
    type: 'proposal',
    requiredPermissions: ['VIEW_TRAINING'],
    schema: {
      type: 'function',
      function: {
        name: 'propose_training_assignment',
        description: 'Propose a training assignment for personnel based on identified gaps.',
        parameters: {
          type: 'object',
          properties: {
            trainingTitle: { type: 'string', description: 'Training module title' },
            category: { type: 'string', enum: ['safety', 'quality', 'operations', 'equipment', 'compliance', 'onboarding'], description: 'Training category' },
            targetAudience: { type: 'string', description: 'Who should receive this training' },
            rationale: { type: 'string', description: 'Why this training is recommended' }
          },
          required: ['trainingTitle', 'category', 'rationale']
        }
      }
    }
  }
};

// ============================================================================
// Permission mapping for dynamic-permission tools
// ============================================================================

const DOMAIN_PERMISSIONS = {
  issues: 'VIEW_LINES',
  changeovers: 'EXECUTE_SMED',
  // The same people who see the suggestions on the PM Overview page
  pm_suggestions: 'MANAGE_CHECKS',
  training: 'VIEW_TRAINING',
  safety: 'VIEW_SAFETY_INCIDENTS',
  plc_signals: 'VIEW_PLC_HISTORY'
};

// ============================================================================
// Tool Handlers
// ============================================================================

const handlers = {
  // ─── Read tools ───

  async query_data(args, userContext) {
    // Dynamic permission check per collection
    const schema = schemaMap.getCollection(args.collection);
    if (schema) {
      const requiredPerm = schema.permission;
      if (requiredPerm && !userContext.permissions.includes(requiredPerm) && !userContext.permissions.includes('SUPER_ADMIN')) {
        return { error: `Insufficient permissions to query "${args.collection}"` };
      }
    }
    return handleQueryData(args);
  },

  async get_line_context(args) {
    return handleGetLineContext(args);
  },

  async search_everything(args) {
    return handleSearchEverything(args);
  },

  async get_diagnostic_tree(args) {
    return handleGetDiagnosticTree(args);
  },

  async get_line_parameters(args) {
    return handleGetLineParameters(args);
  },

  async view_document_page(args) {
    return handleViewDocumentPage(args);
  },

  async get_statistics(args, userContext) {
    // Dynamic permission check per domain
    const requiredPerm = DOMAIN_PERMISSIONS[args.domain];
    if (requiredPerm && !userContext.permissions.includes(requiredPerm) && !userContext.permissions.includes('SUPER_ADMIN')) {
      return { error: `Insufficient permissions for "${args.domain}" statistics` };
    }
    return handleGetStatistics(args);
  },

  async query_work_notes(args) {
    const mongoose = require('mongoose');
    if (!mongoose.Types.ObjectId.isValid(args.issueId)) {
      return { notes: [], message: 'Invalid issue ID' };
    }

    const issue = await Issue.findById(args.issueId)
      .populate('workNotes.createdBy', 'name')
      .select('workNotes description line status')
      .populate('line', 'name')
      .lean();

    if (!issue) return { notes: [], message: 'Issue not found' };

    let notes = issue.workNotes || [];
    if (args.onlyManual) {
      notes = notes.filter(n => !n.isSystemGenerated);
    }

    const limit = Math.min(args.limit || 20, 50);
    notes = notes.slice(-limit);

    return {
      issueDescription: issue.description?.slice(0, 200),
      line: issue.line?.name,
      status: issue.status,
      noteCount: notes.length,
      notes: notes.map(n => ({
        text: n.text?.slice(0, 200),
        author: n.createdBy?.name || 'System',
        createdAt: n.createdAt,
        eventType: n.eventType,
        isSystem: n.isSystemGenerated,
        hasPhoto: !!n.photo?.url
      }))
    };
  },

  // ─── Memory tools ───

  async remember_insight(args, userContext) {
    const memoryService = require('./memoryService');
    return memoryService.remember({
      type: args.type,
      content: args.content,
      summary: args.summary,
      context: {
        lines: args.lines || [],
        toolings: args.toolings || [],
        topic: args.topic || 'general',
        conversationId: userContext.conversationId || null
      },
      importance: args.importance || 3,
      source: 'cognitive_agent'
    });
  },

  async recall_memories(args) {
    const memoryService = require('./memoryService');
    const topK = Math.min(args.topK || 5, 10);
    const memories = await memoryService.recall(args.query, {
      topK,
      lines: args.lines,
      topic: args.topic,
      type: args.type
    });

    return {
      query: args.query,
      count: memories.length,
      memories: memories.map(m => ({
        type: m.type,
        content: m.content,
        summary: m.summary,
        topic: m.context?.topic,
        lines: m.context?.lines,
        importance: m.importance,
        createdAt: m.createdAt,
        relevance: m.score ? Math.round(m.score * 100) / 100 : null
      }))
    };
  },

  // ─── Relationship tools ───

  async observe_user(args, userContext) {
    const userProfileService = require('./userProfileService');
    return userProfileService.addObservation(userContext.userId, {
      note: args.note,
      type: args.type,
      domain: args.domain,
      context: args.context
    });
  },

  // ─── Proposal tools (pass-through, no DB writes) ───

  async propose_pm_task(args) { return { proposalType: 'pm_task', ...args }; },
  // With the issue's line, so the card in the chat can open that line's window
  async propose_issue_update(args) {
    const mongoose = require('mongoose');
    const issue = mongoose.Types.ObjectId.isValid(args.issueId) ? await Issue.findById(args.issueId).select('line').lean() : null;
    return { proposalType: 'issue_update', ...args, ...(issue?.line && { lineId: String(issue.line) }) };
  },
  async flag_recurring_pattern(args) { return { proposalType: 'recurring_pattern', ...args }; },
  async propose_safety_action(args) { return { proposalType: 'safety_action', ...args }; },
  async propose_training_assignment(args) { return { proposalType: 'training_assignment', ...args }; }
};

// ============================================================================
// Helper: Truncate result to token budget
// ============================================================================

function truncateResult(result) {
  const str = JSON.stringify(result);
  if (str.length <= MAX_TOOL_RESULT_LENGTH) return result;

  if (Array.isArray(result)) {
    const originalLength = result.length;
    const copy = [...result];
    while (JSON.stringify(copy).length > MAX_TOOL_RESULT_LENGTH && copy.length > 1) {
      copy.pop();
    }
    if (copy.length < originalLength) {
      copy.push({ _truncated: true, _message: `Showing ${copy.length} of ${originalLength} items. Data was truncated to fit size limits. Do NOT infer or fabricate the missing items.` });
    }
    return copy;
  }

  if (typeof result === 'object' && result !== null) {
    const copy = { ...result };
    const truncatedArrays = [];
    for (const key of Object.keys(copy)) {
      if (Array.isArray(copy[key]) && copy[key].length > 3) {
        const originalLength = copy[key].length;
        copy[key] = copy[key].slice(0, 3);
        truncatedArrays.push({ field: key, shown: 3, total: originalLength });
      }
    }
    if (truncatedArrays.length > 0) {
      copy._truncationWarning = `Some arrays were truncated to fit size limits. ONLY use the data shown below — do NOT infer, estimate, or fabricate missing entries.`;
      copy._truncatedArrays = truncatedArrays;
    }
    return copy;
  }

  return result;
}

// ============================================================================
// Tool Executor
// ============================================================================

async function execute(toolName, args, userContext) {
  const toolDef = TOOL_DEFINITIONS[toolName];

  if (!toolDef) {
    return { result: { error: `Unknown tool: ${toolName}` }, toolName, type: 'read' };
  }

  // Permission check (skip for dynamic-permission tools — they check internally)
  if (!toolDef.dynamicPermissions) {
    const hasAllPerms = toolDef.requiredPermissions.every(
      perm => userContext.permissions.includes(perm) || userContext.permissions.includes('SUPER_ADMIN')
    );
    if (!hasAllPerms) {
      return { result: { error: 'Insufficient permissions for this operation' }, toolName, type: toolDef.type };
    }
  }

  const handler = handlers[toolName];
  if (!handler) {
    return { result: { error: `No handler for tool: ${toolName}` }, toolName, type: toolDef.type };
  }

  try {
    const rawResult = await handler(args, userContext);
    const result = truncateResult(rawResult);
    return { result, toolName, type: toolDef.type };
  } catch (error) {
    logger.error('Tool execution failed', { toolName, error: error.message });
    return { result: { error: `Tool failed: ${error.message}` }, toolName, type: toolDef.type };
  }
}

// ============================================================================
// Get Available Tools (filtered by user permissions)
// ============================================================================

function getAvailableTools(userPermissions) {
  return Object.values(TOOL_DEFINITIONS)
    .filter(def => {
      // Dynamic-permission tools are always shown — they check per-call
      if (def.dynamicPermissions) return true;
      return def.requiredPermissions.every(
        perm => userPermissions.includes(perm) || userPermissions.includes('SUPER_ADMIN')
      );
    })
    .map(def => def.schema);
}

// ============================================================================
// Summarize Tool Result (for client UI display)
// ============================================================================

function summarizeToolResult(toolName, result, args = {}) {
  if (result.error) return `Error: ${result.error}`;
  if (result.message) return result.message;

  switch (toolName) {
    case 'query_data': {
      const coll = result.collection || 'data';
      const count = result.count ?? result.matchingTaskCount ?? result.areaCount ?? 0;
      return `Found ${count} ${coll.replace(/_/g, ' ')} records`;
    }
    case 'get_line_context': {
      const lineName = result.line?.name || 'line';
      const sections = [];
      if (result.activeIssues) sections.push(`${result.activeIssues.count} active issues`);
      if (result.temporaryFixes?.count) sections.push(`${result.temporaryFixes.count} temporary fixes in place`);
      if (result.parameters) sections.push(`${result.parameters.count} parameters`);
      if (result.toolings) sections.push(`${result.toolings.count} tooling`);
      if (result.recentChangeovers) sections.push(`${result.recentChangeovers.count} recent changeovers`);
      if (result.assets) sections.push(`${result.assets.count} assets`);
      return `${lineName}: ${sections.join(', ') || 'context loaded'}`;
    }
    case 'search_everything': {
      return `Found ${result.totalResults || 0} results across ${Object.keys(result).filter(k => !['query', 'totalResults', 'results'].includes(k)).length} sources`;
    }
    case 'get_statistics': {
      const domain = result.domain || 'statistics';
      return `${domain} statistics computed (${result.period || ''})`.trim();
    }
    case 'query_work_notes':
      return `Retrieved ${result.noteCount || 0} work notes`;
    case 'get_diagnostic_tree': {
      if (result.count === 0) return result.message || 'No matching diagnostic trees found';
      const names = result.trees?.map(t => t.name).join(', ') || '';
      return `Found ${result.count} diagnostic tree${result.count !== 1 ? 's' : ''}: ${names}`;
    }
    case 'get_line_parameters': {
      const mn = result.line || 'line';
      const outOfRange = result.parameters?.filter(p => p.outOfRange)?.length || 0;
      return `${mn}: ${result.totalFound || 0} parameters${outOfRange > 0 ? ` (${outOfRange} out of range!)` : ''}`;
    }
    case 'view_document_page':
      return `Examined page ${args?.pageNumber || '?'}: ${result.description?.slice(0, 100) || 'page analyzed'}`;
    case 'remember_insight':
      return `Memory ${result.action || 'stored'}: ${result.memory?.summary || result.memory?.content?.slice(0, 80) || 'insight saved'}`;
    case 'recall_memories':
      return `Recalled ${result.count || 0} relevant memories`;
    case 'observe_user':
      return `Observation noted: ${result.summary || args?.note?.slice(0, 80) || 'user observation stored'}`;
    default:
      return result.summary || `Tool ${toolName} executed`;
  }
}

module.exports = { TOOL_DEFINITIONS, execute, getAvailableTools, summarizeToolResult };
