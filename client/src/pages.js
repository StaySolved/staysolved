// client/src/pages.js
// The app's pages by name. Each module declares its pages on the server (server/modules/):
// the path, who may open it and where the menus list it. A declaration names its page, and
// this file is where that name becomes a screen. Nothing here says who may see what.
// Every page is given `user` and `setUser`, and is loaded when it is first opened.

import React, { lazy } from 'react';

import PropTypes from 'prop-types';

import { useParams } from 'react-router-dom';

import i18n from './i18n';

const SafetyIncidentDetails = lazy(() => import('./components/app/Safety/SafetyIncidentDetails'));
const TrainingBuilder = lazy(() => import('./components/app/TrainingManagement/TrainingBuilder'));
const TrainingDetails = lazy(() => import('./components/app/TrainingManagement/TrainingDetails'));

// Pages that take what they show from the address
const SafetyIncidentDetailsPage = ({ user }) => <SafetyIncidentDetails currentUser={user} />;
const TrainingDetailsPage = ({ user }) => <TrainingDetails assignmentId={useParams().assignmentId} user={user} />;
const TrainingBuilderEdit = ({ user }) => <TrainingBuilder trainingId={useParams().id} user={user} />;

const CheckTrends = lazy(() => import('./components/app/Checks/CheckTrends'));
// PM's trends: the checks' trends for the kind "pm", under the menu's own name for it
const PMTrends = () => <CheckTrends kind="pm" title={i18n.t('nav:menu.pmTrends')} />;
const CheckScores = lazy(() => import('./components/app/Checks/CheckScores'));
const AuditScores = () => <CheckScores kind="audit" title={i18n.t('nav:menu.6sTrends')} />;

const withUser = { user: PropTypes.object };
SafetyIncidentDetailsPage.propTypes = withUser;
TrainingDetailsPage.propTypes = withUser;
TrainingBuilderEdit.propTypes = withUser;

const PAGES = {
  // The core
  Dashboard: lazy(() => import('./components/app/DashboardContainer')),
  ShiftReport: lazy(() => import('./components/app/ShiftReport')),
  Timeline: lazy(() => import('./components/app/Timeline')),
  IssueAnalytics: lazy(() => import('./components/app/IssueAnalytics')),
  MyReports: lazy(() => import('./components/app/MyReports')),
  Notices: lazy(() => import('./components/app/Notices')),
  Waiting: lazy(() => import('./components/app/Waiting')),
  AboutInstall: lazy(() => import('./components/app/AboutInstall')),
  Numbers: lazy(() => import('./components/app/Numbers')),
  LineYear: lazy(() => import('./components/app/LineYear')),
  OnCall: lazy(() => import('./components/app/OnCall')),
  Actions: lazy(() => import('./components/app/Actions')),
  Checks: lazy(() => import('./components/app/Checks')),
  UserStats: lazy(() => import('./components/app/UserStats')),
  Profile: lazy(() => import('./components/app/Profile')),
  AssetManagement: lazy(() => import('./components/app/AssetManagement')),
  AssetTree: lazy(() => import('./components/app/AssetTree')),
  PlantSettings: lazy(() => import('./components/app/PlantSettings')),
  GettingStarted: lazy(() => import('./components/app/GettingStarted')),
  ResolutionManagement: lazy(() => import('./components/app/ResolutionManagement')),
  UserManagement: lazy(() => import('./components/app/UserManagement')),
  RBACManagement: lazy(() => import('./components/app/RBAC/RBACManagement')),
  AuditLog: lazy(() => import('./components/app/AuditLog')),
  HelpCenter: lazy(() => import('./components/app/Help')),
  HelpArticle: lazy(() => import('./components/app/Help/HelpArticle')),
  HelpManagement: lazy(() => import('./components/app/Help/HelpManagement')),
  ModuleOff: lazy(() => import('./components/app/ModuleOff')),

  // Changeovers
  ChangeoverDashboard: lazy(() => import('./components/app/SMED/ChangeoverDashboard')),
  ChangeoverList: lazy(() => import('./components/app/SMED/ChangeoverList')),
  ScheduleChangeover: lazy(() => import('./components/app/SMED/ScheduleChangeover')),
  // (a changeover's checklist is a check of the kind "changeover")
  ChecklistTemplateList: lazy(() => import('./components/app/SMED/Checklists')),

  // Quality holds
  QualityDashboard: lazy(() => import('./components/app/QualityManagement/QualityDashboard')),
  QualityAnalytics: lazy(() => import('./components/app/QualityManagement/QualityAnalytics')),
  HoldRecord: lazy(() => import('./components/app/QualityManagement/HoldRecord')),

  // Preventive maintenance
  // PM is a kind of check: its two pages are the Checks page and its trends, for that kind
  PMDashboard: lazy(() => import('./components/app/PreventiveMaintenance/PM')),
  PMAnalytics: PMTrends,

  // Setup sheets, Merlin
  SettingsSetup: lazy(() => import('./components/app/SetupSheets/SettingsSetup')),
  AIChat: lazy(() => import('./components/app/AIChat')),

  // Kaizen, 6S, safety
  KaizenForm: lazy(() => import('./components/app/KaizenManagement/KaizenForm')),
  KaizenList: lazy(() => import('./components/app/KaizenManagement/KaizenList')),
  ProblemSolving: lazy(() => import('./components/app/ProblemSolving')),
  ProblemCase: lazy(() => import('./components/app/ProblemSolving/ProblemCase')),
  Launches: lazy(() => import('./components/app/Launches')),
  MyLeave: lazy(() => import('./components/app/HR/MyLeave')),
  LeavePeople: lazy(() => import('./components/app/HR/LeavePeople')),
  WhoIsOff: lazy(() => import('./components/app/HR/WhoIsOff')),
  Payroll: lazy(() => import('./components/app/HR/Payroll')),
  LeaveSetup: lazy(() => import('./components/app/HR/LeaveSetup')),
  LaunchRecord: lazy(() => import('./components/app/Launches/LaunchRecord')),
  KaizenLeaderboard: lazy(() => import('./components/app/KaizenManagement/KaizenLeaderboard')),
  // (6S audits are checks of the kind "audit")
  AreaList: lazy(() => import('./components/app/SixS/Audits')),
  Analysis: AuditScores,
  IncidentForm: lazy(() => import('./components/app/Safety/IncidentForm')),
  SafetyDashboard: lazy(() => import('./components/app/Safety/SafetyDashboard')),
  SafetyIncidentList: lazy(() => import('./components/app/Safety/SafetyIncidentList')),
  SafetyIncidentDetails: SafetyIncidentDetailsPage,

  // Training, documents, diagnostic trees, PLC monitoring
  TrainingDashboard: lazy(() => import('./components/app/TrainingManagement/TrainingDashboard')),
  TrainingDetails: TrainingDetailsPage,
  TrainingManagementPage: lazy(() => import('./components/app/TrainingManagement')),
  SignOffCover: lazy(() => import('./components/app/SignOffCover')),
  TrainingBuilder,
  TrainingBuilderEdit,
  DocumentControl: lazy(() => import('./components/app/DocumentControl')),
  DiagnosticTreeManagement: lazy(() => import('./components/app/DiagnosticTrees')),
  PLCManagement: lazy(() => import('./components/app/PLCMonitoring/PLCManagement')),

  // Declared, not offered to plants yet
  PurchaseRequestManagement: lazy(() => import('./components/app/PurchaseRequestManagement')),
  ComplianceReporting: lazy(() => import('./components/app/ComplianceReporting'))
};

export default PAGES;
