// routes/api.js
// Where every part of the API is mounted. Which module owns a path, and so which switch
// refuses it, is declared by the module (modules/index.js); nothing here decides that.
const express = require('express');
const router = express.Router();
const { genericLimiter } = require('../utils/rateLimitUtils');
const responsePatterns = require('../utils/responseHelper');

// Import all existing route modules
const authRoutes = require('./auth');
const setupRoutes = require('./setup');
const demoRoutes = require('./demo');
const userRoutes = require('./userManagement');
const lineRoutes = require('./lineManagement');
const toolingRoutes = require('./toolingManagement');
const productRoutes = require('./productManagement');
const runRoutes = require('./runs');
const kaizenRoutes = require('./kaizen');
const aiChatRoutes = require('./aiChat');
const analyticsRoutes = require('./analytics');
const safetyRoutes = require('./safety');
const meRoute = require('./me');
const pmRoutes = require('./pmSuggestions');
const problemRoutes = require('./problemManagement');
const changeoverRoutes = require('./changeovers');
const rbacRoutes = require('./rbac');
const plantSettingsRoutes = require('./plantSettings');
const purchaseRequestRoutes = require('./purchaseRequest');
const dashboardRoutes = require('./dashboard');
const resolutionRoutes = require('./resolutionManagement');
const longTermReasonRoutes = require('./longTermReasons');
const qualityRoutes = require('./quality');
const helpRoutes = require('./help');
const trainingRoutes = require('./training');
const userStatsRoutes = require('./userStats');
const userActivityRoutes = require('./userActivity');
const plcRoutes = require('./plc');
const setupSheetRoutes = require('./setupSheets');
const assetTypeRoutes = require('./assetTypes');
const assetTreeRoutes = require('./assetTree');
const assetDocumentRoutes = require('./assetDocuments');
const documentRoutes = require('./documents');
const merlinKnowledgeRoutes = require('./merlinKnowledge');
const merlinLLMConfigRoutes = require('./merlinLLMConfig');
const diagnosticTreeRoutes = require('./diagnosticTrees');
const timelineRoutes = require('./timeline');
const complianceRoutes = require('./compliance');
const dataClassificationRoutes = require('./dataClassification');
const securityEventRoutes = require('./securityEvents');
const accessReviewRoutes = require('./accessReviews');
const securityIncidentRoutes = require('./securityIncidents');
const { moduleGuard } = require('../middleware/moduleGuard');
const { demoLock } = require('../middleware/demoLock');

// Apply centralized rate limiting
router.use(genericLimiter);

// Demo site: setup and accounts view-only, no uploads (middleware/demoLock.js)
router.use(demoLock);

// Health check route
// For Docker's health check and uptime monitors: whether it answers, and nothing about the
// version, environment or features
router.get('/health', (req, res) => {
  responsePatterns.success(res, { status: 'operational' }, 'OK');
});

// Module switches (Setup > Plant Settings): refuse the paths of a module that is off.
// Which module owns a path is declared by the module (modules/index.js).
router.use(moduleGuard);

// Before /ai, which would take its requests: Merlin's AI settings belong to the core, so an
// administrator can add a key while Merlin is off
router.use('/ai/llm-config', merlinLLMConfigRoutes);

// Mount all existing routes
router.use('/auth', authRoutes);
router.use('/setup', setupRoutes);
router.use('/demo', demoRoutes);
router.use('/users', userRoutes);
router.use('/lines', lineRoutes);
router.use('/tooling', toolingRoutes);
router.use('/products', productRoutes);
router.use('/belongs-to', require('./belongsTo'));
router.use('/crews', require('./crews'));
router.use('/calendar', require('./calendar'));
router.use('/forms', require('./forms'));
router.use('/call-kinds', require('./callKinds'));
router.use('/actions', require('./actions'));
router.use('/lists', require('./lists'));
router.use('/checks', require('./checks'));
router.use('/tell', require('./tell'));
router.use('/waiting', require('./waiting'));
router.use('/views', require('./views'));
router.use('/numbers', require('./numbers'));
router.use('/out', require('./out'));
router.use('/config-file', require('./configFile'));
router.use('/install', require('./install'));
router.use('/display-links', require('./displayLinks'));
router.use('/tablets', require('./tablets'));
router.use('/thing-notes', require('./thingNotes'));
router.use('/trades', require('./trades'));
router.use('/absences', require('./absences'));
router.use('/runs', runRoutes);
router.use('/kaizen', kaizenRoutes);
router.use('/ai', aiChatRoutes);
router.use('/ai/knowledge', merlinKnowledgeRoutes);
router.use('/diagnostic-trees', diagnosticTreeRoutes);
router.use('/analytics', analyticsRoutes);
router.use('/safety', safetyRoutes);
router.use('/auth/me', meRoute);
router.use('/pm', pmRoutes);
router.use('/problems', problemRoutes);
router.use('/plant-settings', plantSettingsRoutes);
router.use('/purchase-requests', purchaseRequestRoutes);
router.use('/problem-solving', require('./problemSolving'));
router.use('/launches', require('./launches'));
router.use('/hr', require('./hr'));
router.use('/changeovers', changeoverRoutes);
router.use('/rbac', rbacRoutes);
router.use('/audit-log', require('./auditLog')); // the trail's reader
router.use('/dashboard', dashboardRoutes);
router.use('/timeline', timelineRoutes);
router.use('/resolution', resolutionRoutes);
router.use('/long-term-reasons', longTermReasonRoutes);
router.use('/quality', qualityRoutes);
router.use('/help', helpRoutes);
router.use('/training', trainingRoutes);
router.use('/sign-offs', require('./signOffs'));
router.use('/user-stats', userStatsRoutes);
router.use('/shift-handover', require('./shiftHandover')); // the note one shift leaves the next
router.use('/activity', userActivityRoutes);
router.use('/plc', plcRoutes); // NEW: PLC Monitoring Routes
router.use('/connector', require('./connector')); // the Claude connector's tokens
router.use('/mcp', require('./mcp')); // the Claude connector itself (MCP)
router.use('/asset-types', assetTypeRoutes); // Asset type definitions
router.use('/asset-tree', assetTreeRoutes); // Asset tree hierarchy
router.use('/asset-documents', assetDocumentRoutes); // Asset document management (legacy)
router.use('/documents', documentRoutes); // Document Control module
router.use('/compliance', complianceRoutes); // security and records reporting
router.use('/data-classification', dataClassificationRoutes); // information classification
router.use('/security-events', securityEventRoutes); // security event monitoring
router.use('/access-reviews', accessReviewRoutes); // periodic access reviews
router.use('/security-incidents', securityIncidentRoutes); // security incident escalation
router.use('/', setupSheetRoutes); // A line's settings: /api/setup-sheets/*, /api/lines/:lineId/setup-sheet

module.exports = router;
