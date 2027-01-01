// server/services/documentProcessing/visionDescriptionService.js
// Uses vision LLM to describe diagram pages and extract tables from images.
// Routes through LLMRouter for provider-agnostic vision calls.
// Cost-optimized: defaults to Google's light model (services/llm/modelConfig.js).

const { logger } = require('../../utils/errorHandler');

class VisionDescriptionService {

  /**
   * Check if vision processing is available: a model is named for it, and some provider with
   * a key can do it. With no key for that model's provider, the router puts the light model
   * of another in its place, as for every other job, and each of those reads images.
   */
  isAvailable() {
    try {
      const { llmRouter } = require('../llm');
      const { MODEL_ASSIGNMENTS, providerForModel } = require('../llm/modelConfig');
      const visionModel = MODEL_ASSIGNMENTS.vision_processing;
      if (!visionModel) return false; // the plant's own AI server named no model that reads images
      const providerName = providerForModel(llmRouter.resolveModel(visionModel));
      return !!(providerName && llmRouter.hasProvider(providerName));
    } catch {
      return false;
    }
  }

  /**
   * Describe a diagram/schematic page image using vision LLM.
   * @param {Buffer} imageBuffer - PNG image of the page
   * @param {Object} context
   * @param {string} context.sourceTitle - Document title
   * @param {number} context.pageNumber - Page number
   * @param {string} [context.surroundingText] - Nearby text for context
   * @returns {string} Natural language description of the visual content
   */
  async describeDiagramPage(imageBuffer, context) {
    const { llmRouter } = require('../llm');
    const { MODEL_ASSIGNMENTS } = require('../llm/modelConfig');

    const base64 = imageBuffer.toString('base64');
    const dataUrl = `data:image/png;base64,${base64}`;

    const systemPrompt = [
      `You are analyzing page ${context.pageNumber} from a technical document titled "${context.sourceTitle}" at a manufacturing plant.`,
      '',
      'Describe ALL visual elements in detail, using the correct domain terminology:',
      '',
      'LINE SCHEMATICS & ASSEMBLY DRAWINGS:',
      '- Main machine units and subassemblies, drive trains, actuators, motion axes',
      '- Process settings and control diagrams, sequence charts, parameter tables',
      '- Heating and cooling components: heater bands, thermocouples, cooling circuits, temperature controllers',
      '',
      'ELECTRICAL & PLC WIRING:',
      '- I/O assignments, terminal blocks, safety interlocks, E-stop circuits',
      '- Machine sequence diagrams, timer circuits',
      '- Motor drives, heater zone wiring, sensor inputs',
      '- Control panel layouts, HMI screen references',
      '',
      'ROBOTS, GRIPPERS & AUTOMATION:',
      '- End-of-arm tooling: grippers, vacuum generators, suction cup layouts, valve blocks',
      '- Pneumatic manifolds: solenoid valve numbering, air supply lines, pressure sensors',
      '- Robot teach pendant screenshots, program flow, I/O signal mapping',
      '- Pick/place positions, conveyors, fixtures, feeders',
      '',
      'HYDRAULIC & PNEUMATIC CIRCUITS:',
      '- Cylinders, actuators, pumps, accumulators',
      '- Proportional valves, pressure relief valves, flow control valves',
      '- Air preparation units: FRL (filter-regulator-lubricator), pressure switches',
      '- Cooling circuits: plant water, chiller loops, cooling channel routing, temperature controller connections',
      '',
      'TOOLING & TOOLING DRAWINGS:',
      '- Parting lines, cooling channel layouts, cavity or station numbering',
      '- Inserts, vents, locating features, wear components',
      '- Tool dimensions, mounting patterns, required machine capacity',
      '',
      'QUALITY & INSPECTION:',
      '- Vision system configurations, camera positions, inspection criteria',
      '- Dimensional check points, measurement locations, gauges',
      '',
      'GENERAL:',
      '- Wiring/circuit diagrams: component labels, connections, pin numbers, wire colors',
      '- Dimension drawings: measurements, tolerances, scale, part labels',
      '- Flow charts: steps, decision points, flow directions',
      '- Graphs/charts: axes, units, data ranges, trends',
      '- Safety symbols, warning labels, lockout/tagout procedures',
      '',
      'Be specific about measurements, part numbers, model numbers, and technical specifications.',
      'Include ALL text visible in the image (labels, legends, notes, callouts).',
      'This description will be used for semantic search — include every searchable technical term.',
      'Use industry-standard abbreviations where appropriate (PSI, GPM, °F, CFM, AWG, HP, RPM).'
    ].join('\n');

    const messages = [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: context.surroundingText
              ? `Describe everything on this page. Context from surrounding text: ${context.surroundingText}`
              : 'Describe everything on this page.'
          },
          {
            type: 'image_url',
            image_url: { url: dataUrl }
          }
        ]
      }
    ];

    try {
      const response = await llmRouter.chat({
        model: MODEL_ASSIGNMENTS.vision_processing,
        messages,
        temperature: 0.2,
        maxTokens: 1000,
        purpose: 'document_processing'
      });

      const description = response.content?.trim() || '';
      logger.info('Diagram page described', {
        page: context.pageNumber,
        descriptionLength: description.length,
        model: response.model
      });

      return description;
    } catch (error) {
      logger.error('Vision diagram description failed', {
        page: context.pageNumber,
        error: error.message
      });
      throw error;
    }
  }

  /**
   * Extract table structure from a page image using vision LLM.
   * Returns a markdown-formatted table.
   * @param {Buffer} imageBuffer - PNG image of the page
   * @param {Object} context
   * @param {string} context.sourceTitle
   * @param {number} context.pageNumber
   * @param {string} [context.surroundingText]
   * @returns {string} Markdown table string
   */
  async extractTableFromImage(imageBuffer, context) {
    const { llmRouter } = require('../llm');
    const { MODEL_ASSIGNMENTS } = require('../llm/modelConfig');

    const base64 = imageBuffer.toString('base64');
    const dataUrl = `data:image/png;base64,${base64}`;

    const systemPrompt = [
      `You are extracting table data from page ${context.pageNumber} of "${context.sourceTitle}" — a document from a manufacturing plant.`,
      'Extract ALL tables on this page as markdown tables.',
      '',
      'Rules:',
      '- Preserve all column headers, row labels, and cell values EXACTLY as shown',
      '- Use | delimiters for columns and --- for header separators',
      '- Include units in headers or cells where shown (e.g., "Pressure (PSI)", "Temperature (°F)", "Time (sec)", "Distance (mm)")',
      '- If multiple tables exist, separate them with a blank line and label each',
      '- If a cell is empty, leave it blank between pipes: | |',
      '- Include any table titles, footnotes, or notes below the table',
      '',
      'Common table types in manufacturing documents:',
      '- Parameter tables: setpoint, actual value, min/max range, units (PSI, °F, mm, sec, %, RPM)',
      '- Troubleshooting matrices: symptom × probable cause × corrective action',
      '- Specifications tables: part numbers, model numbers, tolerances, ratings',
      '- PLC I/O signal lists: address, description, device, signal type (DI/DO/AI/AO)',
      '- Wiring terminal tables: terminal number, wire color, destination, function',
      '- Material specifications: material grade, properties, supplier, mix ratios',
      '- Maintenance schedules: interval, task, parts needed, estimated time',
      '',
      'Output ONLY the markdown tables and their labels. No other commentary.'
    ].join('\n');

    const messages = [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: 'Extract all tables from this page as markdown.'
          },
          {
            type: 'image_url',
            image_url: { url: dataUrl }
          }
        ]
      }
    ];

    try {
      const response = await llmRouter.chat({
        model: MODEL_ASSIGNMENTS.vision_processing,
        messages,
        temperature: 0.1,
        maxTokens: 1500,
        purpose: 'document_processing'
      });

      const tableMarkdown = response.content?.trim() || '';
      logger.info('Table extracted from image', {
        page: context.pageNumber,
        tableLength: tableMarkdown.length,
        model: response.model
      });

      return tableMarkdown;
    } catch (error) {
      logger.error('Vision table extraction failed', {
        page: context.pageNumber,
        error: error.message
      });
      throw error;
    }
  }
  /**
   * Examine a document page image to answer a specific question during chat.
   * Unlike describeDiagramPage (used at ingestion), this is contextual —
   * the user has a specific question about what's on the page.
   *
   * @param {Buffer} imageBuffer - PNG image of the page
   * @param {Object} context
   * @param {string} context.sourceTitle - Document title
   * @param {number} context.pageNumber - Page number
   * @param {string} context.question - What the user wants to know about the page
   * @returns {string} Answer to the question based on the page image
   */
  async examinePageForChat(imageBuffer, context) {
    const { llmRouter } = require('../llm');
    const { MODEL_ASSIGNMENTS } = require('../llm/modelConfig');

    const base64 = imageBuffer.toString('base64');
    const dataUrl = `data:image/png;base64,${base64}`;

    const systemPrompt = [
      `You are examining page ${context.pageNumber} from "${context.sourceTitle}" at a manufacturing plant.`,
      'Answer the question based on what you see in the image.',
      '',
      'Be thorough — extract all relevant details visible on the page:',
      '- Read all text, labels, callouts, and annotations exactly as shown',
      '- Describe diagrams, schematics, and wiring with component names and connections',
      '- Extract tables in readable format with all values and units',
      '- Note any part numbers, model numbers, specifications, and measurements',
      '',
      'Use the correct technical terminology for the equipment and process shown.',
      'Include units (PSI, °F, mm, sec, GPM, CFM, AWG, HP, RPM).'
    ].join('\n');

    const userPrompt = context.question
      ? `Looking at this page: ${context.question}`
      : 'Describe everything on this page in detail.';

    const messages = [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: [
          { type: 'text', text: userPrompt },
          { type: 'image_url', image_url: { url: dataUrl } }
        ]
      }
    ];

    try {
      const response = await llmRouter.chat({
        model: MODEL_ASSIGNMENTS.vision_processing,
        messages,
        temperature: 0.3,
        maxTokens: 1500,
        purpose: 'chat'
      });

      const answer = response.content?.trim() || '';
      logger.info('Page examined for chat', {
        page: context.pageNumber,
        questionLength: context.question?.length || 0,
        answerLength: answer.length,
        model: response.model
      });

      return answer;
    } catch (error) {
      logger.error('Vision page examination failed', {
        page: context.pageNumber,
        error: error.message
      });
      throw error;
    }
  }
}

module.exports = new VisionDescriptionService();
