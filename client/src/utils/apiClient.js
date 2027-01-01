// client/src/utils/apiClient.js
// REAL-TIME UPDATES: Modified to dispatch events after successful API operations
// This enables automatic dashboard refresh when data changes

import axios from 'axios';
import { API_REQUEST_TIMEOUT_MS } from '../constants/time';

// ============= PRODUCTION API CLIENT SETUP =============
const API_BASE_URL = process.env.REACT_APP_API_URL || '/api';

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: API_REQUEST_TIMEOUT_MS,
  withCredentials: true // Enable cookie support
});



// ============= TOKEN REFRESH MANAGEMENT =============
let isRefreshing = false;
let refreshQueue = [];

const processQueue = (error, token = null) => {
  refreshQueue.forEach(({ resolve, reject }) => {
    if (error) {
      reject(error);
    } else {
      resolve(token);
    }
  });
  refreshQueue = [];
};

// ============= REQUEST INTERCEPTOR =============
apiClient.interceptors.request.use(
  (config) => {

    if (!(config.data instanceof FormData)) {
      config.headers['Content-Type'] = 'application/json';
    }
    
    return config;
  },
  (error) => Promise.reject(error)
);

// ============= RESPONSE INTERCEPTOR - CENTRALIZED FIX =============
apiClient.interceptors.response.use(
  (response) => {

    
    if (response.data && typeof response.data === 'object' && response.data.status) {
      
      const innerData = response.data.data || {};
      
      response.data = {
        ...response.data,       
        ...innerData,             
        data: innerData           
      };
      
      response.message = response.data.message;
    }
    
    return response;
  },
  async (error) => {
    const originalRequest = error.config;

    // Retry reads on 502/503/504 or network errors (server down during deploy). Never a
    // write: on weak Wi-Fi a report whose answer was lost had reached the server, and sending
    // it again logged it twice. A failed write shows its error instead.
    const method = (originalRequest?.method || 'get').toLowerCase();
    const isRead = method === 'get' || method === 'head';
    const isRetryable = isRead && (!error.response || [502, 503, 504].includes(error.response?.status));
    if (isRetryable && (!originalRequest._retryCount || originalRequest._retryCount < 3)) {
      originalRequest._retryCount = (originalRequest._retryCount || 0) + 1;
      const delay = Math.pow(2, originalRequest._retryCount - 1) * 1000;
      await new Promise(resolve => setTimeout(resolve, delay));
      return apiClient(originalRequest);
    }

    if (error.response?.status === 401 && !originalRequest._retry) {
      // Don't try to refresh token for these endpoints
      const noRefreshEndpoints = ['/auth/login', '/auth/refresh-token', '/auth/me', '/auth/verify-2fa'];
      const shouldSkipRefresh = noRefreshEndpoints.some(endpoint => 
        originalRequest.url?.includes(endpoint)
      );
      
      if (shouldSkipRefresh) {
        return Promise.reject(error);
      }
      
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          refreshQueue.push({ resolve, reject });
        }).then((token) => {
          originalRequest.headers.Authorization = `Bearer ${token}`;
          return apiClient(originalRequest);
        }).catch((err) => {
          return Promise.reject(err);
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {

        await apiClient.post('/auth/refresh-token');
        
        processQueue(null, true);
        isRefreshing = false;

        return apiClient(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        isRefreshing = false;
        
        // The sign-in page says why the person is suddenly there
        if (window.location.pathname !== '/login') {
          window.location.href = '/login?reason=session_ended';
        }
        
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);

// ============= ENHANCED ERROR CLASS =============
export class ApiError extends Error {
  constructor(message, status, data, endpoint) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.statusCode = status; // alias for compatibility with useFormSubmission
    this.data = data;
    this.endpoint = endpoint;
    this.timestamp = new Date().toISOString();
  }
}

// ============= ENHANCED API CALL WRAPPER =============
const apiCall = async (requestFn, endpoint = 'unknown') => {
  try {
    return await requestFn();
  } catch (error) {
    const status = error.response?.status;
    let message = error.response?.data?.message || error.message;
    const data = error.response?.data;
    
    // Handle validation errors array
    if (data?.errors && Array.isArray(data.errors)) {
      message = data.errors.map(err => err.msg || err.message).join(', ');
    }
    
    throw new ApiError(message, status, data, endpoint);
  }
};

// ============= COMPLETE API IMPLEMENTATION =============
export const api = {
  // ============= FIRST RUN =============
  demo: {
    // The demo site's Merlin questions with their recorded answers: { answers: [{ question, answer, toolResults }] }
    merlin: () => apiCall(
      () => apiClient.get('/demo/merlin'),
      '/demo/merlin'
    ),
    // { enabled } and, on the demo site, { plant, logins, password } (public)
    get: () => apiCall(
      () => apiClient.get('/demo'),
      '/demo'
    )
  },

  setup: {
    // { needsFirstAdmin } (public)
    status: () => apiCall(
      () => apiClient.get('/setup/status'),
      '/setup/status'
    ),

    // Only works while the install has no users (public)
    createFirstAdmin: ({ name, email, password, setupCode }) => apiCall(
      () => apiClient.post('/setup/first-admin', { name, email, password, setupCode }),
      '/setup/first-admin'
    )
  },

  // ============= AUTH ROUTES =============
  auth: {
    login: async (credentials) => {
      const response = await apiCall(
        () => apiClient.post('/auth/login', credentials),
        '/auth/login'
      );
      return response;
    },
    register: (userData) => apiCall(
      () => apiClient.post('/auth/register', userData),
      '/auth/register'
    ),
    logout: () => apiCall(
      () => apiClient.post('/auth/logout'),
      '/auth/logout'
    ),
    refreshToken: () => apiCall(
      () => apiClient.post('/auth/refresh-token'),
      '/auth/refresh-token'
    ),
    me: () => apiCall(
      () => apiClient.get('/auth/me'),
      '/auth/me'
    ),
    myPermissions: () => apiCall(
      () => apiClient.get('/auth/me/permissions'),
      '/auth/me/permissions'
    ),
    myRoles: () => apiCall(
      () => apiClient.get('/auth/me/roles'),
      '/auth/me/roles'
    ),
    health: () => apiCall(
      () => apiClient.get('/auth/health'),
      '/auth/health'
    ),
    unlockAccount: (data) => apiCall(
      () => apiClient.post('/auth/unlock-account', data),
      '/auth/unlock-account'
    ),
    changePassword: (data) => apiCall(
      () => apiClient.post('/auth/change-password', data),
      '/auth/change-password'
    ),
    adminResetPassword: (data) => apiCall(
      () => apiClient.post('/auth/admin-reset-password', data),
      '/auth/admin-reset-password'
    ),
    // 2FA endpoints
    setup2FA: () => apiCall(
      () => apiClient.post('/auth/setup-2fa'),
      '/auth/setup-2fa'
    ),
    verifySetup2FA: (data) => apiCall(
      () => apiClient.post('/auth/verify-setup-2fa', data),
      '/auth/verify-setup-2fa'
    ),
    verify2FA: (data) => apiCall(
      () => apiClient.post('/auth/verify-2fa', data),
      '/auth/verify-2fa'
    ),
    disable2FA: (data) => apiCall(
      () => apiClient.post('/auth/disable-2fa', data),
      '/auth/disable-2fa'
    ),
    adminReset2FA: (data) => apiCall(
      () => apiClient.post('/auth/admin-reset-2fa', data),
      '/auth/admin-reset-2fa'
    ),
    // Debug endpoints
    clearPermissionCache: (userId = null) => apiCall(
      () => apiClient.post('/auth/clear-permission-cache', { userId }),
      '/auth/clear-permission-cache'
    )
  },

  // ============= OPTIMIZED DASHBOARD API =============
  dashboard: {
    getLines: (params = {}) => apiCall(
      () => apiClient.get('/dashboard/lines', { params }),
      '/dashboard/lines'
    )
  },

  // ============= LINE MANAGEMENT =============
  lines: {
    getAll: (params = {}) => apiCall(
      () => apiClient.get('/lines', { params }),
      '/lines'
    ),
    // What the line form offers: the plant's kinds of line and the places a line can sit under
    choices: () => apiCall(
      () => apiClient.get('/lines/choices'),
      '/lines/choices'
    ),
    // { people }: who can be named on a fix beside the person who records it
    fixers: () => apiCall(
      () => apiClient.get('/lines/fixers'),
      '/lines/fixers'
    ),
    // A retired line leaves the board and every list people pick from, and keeps its history
    retire: (lineId) => apiCall(
      () => apiClient.post(`/lines/${lineId}/retire`),
      `/lines/${lineId}/retire`
    ),
    bringBack: (lineId) => apiCall(
      () => apiClient.post(`/lines/${lineId}/bring-back`),
      `/lines/${lineId}/bring-back`
    ),
    // The plant's own order of its lines: [{ lineId, position }], 1 first
    setOrder: (order) => apiCall(
      () => apiClient.put('/lines/order', { order }),
      '/lines/order'
    ),
    // Stations under the line's Line in the asset tree (optional on issues)
    getStations: (lineId) => apiCall(
      () => apiClient.get(`/lines/${lineId}/stations`),
      `/lines/${lineId}/stations`
    ),
    create: async (data) => {
      const result = await apiCall(
        () => apiClient.post('/lines', data),
        '/lines'
      );
      // Trigger dashboard refresh after line creation
      window.dispatchEvent(new CustomEvent('dashboardRefreshRequested', {
        detail: { reason: 'lineCreated' }
      }));
      return result;
    },
    update: async (lineId, data) => {
      const result = await apiCall(
        () => apiClient.put(`/lines/${lineId}`, data),
        `/lines/${lineId}`
      );
      // Trigger dashboard refresh after line update
      window.dispatchEvent(new CustomEvent('dashboardRefreshRequested', {
        detail: { reason: 'lineUpdated', lineId }
      }));
      return result;
    },
    delete: async (lineId) => {
      const result = await apiCall(
        () => apiClient.delete(`/lines/${lineId}`),
        `/lines/${lineId}`
      );
      // Trigger dashboard refresh after line deletion
      window.dispatchEvent(new CustomEvent('dashboardRefreshRequested', {
        detail: { reason: 'lineDeleted' }
      }));
      return result;
    },
    
    // Issues Management
    // range: { from, to } (Dates or ISO strings) to get only the issues reported in it
    getIssues: (lineIds, range = {}) => apiCall(
      () => apiClient.get('/lines/issues', {
        params: { lineIds: Array.isArray(lineIds) ? lineIds.join(',') : lineIds, ...range }
      }),
      '/lines/issues'
    ),
    // params.resolvedLimit: every active issue but only that many resolved ones (the line window)
    mergeDuplicateIssue: (lineId, issueId, otherId) => apiCall(
      () => apiClient.post(`/lines/${lineId}/issues/${issueId}/duplicate-of/${otherId}`),
      `/lines/${lineId}/issues/${issueId}/duplicate-of`
    ),
    getIssuesByLine: (lineId, params) => apiCall(
      () => apiClient.get(`/lines/${lineId}/issues`, { params }),
      `/lines/${lineId}/issues`
    ),
    // clientKey: the key that lets the server take a report sent twice for one (utils/outbox.js)
    createIssue: async (lineId, data, clientKey = null) => {
      const result = await apiCall(
        () => apiClient.post(`/lines/${lineId}/issues`, data, clientKey ? { headers: { 'X-Client-Key': clientKey } } : undefined),
        `/lines/${lineId}/issues`
      );
      // Trigger dashboard refresh after issue creation
      window.dispatchEvent(new CustomEvent('dashboardRefreshRequested', {
        detail: { reason: 'issueCreated', lineId }
      }));
      return result;
    },
    updateIssue: async (lineId, issueId, data) => {
      const result = await apiCall(
        () => apiClient.put(`/lines/${lineId}/issues/${issueId}/edit`, data),
        `/lines/${lineId}/issues/${issueId}/edit`
      );
      // Trigger dashboard refresh after issue update
      window.dispatchEvent(new CustomEvent('dashboardRefreshRequested', {
        detail: { reason: 'issueUpdated', lineId, issueId }
      }));
      return result;
    },
    updateIssueStatus: async (lineId, issueId, data) => {
      const result = await apiCall(
        () => apiClient.put(`/lines/${lineId}/issues/${issueId}`, data),
        `/lines/${lineId}/issues/${issueId}`
      );
      // Trigger dashboard refresh after issue status update
      window.dispatchEvent(new CustomEvent('dashboardRefreshRequested', {
        detail: { reason: 'issueStatusUpdated', lineId, issueId, status: data.status }
      }));
      return result;
    },
    // "Seen, coming": before anyone starts on it
    seenIssue: (lineId, issueId) => apiCall(
      () => apiClient.post(`/lines/${lineId}/issues/${issueId}/seen`),
      `/lines/${lineId}/issues/${issueId}/seen`
    ),
    // "I'm off it": { to?: person id, note? }; with nobody left on it, it goes back to waiting
    offIssue: (lineId, issueId, data = {}) => apiCall(
      () => apiClient.post(`/lines/${lineId}/issues/${issueId}/off-it`, data),
      `/lines/${lineId}/issues/${issueId}/off-it`
    ),
    // What the line is doing because of this call: 'stopped', 'running_badly' or null (not said)
    setLineState: (lineId, issueId, lineState) => apiCall(
      () => apiClient.put(`/lines/${lineId}/issues/${issueId}/line-state`, { lineState }),
      `/lines/${lineId}/issues/${issueId}/line-state`
    ),
    // A report sent on the wrong line goes to the right one
    moveIssue: (lineId, issueId, toLineId) => apiCall(
      () => apiClient.post(`/lines/${lineId}/issues/${issueId}/move`, { toLineId }),
      `/lines/${lineId}/issues/${issueId}/move`
    ),
    // Say a call is urgent, or that it is not
    setUrgent: (lineId, issueId, urgent) => apiCall(
      () => apiClient.put(`/lines/${lineId}/issues/${issueId}/urgency`, { urgent }),
      `/lines/${lineId}/issues/${issueId}/urgency`
    ),
    // Close a call of a kind that asks for no fix (waiting for material, need help): { note? }
    closeCall: async (lineId, issueId, data = {}) => {
      const result = await apiCall(
        () => apiClient.post(`/lines/${lineId}/issues/${issueId}/close`, data),
        `/lines/${lineId}/issues/${issueId}/close`
      );
      window.dispatchEvent(new CustomEvent('dashboardRefreshRequested', {
        detail: { reason: 'issueResolved', lineId, issueId, status: 'resolved' }
      }));
      return result;
    },
    // Correct a recorded fix: { resolution: { rootCause, actionsTaken, additionalComments }, reason }
    correctFix: async (lineId, issueId, data) => {
      const result = await apiCall(
        () => apiClient.put(`/lines/${lineId}/issues/${issueId}/resolution`, data),
        `/lines/${lineId}/issues/${issueId}/resolution`
      );
      window.dispatchEvent(new CustomEvent('dashboardRefreshRequested', {
        detail: { reason: 'issueUpdated', lineId, issueId }
      }));
      return result;
    },
    resolveIssueWithAttachments: async (lineId, issueId, formData) => {
      const result = await apiCall(
        () => apiClient.put(`/lines/${lineId}/issues/${issueId}/resolve-with-attachments`, formData),
        `/lines/${lineId}/issues/${issueId}/resolve-with-attachments`
      );
      // Trigger dashboard refresh after issue resolution
      window.dispatchEvent(new CustomEvent('dashboardRefreshRequested', {
        detail: { reason: 'issueResolved', lineId, issueId, status: 'resolved' }
      }));
      return result;
    },
    deleteIssue: async (lineId, issueId) => {
      const result = await apiCall(
        () => apiClient.delete(`/lines/${lineId}/issues/${issueId}`),
        `/lines/${lineId}/issues/${issueId}`
      );
      // Trigger dashboard refresh after issue deletion
      window.dispatchEvent(new CustomEvent('dashboardRefreshRequested', {
        detail: { reason: 'issueDeleted', lineId, issueId }
      }));
      return result;
    },
    getPriority: (lineId) => apiCall(
      () => apiClient.get(`/lines/priority/${lineId}`),
      `/lines/priority/${lineId}`
    ),

    getWorkDistribution: () => apiCall(
      () => apiClient.get('/lines/work-distribution'),
      '/lines/work-distribution'
    ),
    getPausedIssues: () => apiCall(
      () => apiClient.get('/lines/paused-issues'),
      '/lines/paused-issues'
    ),

    // ============= LONG-TERM ACTION (DEFERRED ISSUES) =============
    
    // Defer an issue to long-term action
    deferIssue: async (lineId, issueId, data) => {
      const result = await apiCall(
        () => apiClient.post(`/lines/${lineId}/issues/${issueId}/defer`, data),
        `/lines/${lineId}/issues/${issueId}/defer`
      );
      window.dispatchEvent(new CustomEvent('dashboardRefreshRequested', {
        detail: { reason: 'issueDeferred', lineId, issueId }
      }));
      return result;
    },
    
    // Resume work on a deferred issue
    resumeIssue: async (lineId, issueId) => {
      const result = await apiCall(
        () => apiClient.post(`/lines/${lineId}/issues/${issueId}/resume`),
        `/lines/${lineId}/issues/${issueId}/resume`
      );
      window.dispatchEvent(new CustomEvent('dashboardRefreshRequested', {
        detail: { reason: 'issueResumed', lineId, issueId }
      }));
      return result;
    },
    
    // Reopen a deferred issue back to open status
    reopenDeferredIssue: async (lineId, issueId) => {
      const result = await apiCall(
        () => apiClient.post(`/lines/${lineId}/issues/${issueId}/reopen-deferred`),
        `/lines/${lineId}/issues/${issueId}/reopen-deferred`
      );
      window.dispatchEvent(new CustomEvent('dashboardRefreshRequested', {
        detail: { reason: 'issueReopened', lineId, issueId }
      }));
      return result;
    },

    // ============= WORK NOTES =============

    // What happened to the problems I reported in the last week: { reports, unseen, days }
    getMyReports: () => apiCall(
      () => apiClient.get('/lines/my-reports'),
      '/lines/my-reports'
    ),

    // Issues waiting for parts right now, on every line or one ({ lineId })
    getWaitingForParts: (params = {}) => apiCall(
      () => apiClient.get('/lines/waiting-for-parts', { params }),
      '/lines/waiting-for-parts'
    ),

    // Work on an issue stops until a part arrives (note: which part), and carries on when it is here
    startPartsWait: (lineId, issueId, note) => apiCall(
      // what: { note?, kind?: one of the plant's kinds of wait, expectedAt?: ISO time }
      () => apiClient.post(`/lines/${lineId}/issues/${issueId}/waiting-for-parts`, typeof note === 'string' ? (note ? { note } : {}) : (note || {})),
      `/lines/${lineId}/issues/${issueId}/waiting-for-parts`
    ),
    partsArrived: (lineId, issueId) => apiCall(
      () => apiClient.post(`/lines/${lineId}/issues/${issueId}/parts-arrived`),
      `/lines/${lineId}/issues/${issueId}/parts-arrived`
    ),

    // Temporary fixes still in place, on every line or one ({ lineId })
    getTemporaryFixes: (params = {}) => apiCall(
      () => apiClient.get('/lines/temporary-fixes', { params }),
      '/lines/temporary-fixes'
    ),

    // The temporary fix on this issue has been made permanent
    markFixPermanent: async (lineId, issueId) => {
      const result = await apiCall(
        () => apiClient.post(`/lines/${lineId}/issues/${issueId}/made-permanent`),
        `/lines/${lineId}/issues/${issueId}/made-permanent`
      );
      window.dispatchEvent(new CustomEvent('dashboardRefreshRequested', {
        detail: { reason: 'issueUpdated', lineId, issueId }
      }));
      return result;
    },

    // How this issue's problem was fixed before on the same line (null under two fixes)
    getSeenBefore: (lineId, issueId) => apiCall(
      () => apiClient.get(`/lines/${lineId}/issues/${issueId}/seen-before`),
      `/lines/${lineId}/issues/${issueId}/seen-before`
    ),

    getWorkNotes: (lineId, issueId) => apiCall(
      () => apiClient.get(`/lines/${lineId}/issues/${issueId}/work-notes`),
      `/lines/${lineId}/issues/${issueId}/work-notes`
    ),

    addWorkNote: (lineId, issueId, formData) => apiCall(
      () => apiClient.post(`/lines/${lineId}/issues/${issueId}/work-notes`, formData, {
        headers: formData instanceof FormData ? { 'Content-Type': 'multipart/form-data' } : {}
      }),
      `/lines/${lineId}/issues/${issueId}/work-notes`
    ),

    // ============= MONITORING =============

    startMonitoring: (lineId, issueId, formData) => apiCall(
      () => apiClient.post(`/lines/${lineId}/issues/${issueId}/start-monitoring`, formData, {
        headers: formData instanceof FormData ? { 'Content-Type': 'multipart/form-data' } : {}
      }),
      `/lines/${lineId}/issues/${issueId}/start-monitoring`
    ),

    confirmMonitoring: (lineId, issueId) => apiCall(
      () => apiClient.post(`/lines/${lineId}/issues/${issueId}/confirm-monitoring`),
      `/lines/${lineId}/issues/${issueId}/confirm-monitoring`
    ),

    markMonitoringIneffective: (lineId, issueId, data) => apiCall(
      () => apiClient.post(`/lines/${lineId}/issues/${issueId}/mark-monitoring-ineffective`, data),
      `/lines/${lineId}/issues/${issueId}/mark-monitoring-ineffective`
    )

  },

  // ============= A LINE'S SETTINGS (SETUP SHEETS) =============
  setupSheets: {
    // { kinds: [{ _id, name, sheetBy: { tooling, product }, settings, lines }], types }
    kinds: () => apiCall(
      () => apiClient.get('/setup-sheets/kinds'),
      '/setup-sheets/kinds'
    ),
    // { settings?: [...fields], sheetBy?: { tooling, product } }: a part left out stays
    saveKind: (typeId, data) => apiCall(
      () => apiClient.put(`/setup-sheets/kinds/${typeId}`, data),
      `/setup-sheets/kinds/${typeId}`
    ),
    // The sheet a line is on now, or another of its sheets with { tooling, product } ('' for none):
    // { line, kind, for: { tooling, product, isNow }, sheetId, settings: [{ ...field, standard, deviation, now }], others }
    get: (lineId, params = {}) => apiCall(
      () => apiClient.get(`/lines/${lineId}/setup-sheet`, { params }),
      `/lines/${lineId}/setup-sheet`
    ),
    // { tooling?, product?, answers: { [setting key]: value }, reason }
    setStandard: (lineId, data) => apiCall(
      () => apiClient.put(`/lines/${lineId}/setup-sheet/standard`, data),
      `/lines/${lineId}/setup-sheet/standard`
    ),
    // A value changed at the line: { field, value, reason }
    changeAtLine: (lineId, data) => apiCall(
      () => apiClient.post(`/lines/${lineId}/setup-sheet/deviations`, data),
      `/lines/${lineId}/setup-sheet/deviations`
    ),
    setBack: (lineId, field) => apiCall(
      () => apiClient.delete(`/lines/${lineId}/setup-sheet/deviations/${field}`),
      `/lines/${lineId}/setup-sheet/deviations`
    ),
    makeStandard: (lineId, field) => apiCall(
      () => apiClient.post(`/lines/${lineId}/setup-sheet/deviations/${field}/make-standard`),
      `/lines/${lineId}/setup-sheet/deviations/make-standard`
    ),
    // { from: sheet id, tooling?, product? }
    copy: (lineId, data) => apiCall(
      () => apiClient.post(`/lines/${lineId}/setup-sheet/copy`, data),
      `/lines/${lineId}/setup-sheet/copy`
    ),
    // { changes: [{ what, name, from, to, reason, by, at }] }, newest first
    history: (sheetId) => apiCall(
      () => apiClient.get(`/setup-sheets/${sheetId}/history`),
      `/setup-sheets/${sheetId}/history`
    )
  },

  // ============= USER MANAGEMENT =============
  users: {
    getAll: (params = {}) => apiCall(
      () => apiClient.get('/users', { params }),
      '/users'
    ),
    // { trades, areas, lines, people }: what the form for a person offers
    choices: () => apiCall(
      () => apiClient.get('/users/choices'),
      '/users/choices'
    ),
    // People from a spreadsheet: rows by column; check: nothing is saved. The answer of a
    // save carries each new person's first PIN or first password, once.
    importRows: (rows, check = false) => apiCall(
      () => apiClient.post('/users/import', { rows, check }),
      '/users/import'
    ),
    // { people }: everyone with nobody they report to
    reportToNobody: () => apiCall(
      () => apiClient.get('/users/report-to-nobody'),
      '/users/report-to-nobody'
    ),
    getById: (id) => apiCall(
      () => apiClient.get(`/users/${id}`),
      `/users/${id}`
    ),
    create: (data) => apiCall(
      () => apiClient.post('/users', data),
      '/users'
    ),
    update: (id, data) => apiCall(
      () => apiClient.put(`/users/${id}`, data),
      `/users/${id}`
    ),
    // Erase a person: their records stay under a placeholder name
    anonymise: (id) => apiCall(
      () => apiClient.post(`/users/${id}/anonymise`),
      `/users/${id}/anonymise`
    ),
    // Remove a person; handTo (a person's id) hands their open work on in the same step
    delete: (id, handTo = '') => apiCall(
      () => apiClient.delete(`/users/${id}`, { params: handTo ? { handTo } : {} }),
      `/users/${id}`
    ),
    // { reports, standIns, issues }: what a person holds that someone will have to pick up
    openWork: (id) => apiCall(
      () => apiClient.get(`/users/${id}/open-work`),
      `/users/${id}/open-work`
    ),
    terminate: (id, data) => apiCall(
      () => apiClient.post(`/users/${id}/terminate`, data),
      `/users/${id}/terminate`
    ),
    getUnassigned: () => apiCall(
      () => apiClient.get('/users/status/unassigned'),
      '/users/status/unassigned'
    ),
    getRoleStats: () => apiCall(
      () => apiClient.get('/users/stats/roles'),
      '/users/stats/roles'
    ),

    // My language, e.g. "es", or "" for the plant's default
    setMyLanguage: (language) => apiCall(
      () => apiClient.put('/users/me/language', { language }),
      '/users/me/language'
    ),

    // I have been shown what happened to my reports up to now
    markReportsSeen: () => apiCall(
      () => apiClient.put('/users/me/reports-seen'),
      '/users/me/reports-seen'
    ),

    // I took or turned down the first-use tour: don't offer it again
    markTourSeen: () => apiCall(
      () => apiClient.put('/users/me/tour'),
      '/users/me/tour'
    ),
    // Which lines the person signed in is on today: { said, lines }. Saying it holds for
    // the plant's day; forgetting it goes back to their usual lines.
    getLinesToday: () => apiCall(() => apiClient.get('/users/me/lines-today'), '/users/me/lines-today'),
    sayLinesToday: lines => apiCall(() => apiClient.put('/users/me/lines-today', { lines }), '/users/me/lines-today'),
    forgetLinesToday: () => apiCall(() => apiClient.delete('/users/me/lines-today'), '/users/me/lines-today'),

    // Lightweight endpoint for dropdowns across modules
    getForDropdown: () => apiCall(
      () => apiClient.get('/users/for-dropdown'),
      '/users/for-dropdown'
    ),

    // Analytics endpoints
    getMyAnalytics: () => apiCall(
      () => apiClient.get('/users/me/analytics'),
      '/users/me/analytics'
    ),
    getUserAnalytics: (userId) => apiCall(
      () => apiClient.get(`/users/${userId}/analytics`),
      `/users/${userId}/analytics`
    )
  },

  // ============= USER STATS (Performance Analytics) =============
  userStats: {
    // Get current user's performance stats
    getMyStats: (params = {}) => apiCall(
      () => apiClient.get('/user-stats/my-stats', { params }),
      '/user-stats/my-stats'
    ),
    
    // Get team stats (current user + direct reports)
    getTeamStats: (params = {}) => apiCall(
      () => apiClient.get('/user-stats/team-stats', { params }),
      '/user-stats/team-stats'
    ),
    
    // Get stats for a specific user
    getUserStats: (userId, params = {}) => apiCall(
      () => apiClient.get(`/user-stats/user/${userId}`, { params }),
      `/user-stats/user/${userId}`
    )
  },

  // ============= RBAC SYSTEM =============
  rbac: {
    // Permissions
    permissions: {
      getAll: (params = {}) => apiCall(
        () => apiClient.get('/rbac/permissions', { params }),
        '/rbac/permissions'
      )
    },

    // Who uses a module: its permissions, and what each role holds of them
    moduleGrants: {
      get: (moduleKey) => apiCall(
        () => apiClient.get(`/rbac/modules/${moduleKey}/grants`),
        `/rbac/modules/${moduleKey}/grants`
      ),
      save: (moduleKey, data) => apiCall(
        () => apiClient.put(`/rbac/modules/${moduleKey}/grants`, data),
        `/rbac/modules/${moduleKey}/grants`
      )
    },
    
    // Roles
    roles: {
      getAll: (params = {}) => apiCall(
        () => apiClient.get('/rbac/roles', { params }),
        '/rbac/roles'
      ),
      // The kinds of role the app knows how to start, each with whether this plant has one;
      // and adding a role for each kind it has none of
      starters: () => apiCall(
        () => apiClient.get('/rbac/roles/starters'),
        '/rbac/roles/starters'
      ),
      addStarters: () => apiCall(
        () => apiClient.post('/rbac/roles/starters'),
        '/rbac/roles/starters'
      ),
      getById: (id) => apiCall(
        () => apiClient.get(`/rbac/roles/${id}`),
        `/rbac/roles/${id}`
      ),
      create: (data) => apiCall(
        () => apiClient.post('/rbac/roles', data),
        '/rbac/roles'
      ),
      update: (id, data) => apiCall(
        () => apiClient.put(`/rbac/roles/${id}`, data),
        `/rbac/roles/${id}`
      ),
      delete: (id) => apiCall(
        () => apiClient.delete(`/rbac/roles/${id}`),
        `/rbac/roles/${id}`
      )
    },
    
    // Role Hierarchy
    hierarchy: {
      getRolesForDropdown: () => apiCall(
        () => apiClient.get('/rbac/roles-for-hierarchy'),
        '/rbac/roles-for-hierarchy'
      )
    },
    
    // User Role Assignments
    users: {
      getRoles: (userId) => apiCall(
        () => apiClient.get(`/rbac/users/${userId}/roles`),
        `/rbac/users/${userId}/roles`
      ),
      assignRole: (userId, data) => apiCall(
        () => apiClient.post(`/rbac/users/${userId}/roles`, data),
        `/rbac/users/${userId}/roles`
      ),
      removeRole: (userId, roleId) => apiCall(
        () => apiClient.delete(`/rbac/users/${userId}/roles/${roleId}`),
        `/rbac/users/${userId}/roles/${roleId}`
      )
    },
    
    // System Status
    getStatus: () => apiCall(
      () => apiClient.get('/rbac/status'),
      '/rbac/status'
    )
  },

  // ============= THE AUDIT LOG =============
  // Who changed what, when and why: part of the core, read on its own page
  auditLog: {
    list: (params = {}) => apiCall(
      () => apiClient.get('/audit-log', { params }),
      '/audit-log'
    ),
    // The actions and categories its filters offer
    choices: () => apiCall(
      () => apiClient.get('/audit-log/choices'),
      '/audit-log/choices'
    ),
    export: (params = {}) => apiCall(
      () => apiClient.get('/audit-log/export', { params }),
      '/audit-log/export'
    )
  },

  // ============= SECURITY AND RECORDS REPORTING =============
  compliance: {
    userAccessReport: () => apiCall(
      () => apiClient.get('/compliance/user-access-report'),
      '/compliance/user-access-report'
    ),
    passwordExpiryReport: () => apiCall(
      () => apiClient.get('/compliance/password-expiry-report'),
      '/compliance/password-expiry-report'
    ),
    loginHistory: (params = {}) => apiCall(
      () => apiClient.get('/compliance/login-history', { params }),
      '/compliance/login-history'
    ),
    // Retention policy management
    retentionPolicies: () => apiCall(
      () => apiClient.get('/compliance/retention-policies'),
      '/compliance/retention-policies'
    ),
    updateRetentionPolicy: (id, data) => apiCall(
      () => apiClient.put(`/compliance/retention-policies/${id}`, data),
      '/compliance/retention-policies/:id'
    ),
    // data carries the electronic signature fields beside the policy's own
    createRetentionPolicy: (data) => apiCall(
      () => apiClient.post('/compliance/retention-policies', data),
      '/compliance/retention-policies'
    ),
    // The kinds of record that have no policy yet
    retentionRecordTypes: () => apiCall(
      () => apiClient.get('/compliance/retention-policies/record-types'),
      '/compliance/retention-policies/record-types'
    ),
    reviewRetentionPolicy: (id) => apiCall(
      () => apiClient.post(`/compliance/retention-policies/${id}/review`),
      '/compliance/retention-policies/:id/review'
    ),
    retentionStatus: () => apiCall(
      () => apiClient.get('/compliance/retention-status'),
      '/compliance/retention-status'
    ),
    // Encryption status
    encryptionStatus: () => apiCall(
      () => apiClient.get('/compliance/encryption-status'),
      '/compliance/encryption-status'
    )
  },

  // ============= DATA CLASSIFICATION =============
  dataClassification: {
    summary: () => apiCall(
      () => apiClient.get('/data-classification/summary'),
      '/data-classification/summary'
    ),
    get: (entityType, entityId) => apiCall(
      () => apiClient.get(`/data-classification/${entityType}/${entityId}`),
      '/data-classification/get'
    ),
    set: (entityType, entityId, data) => apiCall(
      () => apiClient.put(`/data-classification/${entityType}/${entityId}`, data),
      '/data-classification/set'
    ),
    bulkSet: (data) => apiCall(
      () => apiClient.post('/data-classification/bulk', data),
      '/data-classification/bulk'
    ),
    list: (entityType, params = {}) => apiCall(
      () => apiClient.get(`/data-classification/${entityType}/list`, { params }),
      '/data-classification/list'
    )
  },

  // ============= SECURITY EVENTS =============
  securityEvents: {
    list: (params = {}) => apiCall(
      () => apiClient.get('/security-events', { params }),
      '/security-events'
    ),
    summary: () => apiCall(
      () => apiClient.get('/security-events/summary'),
      '/security-events/summary'
    ),
    acknowledge: (id, data = {}) => apiCall(
      () => apiClient.put(`/security-events/${id}/acknowledge`, data),
      '/security-events/acknowledge'
    ),
    export: (params = {}) => apiCall(
      () => apiClient.get('/security-events/export', { params }),
      '/security-events/export'
    )
  },

  // ============= ACCESS REVIEWS =============
  // Security incidents (security and records), opened by the server from critical security events
  securityIncidents: {
    list: (params = {}) => apiCall(() => apiClient.get('/security-incidents', { params }), '/security-incidents'),
    acknowledge: (id) => apiCall(() => apiClient.put(`/security-incidents/${id}/acknowledge`), `/security-incidents/${id}/acknowledge`),
    // { rootCause, remediationSteps?: string[], preventiveMeasures? }
    resolve: (id, data) => apiCall(() => apiClient.put(`/security-incidents/${id}/resolve`, data), `/security-incidents/${id}/resolve`),
    close: (id, closureNotes) => apiCall(() => apiClient.put(`/security-incidents/${id}/close`, { closureNotes }), `/security-incidents/${id}/close`)
  },

  accessReviews: {
    initiate: (data) => apiCall(
      () => apiClient.post('/access-reviews/initiate', data),
      '/access-reviews/initiate'
    ),
    list: (params = {}) => apiCall(
      () => apiClient.get('/access-reviews', { params }),
      '/access-reviews'
    ),
    dashboard: () => apiCall(
      () => apiClient.get('/access-reviews/dashboard'),
      '/access-reviews/dashboard'
    ),
    update: (id, data) => apiCall(
      () => apiClient.put(`/access-reviews/${id}`, data),
      '/access-reviews/update'
    ),
    sign: (id, data) => apiCall(
      () => apiClient.post(`/access-reviews/${id}/sign`, data),
      '/access-reviews/sign'
    ),
    dormantAccounts: () => apiCall(
      () => apiClient.get('/access-reviews/dormant-accounts'),
      '/access-reviews/dormant-accounts'
    ),
    excessivePrivileges: () => apiCall(
      () => apiClient.get('/access-reviews/excessive-privileges'),
      '/access-reviews/excessive-privileges'
    )
  },

  // ============= SMED SYSTEM =============
  smed: {
    // Templates
    templates: {
      getAll: (params = {}) => apiCall(
        () => apiClient.get('/smed/templates', { params }),
        '/smed/templates'
      ),
      getById: (templateId) => apiCall(
        () => apiClient.get(`/smed/templates/${templateId}`),
        `/smed/templates/${templateId}`
      ),
      create: (data) => apiCall(
        () => apiClient.post('/smed/templates', data),
        '/smed/templates'
      ),
      update: (templateId, data) => apiCall(
        () => apiClient.put(`/smed/templates/${templateId}`, data),
        `/smed/templates/${templateId}`
      ),
      clone: (templateId, data) => apiCall(
        () => apiClient.post(`/smed/templates/${templateId}/clone`, data),
        `/smed/templates/${templateId}/clone`
      ),
      delete: (templateId) => apiCall(
        () => apiClient.delete(`/smed/templates/${templateId}`),
        `/smed/templates/${templateId}`
      ),
      updateRoleTaskList: (templateId, teamKey, data) => apiCall(
        () => apiClient.put(`/smed/templates/${templateId}/roles/${teamKey}`, data),
        `/smed/templates/${templateId}/roles/${teamKey}`
      ),
      removeRoleTaskList: (templateId, teamKey) => apiCall(
        () => apiClient.delete(`/smed/templates/${templateId}/roles/${teamKey}`),
        `/smed/templates/${templateId}/roles/${teamKey}`
      ),
      getRoleTasks: (templateId, teamKey) => apiCall(
        () => apiClient.get(`/smed/templates/${templateId}/roles/${teamKey}/tasks`),
        `/smed/templates/${templateId}/roles/${teamKey}/tasks`
      ),
      getAvailableRoles: () => apiCall(
        () => apiClient.get('/smed/templates/roles/available'),
        '/smed/templates/roles/available'
      )
    },
    
    // Executions
    executions: {
      getAll: (params = {}) => apiCall(
        () => apiClient.get('/smed/executions', { params }),
        '/smed/executions'
      ),
      getById: (executionId) => apiCall(
        () => apiClient.get(`/smed/executions/${executionId}`),
        `/smed/executions/${executionId}`
      ),
      create: (data) => apiCall(
        () => apiClient.post('/smed/executions', data),
        '/smed/executions'
      ),
      updateTeams: (executionId, data) => apiCall(
        () => apiClient.put(`/smed/executions/${executionId}/teams`, data),
        `/smed/executions/${executionId}/teams`
      ),
      start: (executionId) => apiCall(
        () => apiClient.post(`/smed/executions/${executionId}/start`),
        `/smed/executions/${executionId}/start`
      ),
      getTasks: (executionId, params = {}) => apiCall(
        () => apiClient.get(`/smed/executions/${executionId}/tasks`, { params }),
        `/smed/executions/${executionId}/tasks`
      ),
      updateTask: (executionId, taskId, data) => apiCall(
        () => apiClient.put(`/smed/executions/${executionId}/tasks/${taskId}`, data),
        `/smed/executions/${executionId}/tasks/${taskId}`
      ),
      getUserAssigned: (params = {}) => apiCall(
        () => apiClient.get('/smed/executions/user/assigned', { params }),
        '/smed/executions/user/assigned'
      ),
      complete: (executionId, data = {}) => apiCall(
        () => apiClient.post(`/smed/executions/${executionId}/complete`, data),
        `/smed/executions/${executionId}/complete`
      ),
      cancel: (executionId, data) => apiCall(
        () => apiClient.post(`/smed/executions/${executionId}/cancel`, data),
        `/smed/executions/${executionId}/cancel`
      )
    },
  },

  // ============= PREVENTIVE MAINTENANCE =============
  // PM is a kind of check (api.checks); what is PM's own is the tasks the app suggests
  pm: {
    // PM tasks suggested from root causes that keep coming back on a line (MANAGE_CHECKS)
    suggestions: {
      get: () => apiCall(
        () => apiClient.get('/pm/suggestions'),
        '/pm/suggestions'
      ),
      // { lineId, rootCause }: not suggested again for that cause and line
      dismiss: (data) => apiCall(
        () => apiClient.post('/pm/suggestions/dismiss', data),
        '/pm/suggestions/dismiss'
      ),
      // { lineId, rootCause, planId }: a question was added to that PM check from the suggestion
      added: (data) => apiCall(
        () => apiClient.post('/pm/suggestions/added', data),
        '/pm/suggestions/added'
      )
    }
  },


  // ============= SAFETY MANAGEMENT  =============
  safety: {
    // A near miss in two taps: { words, area? } (an area's or a line's id)
    nearMiss: (data) => apiCall(() => apiClient.post('/safety/near-miss', data), '/safety/near-miss'),
    // Incidents
    incidents: {
      getAll: (params = {}) => apiCall(
        () => apiClient.get('/safety/incidents', { params }),
        '/safety/incidents'
      ),
      getById: (id) => apiCall(
        () => apiClient.get(`/safety/incidents/${id}`),
        `/safety/incidents/${id}`
      ),
      create: (data) => apiCall(
        () => apiClient.post('/safety/incidents', data),
        '/safety/incidents'
      ),
      update: (id, data) => apiCall(
        () => apiClient.put(`/safety/incidents/${id}`, data),
        `/safety/incidents/${id}`
      ),
      addInvestigation: (id, data) => apiCall(
        () => apiClient.post(`/safety/incidents/${id}/investigation`, data),
        `/safety/incidents/${id}/investigation`
      ),
      // FIXED: Changed from /actions to /corrective-actions
      addAction: (id, data) => apiCall(
        () => apiClient.post(`/safety/incidents/${id}/corrective-actions`, data),
        `/safety/incidents/${id}/corrective-actions`
      ),
      // FIXED: Changed from /actions to /corrective-actions
      updateAction: (incidentId, actionId, data) => apiCall(
        () => apiClient.put(`/safety/incidents/${incidentId}/corrective-actions/${actionId}`, data),
        `/safety/incidents/${incidentId}/corrective-actions/${actionId}`
      ),
      close: (id) => apiCall(
        () => apiClient.put(`/safety/incidents/${id}/close`),
        `/safety/incidents/${id}/close`
      ),
      delete: (id) => apiCall(
        () => apiClient.delete(`/safety/incidents/${id}`),
        `/safety/incidents/${id}`
      ),
      getPhoto: (id, filename) => apiCall(
        () => apiClient.get(`/safety/incidents/${id}/photos/${filename}`, { 
          responseType: 'blob' 
        }),
        `/safety/incidents/${id}/photos/${filename}`
      ),
      export: (params = {}) => apiCall(
        () => apiClient.get('/safety/incidents/export', { params }),
        '/safety/incidents/export'
      )
    },
    
    // Analytics
    getAnalytics: (params = {}) => apiCall(
      () => apiClient.get('/safety/analytics', { params }),
      '/safety/analytics'
    )
  },

  // ============= ANALYTICS =============
  analytics: {
    // Issue analytics: { startDate, endDate, lineId, stationId, shift }, all optional
    getIssues: (params = {}) => apiCall(
      () => apiClient.get('/analytics/issues', { params }),
      '/analytics/issues'
    ),
    // "Who can fix what": lines and problems with the people who fixed them (VIEW_KNOWLEDGE_REPORT)
    getKnowledgeReport: (params = {}) => apiCall(
      () => apiClient.get('/analytics/issues/knowledge', { params }),
      '/analytics/issues/knowledge'
    ),
    // The issues behind one Pareto bar: the same params plus problem or rootCause
    getIssueList: (params = {}) => apiCall(
      () => apiClient.get('/analytics/issues/list', { params }),
      '/analytics/issues/list'
    )
  },

  // ============= AI CHAT =============
  // The note one shift leaves for the next (Shift Report)
  shiftHandover: {
    get: ({ date, shift }) => apiCall(() => apiClient.get('/shift-handover', { params: { date, shift } }), '/shift-handover'),
    // about: { kind: 'area' | 'line' | 'trade', item } for a note that is not the whole plant's
    save: ({ date, shift, note, about }) => apiCall(() => apiClient.put('/shift-handover', { date, shift, note, ...(about && { about }) }), '/shift-handover'),
    read: id => apiCall(() => apiClient.post(`/shift-handover/${id}/read`), '/shift-handover/read'),
    // The areas, lines and trades a note can be for
    choices: () => apiCall(() => apiClient.get('/shift-handover/choices'), '/shift-handover/choices')
  },

  // Who is absent on a shift (its report): the people due on it, and the tick
  absences: {
    get: ({ date, shift }) => apiCall(() => apiClient.get('/absences', { params: { date, shift } }), '/absences'),
    // absent: true sets the tick (from: "HH:MM" for part of the shift), false takes it back
    // kind (HR on): what kind of absence it was, a key of the plant's list "absence_kinds"
    mark: ({ date, shift, person, absent, from = '', kind }) => apiCall(() => apiClient.put('/absences', { date, shift, person, absent, ...(kind !== undefined && { kind }), ...(from && { from }) }), '/absences')
  },

  ai: {
    // What Merlin remembers about the person signed in, and clearing it
    getMyProfile: () => apiCall(() => apiClient.get('/users/me/merlin-memory'), '/users/me/merlin-memory'),
    clearMyProfile: () => apiCall(() => apiClient.delete('/users/me/merlin-memory'), '/users/me/merlin-memory'),
    chat: (message, { conversationId = null } = {}) => apiCall(
      () => apiClient.post('/ai/chat', { message, conversationId }),
      '/ai/chat'
    ),
    chatStream: (message, { conversationId = null } = {}) =>
      fetch(`${API_BASE_URL}/ai/chat/stream`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, conversationId })
      }),
    getResolutionSuggestions: ({ issueId, lineId }) => apiCall(
      () => apiClient.post('/ai/resolution-suggestions', { issueId, lineId }),
      '/ai/resolution-suggestions'
    ),
    getInsightsSummary: (params = {}) => apiCall(
      () => apiClient.get('/ai/insights/summary', { params }),
      '/ai/insights/summary'
    ),
    getSuggestions: (intent) => apiCall(
      () => apiClient.get(`/ai/suggestions/${intent}`),
      `/ai/suggestions/${intent}`
    ),
    analyze: (data) => apiCall(
      () => apiClient.post('/ai/analyze', data),
      '/ai/analyze'
    ),
    getHealth: () => apiCall(
      () => apiClient.get('/ai/health'),
      '/ai/health'
    ),
    // Merlin Knowledge management (editable system prompt sections)
    knowledge: {
      getAll: () => apiCall(
        () => apiClient.get('/ai/knowledge'),
        '/ai/knowledge'
      ),
      getById: (id) => apiCall(
        () => apiClient.get(`/ai/knowledge/${id}`),
        `/ai/knowledge/${id}`
      ),
      create: (data) => apiCall(
        () => apiClient.post('/ai/knowledge', data),
        '/ai/knowledge'
      ),
      update: (id, data) => apiCall(
        () => apiClient.put(`/ai/knowledge/${id}`, data),
        `/ai/knowledge/${id}`
      ),
      delete: (id) => apiCall(
        () => apiClient.delete(`/ai/knowledge/${id}`),
        `/ai/knowledge/${id}`
      ),
      // Knowledge documents (PDFs processed through RAG pipeline)
      documents: {
        list: () => apiCall(
          () => apiClient.get('/ai/knowledge/documents'),
          '/ai/knowledge/documents'
        ),
        upload: (formData) => apiCall(
          () => apiClient.post(
            '/ai/knowledge/documents',
            formData,
            { headers: { 'Content-Type': 'multipart/form-data' } }
          ),
          '/ai/knowledge/documents'
        ),
        delete: (docId) => apiCall(
          () => apiClient.delete(`/ai/knowledge/documents/${docId}`),
          `/ai/knowledge/documents/${docId}`
        ),
        reprocess: (docId) => apiCall(
          () => apiClient.post(`/ai/knowledge/documents/${docId}/reprocess`),
          `/ai/knowledge/documents/${docId}/reprocess`
        ),
        getStatus: (docId) => apiCall(
          () => apiClient.get(`/ai/knowledge/documents/${docId}/status`),
          `/ai/knowledge/documents/${docId}/status`
        )
      }
    },
    // Conversation persistence
    conversations: {
      list: (params = {}) => apiCall(
        () => apiClient.get('/ai/conversations', { params }),
        '/ai/conversations'
      ),
      create: () => apiCall(
        () => apiClient.post('/ai/conversations'),
        '/ai/conversations'
      ),
      getMessages: (conversationId, params = {}) => apiCall(
        () => apiClient.get(`/ai/conversations/${conversationId}/messages`, { params }),
        `/ai/conversations/${conversationId}/messages`
      ),
      archive: (conversationId) => apiCall(
        () => apiClient.patch(`/ai/conversations/${conversationId}`, { action: 'archive' }),
        `/ai/conversations/${conversationId}`
      ),
      rename: (conversationId, title) => apiCall(
        () => apiClient.patch(`/ai/conversations/${conversationId}`, { title }),
        `/ai/conversations/${conversationId}`
      )
    },
    // Usage tracking (superadmin)
    usage: {
      getSummary: (params = {}) => apiCall(
        () => apiClient.get('/ai/usage', { params }),
        '/ai/usage'
      ),
      getConversationCost: (conversationId) => apiCall(
        () => apiClient.get(`/ai/usage/conversation/${conversationId}`),
        `/ai/usage/conversation/${conversationId}`
      )
    },
    // LLM configuration (admin)
    llmConfig: {
      get: () => apiCall(
        () => apiClient.get('/ai/llm-config'),
        '/ai/llm-config'
      ),
      updateModels: (assignments) => apiCall(
        () => apiClient.put('/ai/llm-config/models', { assignments }),
        '/ai/llm-config/models'
      ),
      updateProvider: (provider, data) => apiCall(
        () => apiClient.put(`/ai/llm-config/provider/${provider}`, data),
        `/ai/llm-config/provider/${provider}`
      ),
      testProvider: (provider, data) => apiCall(
        () => apiClient.post(`/ai/llm-config/provider/${provider}/test`, data),
        `/ai/llm-config/provider/${provider}/test`
      )
    }
  },

  // ============= DIAGNOSTIC TREES =============
  diagnosticTrees: {
    // The trees that fit an issue, with the walks kept on it
    forIssue: (issueId) => apiCall(
      () => apiClient.get(`/diagnostic-trees/for-issue/${issueId}`),
      `/diagnostic-trees/for-issue/${issueId}`
    ),
    // Keep a walk with the issue: { tree, steps: [{ nodeId, answer? }], finished? }
    walk: (issueId, data) => apiCall(
      () => apiClient.post(`/diagnostic-trees/for-issue/${issueId}/walk`, data),
      `/diagnostic-trees/for-issue/${issueId}/walk`
    ),
    // A draft tree from a problem's past fixes: { problemId, lineId? }
    draft: (data) => apiCall(
      () => apiClient.post('/diagnostic-trees/draft', data),
      '/diagnostic-trees/draft'
    ),
    getAll: (params = {}) => apiCall(
      () => apiClient.get('/diagnostic-trees', { params }),
      '/diagnostic-trees'
    ),
    getById: (id) => apiCall(
      () => apiClient.get(`/diagnostic-trees/${id}`),
      `/diagnostic-trees/${id}`
    ),
    create: (data) => apiCall(
      () => apiClient.post('/diagnostic-trees', data),
      '/diagnostic-trees'
    ),
    update: (id, data) => apiCall(
      () => apiClient.put(`/diagnostic-trees/${id}`, data),
      `/diagnostic-trees/${id}`
    ),
    delete: (id) => apiCall(
      () => apiClient.delete(`/diagnostic-trees/${id}`),
      `/diagnostic-trees/${id}`
    ),
    addNode: (id, data) => apiCall(
      () => apiClient.post(`/diagnostic-trees/${id}/nodes`, data),
      `/diagnostic-trees/${id}/nodes`
    ),
    updateNode: (id, nodeId, data) => apiCall(
      () => apiClient.put(`/diagnostic-trees/${id}/nodes/${nodeId}`, data),
      `/diagnostic-trees/${id}/nodes/${nodeId}`
    ),
    deleteNode: (id, nodeId) => apiCall(
      () => apiClient.delete(`/diagnostic-trees/${id}/nodes/${nodeId}`),
      `/diagnostic-trees/${id}/nodes/${nodeId}`
    ),
    reorderNodes: (id, data) => apiCall(
      () => apiClient.put(`/diagnostic-trees/${id}/nodes/reorder`, data),
      `/diagnostic-trees/${id}/nodes/reorder`
    )
  },

  // ============= KAIZEN SYSTEM =============
  kaizen: {
    // Get all kaizen suggestions with filtering and pagination
    getAll: (params = {}) => apiCall(
      () => apiClient.get('/kaizen', { params }),
      '/kaizen'
    ),
    
    // Get single kaizen suggestion by ID
    getById: (id) => apiCall(
      () => apiClient.get(`/kaizen/${id}`),
      `/kaizen/${id}`
    ),
    
    // Create new kaizen suggestion
    create: (data) => apiCall(
      () => apiClient.post('/kaizen', data),
      '/kaizen'
    ),
    
    // Vote on kaizen suggestion (like, love, dislike)
    vote: (id, voteType) => apiCall(
      () => apiClient.post(`/kaizen/${id}/vote`, { voteType }),
      `/kaizen/${id}/vote`
    ),
    
    // What a kaizen that is done saved: { what, amount?, unit? }
    saved: (id, data) => apiCall(() => apiClient.put(`/kaizen/${id}/saved`, data), `/kaizen/${id}/saved`),

    // Update kaizen status (approve, reject, start implementation)
    updateStatus: (id, data) => apiCall(
      () => apiClient.put(`/kaizen/${id}/status`, data),
      `/kaizen/${id}/status`
    ),
    
    // Delete kaizen suggestion
    delete: (id) => apiCall(
      () => apiClient.delete(`/kaizen/${id}`),
      `/kaizen/${id}`
    ),
    
    // Get kaizen statistics and metrics
    getStats: () => apiCall(
      () => apiClient.get('/kaizen/stats'),
      '/kaizen/stats'
    ),
    
    // Get top contributors leaderboard
    getTopContributors: () => apiCall(
      () => apiClient.get('/kaizen/contributors'),
      '/kaizen/contributors'
    )
  },

  // ============= PLANT SETTINGS =============
  plantSettings: {
    // The plant's rules: { rules: [{ key, type, value, default, min?, max?, says }] }
    getRules: () => apiCall(() => apiClient.get('/plant-settings/rules'), '/plant-settings/rules'),
    // { [key]: a whole number within the rule's limits, or true/false }
    saveRules: (rules) => apiCall(() => apiClient.put('/plant-settings/rules', { rules }), '/plant-settings/rules'),
    // Plant-wide settings, including the plant's words for lines, tooling, products and setup sheets
    get: () => apiCall(
      () => apiClient.get('/plant-settings'),
      '/plant-settings'
    ),

    // Save the plant's name, timezone, shifts (each with its key; none for a new one) and default language (MANAGE_PLANT_SETTINGS)
    updatePlant: ({ plantName, timezone, shifts, weekStartsOn, defaultLanguage }) => apiCall(
      () => apiClient.put('/plant-settings/plant', { plantName, timezone, shifts, weekStartsOn, defaultLanguage }),
      '/plant-settings/plant'
    ),

    // Save the plant's words (MANAGE_PLANT_SETTINGS)
    // (aiName: what the plant calls the AI assistant; left out, it stays as it is)
    // names: the plant's own names for 6S and Kaizen: { sixs?, kaizen? }
    updateTerminology: (terminology, terminologyNames, aiName, names) => apiCall(
      () => apiClient.put('/plant-settings/terminology', { terminology, terminologyNames, ...(aiName && { aiName }), ...(names && Object.keys(names).length && { names }) }),
      '/plant-settings/terminology'
    ),

    // Turn modules on or off (MANAGE_PLANT_SETTINGS), e.g. { kaizen: true, pm: false }
    // Plant-wide choices: { anonymousSafetyReports?, activityStats? }
    updateOptions: (options) => apiCall(
      () => apiClient.put('/plant-settings/options', { options }),
      '/plant-settings/options'
    ),
    updateModules: (modules) => apiCall(
      () => apiClient.put('/plant-settings/modules', { modules }),
      '/plant-settings/modules'
    )
  },

  // ============= SIMPLIFIED CHANGEOVER MANAGEMENT =============
  changeovers: {
    // The plant's kinds of changeover, each with what it means and its target time
    kinds: {
      getAll: () => apiCall(
        () => apiClient.get('/changeovers/kinds'),
        '/changeovers/kinds'
      ),
      create: (data) => apiCall(
        () => apiClient.post('/changeovers/kinds', data),
        '/changeovers/kinds'
      ),
      update: (id, data) => apiCall(
        () => apiClient.put(`/changeovers/kinds/${id}`, data),
        `/changeovers/kinds/${id}`
      ),
      delete: (id) => apiCall(
        () => apiClient.delete(`/changeovers/kinds/${id}`),
        `/changeovers/kinds/${id}`
      )
    },

    // Give up a changeover that was started, saying why
    abandon: (changeoverId, reason) => apiCall(
      () => apiClient.post(`/changeovers/${encodeURIComponent(changeoverId)}/abandon`, { reason }),
      `/changeovers/${encodeURIComponent(changeoverId)}/abandon`
    ),

    // Get all changeovers with filtering
    getAll: (params = {}) => apiCall(
      () => apiClient.get('/changeovers', { params }),
      '/changeovers'
    ),
    
    // Get dashboard data
    dashboard: () => apiCall(
      () => apiClient.get('/changeovers/dashboard'),
      '/changeovers/dashboard'
    ),
    

    
    // Get specific changeover
    getById: (changeoverId) => apiCall(
      () => apiClient.get(`/changeovers/${encodeURIComponent(changeoverId)}`),
      `/changeovers/${encodeURIComponent(changeoverId)}`
    ),
    
    // Create new changeover
    create: async (data) => {
      const result = await apiCall(
        () => apiClient.post('/changeovers', data),
        '/changeovers'
      );
      // Trigger dashboard refresh after changeover creation
      window.dispatchEvent(new CustomEvent('dashboardRefreshRequested', {
        detail: { reason: 'changeoverCreated' }
      }));
      return result;
    },
    
    // Start changeover
    start: async (changeoverId, data = {}) => {
      const result = await apiCall(
        () => apiClient.post(`/changeovers/${encodeURIComponent(changeoverId)}/start`, data),
        `/changeovers/${encodeURIComponent(changeoverId)}/start`
      );
      // Trigger dashboard refresh after changeover start
      window.dispatchEvent(new CustomEvent('dashboardRefreshRequested', {
        detail: { reason: 'changeoverStarted', changeoverId }
      }));
      return result;
    },
    
    // Complete changeover
    complete: async (changeoverId, data = {}) => {
      const result = await apiCall(
        () => apiClient.post(`/changeovers/${encodeURIComponent(changeoverId)}/complete`, data),
        `/changeovers/${encodeURIComponent(changeoverId)}/complete`
      );
      // Trigger dashboard refresh after changeover completion
      window.dispatchEvent(new CustomEvent('dashboardRefreshRequested', {
        detail: { reason: 'changeoverCompleted', changeoverId }
      }));
      return result;
    },
    
    // Update changeover
    update: async (changeoverId, data) => {
      const result = await apiCall(
        () => apiClient.put(`/changeovers/${encodeURIComponent(changeoverId)}`, data),
        `/changeovers/${encodeURIComponent(changeoverId)}`
      );
      // Trigger dashboard refresh after changeover update
      window.dispatchEvent(new CustomEvent('dashboardRefreshRequested', {
        detail: { reason: 'changeoverUpdated', changeoverId }
      }));
      return result;
    },
    
    // Cancel/delete changeover (requires electronic signature)
    delete: async (changeoverId, sigFields = {}) => {
      const result = await apiCall(
        () => apiClient.delete(`/changeovers/${encodeURIComponent(changeoverId)}`, { data: sigFields }),
        `/changeovers/${encodeURIComponent(changeoverId)}`
      );
      // Trigger dashboard refresh after changeover deletion
      window.dispatchEvent(new CustomEvent('dashboardRefreshRequested', {
        detail: { reason: 'changeoverCancelled', changeoverId }
      }));
      return result;
    },
    
    // Get active changeovers for a line
    getActiveForLine: (lineId) => apiCall(
      () => apiClient.get(`/changeovers/line/${lineId}/active`),
      `/changeovers/line/${lineId}/active`
    ),

    // Changeover time per week, by tooling change: { days, lineId }
    getTimes: (params = {}) => apiCall(
      () => apiClient.get('/changeovers/analytics/times', { params }),
      '/changeovers/analytics/times'
    ),
    
    // Get line's current tooling
    getLineCurrentTooling: (lineId) => apiCall(
      () => apiClient.get(`/changeovers/lines/${lineId}/current-tooling`),
      `/changeovers/lines/${lineId}/current-tooling`
    )
  },

  // ============= TOOLING MANAGEMENT =============
  toolings: {
    getAll: (params = {}) => apiCall(
      () => apiClient.get('/tooling', { params }),
      '/tooling'
    ),
    getByLine: (lineId) => apiCall(
      () => apiClient.get(`/tooling/line/${lineId}`),
      `/tooling/line/${lineId}`
    ),
    create: (data) => apiCall(
      () => apiClient.post('/tooling', data),
      '/tooling'
    ),
    update: (toolingId, data) => apiCall(
      () => apiClient.put(`/tooling/${toolingId}`, data),
      `/tooling/${toolingId}`
    ),
    delete: (toolingId) => apiCall(
      () => apiClient.delete(`/tooling/${toolingId}`),
      `/tooling/${toolingId}`
    ),
    // Where it sits in the plant's tree says what is installed: put it in a line, or take
    // it out and say where it is (a status of the plant's, a note, the date it is due back)
    install: (toolingId, lineId) => apiCall(
      () => apiClient.post(`/tooling/${toolingId}/install`, { lineId }),
      `/tooling/${toolingId}/install`
    ),
    takeOut: (toolingId, data) => apiCall(
      () => apiClient.post(`/tooling/${toolingId}/take-out`, data),
      `/tooling/${toolingId}/take-out`
    ),
    retire: (toolingId) => apiCall(
      () => apiClient.post(`/tooling/${toolingId}/retire`),
      `/tooling/${toolingId}/retire`
    ),
    bringBack: (toolingId) => apiCall(
      () => apiClient.post(`/tooling/${toolingId}/bring-back`),
      `/tooling/${toolingId}/bring-back`
    ),
    // The plant's words for where a tooling is while it is out
    awayStatuses: {
      getAll: () => apiCall(
        () => apiClient.get('/tooling/away-statuses'),
        '/tooling/away-statuses'
      ),
      create: (data) => apiCall(
        () => apiClient.post('/tooling/away-statuses', data),
        '/tooling/away-statuses'
      ),
      update: (statusId, data) => apiCall(
        () => apiClient.put(`/tooling/away-statuses/${statusId}`, data),
        `/tooling/away-statuses/${statusId}`
      ),
      delete: (statusId) => apiCall(
        () => apiClient.delete(`/tooling/away-statuses/${statusId}`),
        `/tooling/away-statuses/${statusId}`
      )
    }
  },

  // ============= PRODUCT MANAGEMENT =============
  products: {
    // Products from a spreadsheet's rows; check: true answers each row and saves nothing
    importRows: (rows, check = false) => apiCall(
      () => apiClient.post('/products/import', { rows, check }),
      '/products/import'
    ),
    getAll: (params = {}) => apiCall(
      () => apiClient.get('/products', { params }),
      '/products'
    ),
    // The limits the plant's products hold, by name: [{ key, name, unit, products }]
    limits: () => apiCall(() => apiClient.get('/products/limits'), '/products/limits'),
    // A product's own limits: [{ key?, name, unit?, min?, max?, warnMin?, warnMax? }]
    saveLimits: (id, limits) => apiCall(() => apiClient.put(`/products/${id}/limits`, { limits }), `/products/${id}/limits`),
    create: (data) => apiCall(
      () => apiClient.post('/products', data),
      '/products'
    ),
    update: (productId, data) => apiCall(
      () => apiClient.put(`/products/${productId}`, data),
      `/products/${productId}`
    ),
    delete: (productId) => apiCall(
      () => apiClient.delete(`/products/${productId}`),
      `/products/${productId}`
    ),
    // A retired product leaves every list people pick from; what names it keeps it
    retire: (productId) => apiCall(
      () => apiClient.post(`/products/${productId}/retire`),
      `/products/${productId}/retire`
    ),
    bringBack: (productId) => apiCall(
      () => apiClient.post(`/products/${productId}/bring-back`),
      `/products/${productId}/bring-back`
    ),
    // The stages of a product or a tooling: being introduced, or released
    stages: {
      getAll: () => apiCall(
        () => apiClient.get('/products/stages'),
        '/products/stages'
      ),
      create: (data) => apiCall(
        () => apiClient.post('/products/stages', data),
        '/products/stages'
      ),
      update: (stageId, data) => apiCall(
        () => apiClient.put(`/products/stages/${stageId}`, data),
        `/products/stages/${stageId}`
      ),
      delete: (stageId) => apiCall(
        () => apiClient.delete(`/products/stages/${stageId}`),
        `/products/stages/${stageId}`
      )
    },
    // The families products sit in (twelve flavours in one bottle)
    families: {
      getAll: () => apiCall(
        () => apiClient.get('/products/families'),
        '/products/families'
      ),
      create: (data) => apiCall(
        () => apiClient.post('/products/families', data),
        '/products/families'
      ),
      update: (familyId, data) => apiCall(
        () => apiClient.put(`/products/families/${familyId}`, data),
        `/products/families/${familyId}`
      ),
      delete: (familyId) => apiCall(
        () => apiClient.delete(`/products/families/${familyId}`),
        `/products/families/${familyId}`
      )
    }
  },

  // ============= WHAT A PROBLEM BELONGS TO =============
  belongsTo: {
    // What the resolve and defer forms offer for an issue on a line:
    // { stations, toolings, products, others }
    forLine: (lineId, issueId = null) => apiCall(
      () => apiClient.get(`/belongs-to/line/${lineId}`, { params: issueId ? { issueId } : {} }),
      `/belongs-to/line/${lineId}`
    ),
    // The plant's own choices that are not things (the material)
    choices: {
      getAll: () => apiCall(
        () => apiClient.get('/belongs-to/choices'),
        '/belongs-to/choices'
      ),
      create: (data) => apiCall(
        () => apiClient.post('/belongs-to/choices', data),
        '/belongs-to/choices'
      ),
      update: (id, data) => apiCall(
        () => apiClient.put(`/belongs-to/choices/${id}`, data),
        `/belongs-to/choices/${id}`
      ),
      delete: (id) => apiCall(
        () => apiClient.delete(`/belongs-to/choices/${id}`),
        `/belongs-to/choices/${id}`
      )
    }
  },

  // ============= TRADES =============
  trades: {
    // The plant's trades, each with how many people have it
    getAll: () => apiCall(
      () => apiClient.get('/trades'),
      '/trades'
    ),
    create: (data) => apiCall(
      () => apiClient.post('/trades', data),
      '/trades'
    ),
    update: (id, data) => apiCall(
      () => apiClient.put(`/trades/${id}`, data),
      `/trades/${id}`
    ),
    delete: (id) => apiCall(
      () => apiClient.delete(`/trades/${id}`),
      `/trades/${id}`
    )
  },

  // ============= ACTIONS =============
  actions: {
    // which: mine, overdue, passed_up, all, parked, closed; about: { kind, item } for one record's
    list: (which = 'mine', about = null) => apiCall(
      () => apiClient.get('/actions', { params: { list: which, ...(about && { aboutKind: about.kind, aboutItem: about.item }) } }),
      '/actions'
    ),
    counts: () => apiCall(
      () => apiClient.get('/actions/counts'),
      '/actions/counts'
    ),
    // Opening it: the person it was passed up to is seen to have opened it
    get: (id) => apiCall(
      () => apiClient.get(`/actions/${id}`),
      `/actions/${id}`
    ),
    // { what, owner?, due?: { date | occasion }, about?: { kind, item }, note? }
    create: (data) => apiCall(
      () => apiClient.post('/actions', data),
      '/actions'
    ),
    // { what?, owner?, due?: { date | occasion }, reason? }
    change: (id, data) => apiCall(
      () => apiClient.put(`/actions/${id}`, data),
      `/actions/${id}`
    ),
    note: (id, data) => apiCall(() => apiClient.post(`/actions/${id}/notes`, data), `/actions/${id}/notes`),
    done: (id, data = {}) => apiCall(() => apiClient.post(`/actions/${id}/done`, data), `/actions/${id}/done`),
    park: (id, data) => apiCall(() => apiClient.post(`/actions/${id}/park`, data), `/actions/${id}/park`),
    drop: (id, data) => apiCall(() => apiClient.post(`/actions/${id}/drop`, data), `/actions/${id}/drop`),
    passUp: (id, data) => apiCall(() => apiClient.post(`/actions/${id}/pass-up`, data), `/actions/${id}/pass-up`),
    reopen: (id) => apiCall(() => apiClient.post(`/actions/${id}/reopen`), `/actions/${id}/reopen`)
  },

  // ============= THE KINDS OF CALL THE FLOOR CAN SEND =============
  callKinds: {
    // { kinds: [{ _id, name, names, icon, asksFix, countedOnly, builtIn, switchedOffAt, calls }] }
    getAll: () => apiCall(
      () => apiClient.get('/call-kinds'),
      '/call-kinds'
    ),
    // { name, names?, icon?, asksFix?, countedOnly? }
    create: (data) => apiCall(
      () => apiClient.post('/call-kinds', data),
      '/call-kinds'
    ),
    update: (id, data) => apiCall(
      () => apiClient.put(`/call-kinds/${id}`, data),
      `/call-kinds/${id}`
    ),
    // Off: no longer offered on the report form; its calls keep it
    setActive: (id, isActive) => apiCall(
      () => apiClient.put(`/call-kinds/${id}/active`, { isActive }),
      `/call-kinds/${id}/active`
    ),
    remove: (id) => apiCall(
      () => apiClient.delete(`/call-kinds/${id}`),
      `/call-kinds/${id}`
    )
  },

  // ============= THE PLANT'S SET-UP OF THE APP'S FORMS =============
  // ============= CHECKS =============
  // Twelve months of one line: { line, months: [...], total }
  lineYear: (lineId) => apiCall(() => apiClient.get('/analytics/line-year', { params: { lineId } }), '/analytics/line-year'),

  // The plant's numbers, each with its target (the server's services/numberService.js)
  numbers: {
    // { days, numbers: [{ key, says, unit, better, now, value, before, target, meets }] }
    get: (days) => apiCall(() => apiClient.get('/numbers', { params: days ? { days } : {} }), '/numbers'),
    // { [key]: a number, or null for none }
    setTargets: (targets, days) => apiCall(() => apiClient.put('/numbers/targets', { targets }, { params: days ? { days } : {} }), '/numbers/targets')
  },

  // Read-only tokens for the plant's numbers out (the server's routes/out.js)
  out: {
    // { tokens, people, addresses, maxDays }
    tokens: () => apiCall(() => apiClient.get('/out/tokens'), '/out/tokens'),
    // { userId, label?, days }: the answer holds the token, once
    makeToken: (data) => apiCall(() => apiClient.post('/out/tokens', data), '/out/tokens'),
    takeBack: (id) => apiCall(() => apiClient.delete(`/out/tokens/${id}`), `/out/tokens/${id}`)
  },

  // The plant's configuration as one file (the server's services/configFileService.js): the file itself
  // Notes on a line or anything in the tree, with no call (the server's services/thingNoteService.js)
  thingNotes: {
    // { thing } or { line }: { notes }
    list: (params) => apiCall(() => apiClient.get('/thing-notes', { params }), '/thing-notes'),
    add: (thing, words) => apiCall(() => apiClient.post('/thing-notes', { thing, words }), '/thing-notes')
  },
  // Who is signed off on what (the server's services/signOffService.js)
  signOffs: {
    // Who can run what: { shift, rows: [{ kind, item?, key?, name, people, coveredNow }] }
    cover: () => apiCall(() => apiClient.get('/sign-offs/cover'), '/sign-offs/cover'),
    // { person, kind: 'line' | 'skill', item | key, until? }
    give: (data) => apiCall(() => apiClient.post('/sign-offs', data), '/sign-offs'),
    takeBack: (id, why) => apiCall(() => apiClient.put(`/sign-offs/${id}/take-back`, { why }), '/sign-offs/take-back')
  },
  // Shared tablets the plant registered (the server's services/tabletService.js)
  tablets: {
    // { tablets, places }
    list: () => apiCall(() => apiClient.get('/tablets'), '/tablets'),
    // { name, place? }: the answer holds the tablet's token, once
    register: (body) => apiCall(() => apiClient.post('/tablets', body), '/tablets'),
    takeBack: (id) => apiCall(() => apiClient.delete(`/tablets/${id}`), '/tablets'),
    // What a registered tablet's sign-in page shows: { tablet, people: [{ name, badgeNumber, here }] }
    people: (token) => apiCall(() => apiClient.get('/tablets/people', { headers: { 'X-Tablet-Token': token } }), '/tablets/people')
  },
  // Links that sign a wall display in with no keyboard (the server's routes/displayLinks.js)
  displayLinks: {
    // { links, accounts, areas }
    list: () => apiCall(() => apiClient.get('/display-links'), '/display-links'),
    // { userId, label? }: the answer holds the link's token, once
    make: (body) => apiCall(() => apiClient.post('/display-links', body), '/display-links'),
    takeBack: (id) => apiCall(() => apiClient.delete(`/display-links/${id}`), '/display-links'),
    // A display signs in with its link's token (read only from then on)
    signIn: (token) => apiCall(() => apiClient.post('/auth/display', { token }), '/auth/display')
  },
  // About this install (read only): what it uses, where data leaves it, tokens, the last backup
  aboutInstall: () => apiCall(() => apiClient.get('/install/about'), '/install/about'),
  configFile: () => apiClient.get('/config-file').then(res => res.data),
  // A file compared with what the plant has (nothing changes): { from, parts, notes }
  // The starter sets: [{ key, name, names, says, saysNames }], and one as a configuration file
  configFileStarters: () => apiCall(() => apiClient.get('/config-file/starters'), '/config-file/starters'),
  configFileStarter: (key) => apiCall(() => apiClient.get(`/config-file/starters/${key}`), '/config-file/starters'),
  compareConfigFile: (file) => apiCall(() => apiClient.post('/config-file/compare', { file }), '/config-file/compare'),
  // A file brought in, signed: { mode, done, skipped }
  applyConfigFile: (file, mode, signature) => apiCall(() => apiClient.post('/config-file/apply', { file, mode, ...signature }), '/config-file/apply'),

  // The plant's look (the server's services/lookService.js)
  look: {
    // { accent?: '#rrggbb' | '', mode?: 'system' | 'light' | 'dark' }
    save: (look) => apiCall(() => apiClient.put('/plant-settings/look', look), '/plant-settings/look'),
    saveLogo: (file) => apiCall(() => { const form = new FormData(); form.append('logo', file); return apiClient.post('/plant-settings/logo', form); }, '/plant-settings/logo'),
    removeLogo: () => apiCall(() => apiClient.delete('/plant-settings/logo'), '/plant-settings/logo')
  },

  // Views of a page (the server's services/viewService.js)
  views: {
    // { named: [{ _id, name, query }], last, roleDefault }
    forPage: (page) => apiCall(() => apiClient.get('/views', { params: { page } }), '/views'),
    save: (page, name, query) => apiCall(() => apiClient.post('/views', { page, name, query }), '/views'),
    remove: (id) => apiCall(() => apiClient.delete(`/views/${id}`), `/views/${id}`),
    // When one of my views is sent to me: { every: 'day' | 'week' | null, weekday?, hour? }
    schedule: (id, when) => apiCall(() => apiClient.put(`/views/${id}/schedule`, when), `/views/${id}/schedule`),
    // How I left a page
    leave: (page, query) => apiCall(() => apiClient.put('/views/last', { page, query }), '/views/last'),
    // The view a role opens a page on: [{ role: { _id, name }, query }]; query null takes one away
    roleDefaults: (page) => apiCall(() => apiClient.get('/views/roles', { params: { page } }), '/views/roles'),
    setRoleDefault: (page, role, query) => apiCall(() => apiClient.put('/views/roles', { page, role, query }), '/views/roles')
  },

  // What is the signed-in person's to do: { total, calls?, actions, checks?, holds?, notices }
  waiting: () => apiCall(() => apiClient.get('/waiting'), '/waiting'),

  // Who is told (the server's services/tellService.js)
  tell: {
    // What I was told in the app: { notices, unread }
    mine: () => apiCall(() => apiClient.get('/tell/mine'), '/tell/mine'),
    seen: () => apiCall(() => apiClient.post('/tell/mine/seen'), '/tell/mine/seen'),
    // How I am told: { app?, email? }
    choice: (choice) => apiCall(() => apiClient.put('/tell/mine/choice', choice), '/tell/mine/choice'),
    // { rules, events, plantChannels, email }
    rules: () => apiCall(() => apiClient.get('/tell/rules'), '/tell/rules'),
    addRule: (data) => apiCall(() => apiClient.post('/tell/rules', data), '/tell/rules'),
    saveRule: (id, data) => apiCall(() => apiClient.put(`/tell/rules/${id}`, data), `/tell/rules/${id}`),
    removeRule: (id) => apiCall(() => apiClient.delete(`/tell/rules/${id}`), `/tell/rules/${id}`),
    // Who is on call for each trade, this week and next: { weeks, trades, people }
    onCall: () => apiCall(() => apiClient.get('/tell/on-call'), '/tell/on-call'),
    // { trade, week, person } (no person: nobody)
    setOnCall: (data) => apiCall(() => apiClient.put('/tell/on-call', data), '/tell/on-call'),
    // The plant's own channels: [{ name, set, from, fields: [{ field, optional, shows }] }]
    channels: () => apiCall(() => apiClient.get('/tell/channels'), '/tell/channels'),
    // { url } / { url, secret } / { token, chat }; every box empty: the app holds nothing for it
    saveChannel: (name, values) => apiCall(() => apiClient.put(`/tell/channels/${name}`, values), `/tell/channels/${name}`),
    // { ok, why? }
    testChannel: (name) => apiCall(() => apiClient.post(`/tell/channels/${name}/test`), `/tell/channels/${name}/test`),
    // What was sent, newest first; failed: only what failed
    sent: (failed = false) => apiCall(() => apiClient.get('/tell/sent', { params: failed ? { failed: 'true' } : {} }), '/tell/sent')
  },

  checks: {
    // { plans, types }; all: the switched-off ones too (whoever manages checks); kind: only that kind
    plans: (all = false, kind = null) => apiCall(() => apiClient.get('/checks/plans', { params: { ...(all && { all: 'true' }), ...(kind && { kind }) } }), '/checks/plans'),
    // The plant's roles, for saying whose a check is
    roles: () => apiCall(() => apiClient.get('/checks/roles'), '/checks/roles'),
    // How a kind of check went: { weeks, plans, onTime, late, missed, rate }
    trends: (kind, weeks = 12) => apiCall(() => apiClient.get('/checks/trends', { params: { ...(kind && { kind }), weeks } }), '/checks/trends'),
    // { name, kind, place?: a thing's id, fields, secondPerson?, isActive? }
    addPlan: (data) => apiCall(() => apiClient.post('/checks/plans', data), '/checks/plans'),
    savePlan: (id, data) => apiCall(() => apiClient.put(`/checks/plans/${id}`, data), `/checks/plans/${id}`),
    // Start one, or carry on the one that is open for the plan
    start: (planId) => apiCall(() => apiClient.post(`/checks/plans/${planId}/start`), `/checks/plans/${planId}/start`),
    // { state?: 'open' | 'done', kind?, place?, plan?, limit? }
    list: (params = {}) => apiCall(() => apiClient.get('/checks', { params }), '/checks'),
    // notes: what the person adds beside an answer, by field key
    answer: (id, answers, notes = {}) => apiCall(() => apiClient.put(`/checks/${id}/answers`, { answers, ...(Object.keys(notes).length && { notes }) }), `/checks/${id}/answers`),
    get: (id) => apiCall(() => apiClient.get(`/checks/${id}`), `/checks/${id}`),
    // A wrong answer on a check that is done: { field, value, reason }; the original is kept
    correct: (id, data) => apiCall(() => apiClient.post(`/checks/${id}/corrections`, data), `/checks/${id}/corrections`),
    // The gauges (things with a calibration check), each with whether it is overdue: { gauges }
    gauges: () => apiCall(() => apiClient.get('/checks/gauges'), '/checks/gauges'),
    // The gauge an open check used (null for none)
    useGauge: (id, gauge) => apiCall(() => apiClient.put(`/checks/${id}/gauge`, { gauge }), `/checks/${id}/gauge`),
    // Someone starts a step of a checklist: its time runs from here
    startStep: (id, key) => apiCall(() => apiClient.post(`/checks/${id}/steps/${key}/start`), `/checks/${id}/steps/${key}/start`),
    confirm: (id) => apiCall(() => apiClient.post(`/checks/${id}/confirm`), `/checks/${id}/confirm`),
    // A photo for one of its questions: { path }, the answer to give
    photo: (id, file) => apiCall(() => {
      const formData = new FormData();
      formData.append('photo', file);
      return apiClient.post(`/checks/${id}/photos`, formData);
    }, `/checks/${id}/photos`),
    // lateReason: why, where it is finished after its period ended (the server asks with CHECK_LATE)
    // clientKey: the key that lets the server take a finish sent twice for one (utils/outbox.js)
    finish: (id, answers = {}, lateReason, notes = {}, clientKey = null) => apiCall(() => apiClient.post(`/checks/${id}/finish`, { answers, ...(lateReason && { lateReason }), ...(Object.keys(notes).length && { notes }) }, clientKey ? { headers: { 'X-Client-Key': clientKey } } : undefined), `/checks/${id}/finish`),
    // How the scored checks of a kind went (audits): { plans, headings }
    scores: (kind, weeks = 26) => apiCall(() => apiClient.get('/checks/scores', { params: { ...(kind && { kind }), weeks } }), '/checks/scores'),
    // Nobody did it in the period before this one: why
    missed: (planId, reason) => apiCall(() => apiClient.post(`/checks/plans/${planId}/missed`, { reason }), `/checks/plans/${planId}/missed`)
  },

  // ============= THE PLANT'S LISTS =============
  lists: {
    // { lists: [{ key, name, own, meanings, canManage, entries: [{ _id, key, name, names, means, isActive }] }] }
    getAll: () => apiCall(() => apiClient.get('/lists'), '/lists'),
    // A list of the plant's own: { name }
    add: (data) => apiCall(() => apiClient.post('/lists', data), '/lists'),
    rename: (key, data) => apiCall(() => apiClient.put(`/lists/${key}`, data), `/lists/${key}`),
    remove: (key) => apiCall(() => apiClient.delete(`/lists/${key}`), `/lists/${key}`),
    // { name, names?, means? }
    addEntry: (key, data) => apiCall(() => apiClient.post(`/lists/${key}/entries`, data), `/lists/${key}/entries`),
    // { name?, names?, means?, isActive? }
    changeEntry: (key, id, data) => apiCall(() => apiClient.put(`/lists/${key}/entries/${id}`, data), `/lists/${key}/entries/${id}`),
    removeEntry: (key, id) => apiCall(() => apiClient.delete(`/lists/${key}/entries/${id}`), `/lists/${key}/entries/${id}`),
    reorder: (key, order) => apiCall(() => apiClient.put(`/lists/${key}/order`, { order }), `/lists/${key}/order`)
  },

  forms: {
    // { forms: [{ key, builtIn: [{ key, name, canHide, canRequire, hidden, required }], fields }] }
    getAll: () => apiCall(
      () => apiClient.get('/forms'),
      '/forms'
    ),
    // { forms: [{ key, asks: { always, own, yours, needed }, fills: { days, count, seconds } }] }
    usage: () => apiCall(
      () => apiClient.get('/forms/usage'),
      '/forms/usage'
    ),
    // What a "person" field and a "thing" field offer: { people: [{ _id, name }] }, { things: [{ _id, name, names, path }] }
    people: () => apiCall(
      () => apiClient.get('/forms/people'),
      '/forms/people'
    ),
    things: () => apiCall(
      () => apiClient.get('/forms/things'),
      '/forms/things'
    ),
    // { builtIn?: [{ key, hidden, required }], fields?: [...] }: a part left out stays
    save: (form, data) => apiCall(
      () => apiClient.put(`/forms/${form}`, data),
      `/forms/${form}`
    )
  },

  // ============= THE PLANT'S CALENDAR =============
  calendar: {
    // { from, to, entries }: holidays and shutdowns between two days (default: a year from today)
    getAll: (params = {}) => apiCall(
      () => apiClient.get('/calendar', { params }),
      '/calendar'
    ),
    // { crews, areas }: who an entry can be for
    choices: () => apiCall(
      () => apiClient.get('/calendar/choices'),
      '/calendar/choices'
    ),
    // { name, kind: 'holiday' | 'shutdown', from, to?, everyYear?, crews?: [id], areas?: [id], note? }
    create: (data) => apiCall(
      () => apiClient.post('/calendar', data),
      '/calendar'
    ),
    update: (id, data) => apiCall(
      () => apiClient.put(`/calendar/${id}`, data),
      `/calendar/${id}`
    ),
    delete: (id) => apiCall(
      () => apiClient.delete(`/calendar/${id}`),
      `/calendar/${id}`
    )
  },

  // ============= CREWS =============
  crews: {
    // The plant's crews, each with what it works and how many people are in it
    getAll: () => apiCall(
      () => apiClient.get('/crews'),
      '/crews'
    ),
    // { name, names?, shift } for a crew always on one shift, or
    // { name, names?, pattern: { startsOn: 'YYYY-MM-DD', days: [shift key or null] } }
    create: (data) => apiCall(
      () => apiClient.post('/crews', data),
      '/crews'
    ),
    update: (id, data) => apiCall(
      () => apiClient.put(`/crews/${id}`, data),
      `/crews/${id}`
    ),
    delete: (id) => apiCall(
      () => apiClient.delete(`/crews/${id}`),
      `/crews/${id}`
    ),
    // The crews on a shift on a day; with neither, the shift running now and its crews
    on: (date = null, shift = null) => apiCall(
      () => apiClient.get('/crews/on', { params: date ? { date, shift } : {} }),
      '/crews/on'
    )
  },

  // ============= WHAT A LINE IS MAKING =============
  runs: {
    // { run, held, next, past }: now, next and the line's last runs
    forLine: (lineId, params = {}) => apiCall(
      () => apiClient.get(`/runs/line/${lineId}`, { params }),
      `/runs/line/${lineId}`
    ),
    // { lineId, number, productIds, firstPieceReason }: starts now; with planned: true it is what comes next
    start: (data) => apiCall(
      () => apiClient.post('/runs', data),
      '/runs'
    ),
    // { firstPieceReason }: why it starts before the line's first piece is accepted, where asked
    startPlanned: (runId, data = {}) => apiCall(
      () => apiClient.post(`/runs/${runId}/start`, data),
      `/runs/${runId}/start`
    ),
    end: (runId) => apiCall(
      () => apiClient.post(`/runs/${runId}/end`),
      `/runs/${runId}/end`
    ),
    noteLot: (runId, note) => apiCall(
      () => apiClient.post(`/runs/${runId}/lots`, { note }),
      `/runs/${runId}/lots`
    ),
    // { number, productIds, reason }: what it said before is kept
    correct: (runId, data) => apiCall(
      () => apiClient.put(`/runs/${runId}`, data),
      `/runs/${runId}`
    ),
    dropPlanned: (runId) => apiCall(
      () => apiClient.delete(`/runs/${runId}`),
      `/runs/${runId}`
    )
  },

  // ============= PRODUCTION LINE TIMELINE =============
  timeline: {
    getEvents: (params = {}) => apiCall(
      () => apiClient.get('/timeline', { params }),
      '/timeline'
    )
  },

  // ============= RESOLUTION OPTIONS MANAGEMENT =============
  resolution: {
    // Root Causes
    rootCauses: {
      getAll: (params = {}) => apiCall(
        () => apiClient.get('/resolution/root-causes', { params }),
        '/resolution/root-causes'
      ),
      create: (data) => apiCall(
        () => apiClient.post('/resolution/root-causes', data),
        '/resolution/root-causes'
      ),
      update: (id, data) => apiCall(
        () => apiClient.put(`/resolution/root-causes/${id}`, data),
        `/resolution/root-causes/${id}`
      ),
      delete: (id) => apiCall(
        () => apiClient.delete(`/resolution/root-causes/${id}`),
        `/resolution/root-causes/${id}`
      ),
      bulkCreate: (data) => apiCall(
        () => apiClient.post('/resolution/root-causes/bulk', data),
        '/resolution/root-causes/bulk'
      )
    },
    // Actions Taken
    actionsTaken: {
      getAll: (params = {}) => apiCall(
        () => apiClient.get('/resolution/actions-taken', { params }),
        '/resolution/actions-taken'
      ),
      create: (data) => apiCall(
        () => apiClient.post('/resolution/actions-taken', data),
        '/resolution/actions-taken'
      ),
      update: (id, data) => apiCall(
        () => apiClient.put(`/resolution/actions-taken/${id}`, data),
        `/resolution/actions-taken/${id}`
      ),
      delete: (id) => apiCall(
        () => apiClient.delete(`/resolution/actions-taken/${id}`),
        `/resolution/actions-taken/${id}`
      ),
      bulkCreate: (data) => apiCall(
        () => apiClient.post('/resolution/actions-taken/bulk', data),
        '/resolution/actions-taken/bulk'
      )
    }
  },

  // ============= LONG-TERM REASONS =============
  longTermReasons: {
    // Get all long-term reasons
    getAll: (params = {}) => apiCall(
      () => apiClient.get('/long-term-reasons', { params }),
      '/long-term-reasons'
    ),
    
    // Create new reason
    create: (data) => apiCall(
      () => apiClient.post('/long-term-reasons', data),
      '/long-term-reasons'
    ),
    
    // Update reason
    update: (id, data) => apiCall(
      () => apiClient.put(`/long-term-reasons/${id}`, data),
      `/long-term-reasons/${id}`
    ),
    
    // Delete reason
    delete: (id) => apiCall(
      () => apiClient.delete(`/long-term-reasons/${id}`),
      `/long-term-reasons/${id}`
    ),
    
    // Bulk create reasons
    bulkCreate: (data) => apiCall(
      () => apiClient.post('/long-term-reasons/bulk', data),
      '/long-term-reasons/bulk'
    )
  },

  // ============= PROBLEM MANAGEMENT =============
  // HR and leave (server: routes/hr.js)
  hr: {
    me: () => apiCall(() => apiClient.get('/hr/me'), '/hr/me'),
    person: (id) => apiCall(() => apiClient.get(`/hr/people/${id}`), `/hr/people/${id}`),
    correct: (id, data) => apiCall(() => apiClient.post(`/hr/people/${id}/corrections`, data), `/hr/people/${id}/corrections`),
    setGroup: (id, group) => apiCall(() => apiClient.put(`/hr/people/${id}/group`, { group }), `/hr/people/${id}/group`),
    setHired: (id, hiredOn) => apiCall(() => apiClient.put(`/hr/people/${id}/hired`, { hiredOn }), `/hr/people/${id}/hired`),
    openings: (rows, check = false) => apiCall(() => apiClient.post('/hr/openings', { rows, check }), '/hr/openings'),
    settings: () => apiCall(() => apiClient.get('/hr/settings'), '/hr/settings'),
    saveSettings: (data) => apiCall(() => apiClient.put('/hr/settings', data), '/hr/settings'),
    rules: () => apiCall(() => apiClient.get('/hr/earning-rules'), '/hr/earning-rules'),
    addRule: (data) => apiCall(() => apiClient.post('/hr/earning-rules', data), '/hr/earning-rules'),
    saveRule: (id, data) => apiCall(() => apiClient.put(`/hr/earning-rules/${id}`, data), `/hr/earning-rules/${id}`),
    earnNow: () => apiCall(() => apiClient.post('/hr/earning/run'), '/hr/earning/run'),
    // Time off
    leave: () => apiCall(() => apiClient.get('/hr/leave'), '/hr/leave'),
    preview: (data) => apiCall(() => apiClient.post('/hr/leave/preview', data), '/hr/leave/preview'),
    ask: (data) => apiCall(() => apiClient.post('/hr/leave', data), '/hr/leave'),
    answer: (id, data) => apiCall(() => apiClient.post(`/hr/leave/${id}/answer`, data), `/hr/leave/${id}/answer`),
    cancel: (id, why) => apiCall(() => apiClient.post(`/hr/leave/${id}/cancel`, { why }), `/hr/leave/${id}/cancel`),
    // Records, points, payroll, who is off, shutdowns
    recordFields: () => apiCall(() => apiClient.get('/hr/record-fields'), '/hr/record-fields'),
    saveRecordFields: (fields) => apiCall(() => apiClient.put('/hr/record-fields', { fields }), '/hr/record-fields'),
    record: (id) => apiCall(() => apiClient.get(`/hr/people/${id}/record`), `/hr/people/${id}/record`),
    saveRecord: (id, answers) => apiCall(() => apiClient.put(`/hr/people/${id}/record`, { answers }), `/hr/people/${id}/record`),
    myPoints: () => apiCall(() => apiClient.get('/hr/points/me'), '/hr/points/me'),
    points: (id) => apiCall(() => apiClient.get(`/hr/people/${id}/points`), `/hr/people/${id}/points`),
    takeBackPoint: (id, why) => apiCall(() => apiClient.post(`/hr/points/${id}/take-back`, { why }), `/hr/points/${id}/take-back`),
    payroll: (day) => apiCall(() => apiClient.get('/hr/payroll', { params: { day } }), '/hr/payroll'),
    closePayroll: (day) => apiCall(() => apiClient.post('/hr/payroll/close', { day }), '/hr/payroll/close'),
    off: (from, to) => apiCall(() => apiClient.get('/hr/off', { params: { from, to } }), '/hr/off'),
    byMonth: (months = 12) => apiCall(() => apiClient.get('/hr/absence-by-month', { params: { months } }), '/hr/absence-by-month'),
    bookShutdown: (id, data) => apiCall(() => apiClient.post(`/hr/shutdowns/${id}/book`, data), `/hr/shutdowns/${id}/book`)
  },

  // Launches (server: routes/launches.js, services/launchService.js)
  launches: {
    list: (params = {}) => apiCall(() => apiClient.get('/launches', { params }), '/launches'),
    get: (id) => apiCall(() => apiClient.get(`/launches/${id}`), `/launches/${id}`),
    open: (data) => apiCall(() => apiClient.post('/launches', data), '/launches'),
    change: (id, data) => apiCall(() => apiClient.put(`/launches/${id}`, data), `/launches/${id}`),
    // A readiness line: { done?, link?, says? }; with no line id, a new one
    line: (id, stage, line, data) => apiCall(() => apiClient.put(`/launches/${id}/stages/${stage}/lines${line ? `/${line}` : ''}`, data), `/launches/${id}/stages/${stage}/lines`),
    sign: (id, stage, data) => apiCall(() => apiClient.post(`/launches/${id}/stages/${stage}/sign`, data), `/launches/${id}/stages/${stage}/sign`),
    again: (id, stage) => apiCall(() => apiClient.post(`/launches/${id}/stages/${stage}/again`), `/launches/${id}/stages/${stage}/again`),
    comment: (id, says) => apiCall(() => apiClient.post(`/launches/${id}/comments`, { says }), `/launches/${id}/comments`),
    learned: (id, run, says) => apiCall(() => apiClient.post(`/launches/${id}/learned`, { run, says }), `/launches/${id}/learned`)
  },

  // Problem-solving records (server: routes/problemSolving.js, services/problemCaseService.js)
  problemSolving: {
    // { state: 'open'|'closed'|'all', mine?: true }: { records }
    list: (params = {}) => apiCall(() => apiClient.get('/problem-solving', { params }), '/problem-solving'),
    // { offered, count, times, days, open }
    offer: (problem, line) => apiCall(() => apiClient.get('/problem-solving/offer', { params: { problem, ...(line && { line }) } }), '/problem-solving/offer'),
    get: (id) => apiCall(() => apiClient.get(`/problem-solving/${id}`), `/problem-solving/${id}`),
    open: (data) => apiCall(() => apiClient.post('/problem-solving', data), '/problem-solving'),
    change: (id, data) => apiCall(() => apiClient.put(`/problem-solving/${id}`, data), `/problem-solving/${id}`),
    close: (id, note) => apiCall(() => apiClient.post(`/problem-solving/${id}/close`, { note }), `/problem-solving/${id}/close`)
  },

  problems: {
    // Problems reported as "something else" that are not in the list yet (MANAGE_PROBLEMS):
    // { reports: [{ _id, words, line, status, reportedAt, reportedBy, photos }] }
    unlisted: () => apiCall(
      () => apiClient.get('/problems/unlisted'),
      '/problems/unlisted'
    ),
    // Make one a problem: { problemId } for one in the list, or { problemName } for a new one
    nameUnlisted: (issueId, data) => apiCall(
      () => apiClient.post(`/problems/unlisted/${issueId}/name`, data),
      `/problems/unlisted/${issueId}/name`
    ),
    getAll: () => apiCall(
      () => apiClient.get('/problems'),
      '/problems'
    ),
    create: (data) => apiCall(
      () => apiClient.post('/problems', data),
      '/problems'
    ),
    update: (problemId, data) => apiCall(
      () => apiClient.put(`/problems/${problemId}`, data),
      `/problems/${problemId}`
    ),
    delete: (problemId) => apiCall(
      () => apiClient.delete(`/problems/${problemId}`),
      `/problems/${problemId}`
    ),
    bulkCreate: (data) => apiCall(
      () => apiClient.post('/problems/bulk', data),
      '/problems/bulk'
    )
  },

  // ============= QUALITY MANAGEMENT =============
  quality: {
    // Holds with product sorted or reworked, waiting to be checked again: { issues }
    // One hold's whole record, by its id or its issue's: { issue }
    hold: id => apiCall(() => apiClient.get(`/quality/issues/${id}`), '/quality/issues/:id'),
    toCheckAgain: () => apiCall(() => apiClient.get('/quality/issues/to-check-again'), '/quality/issues/to-check-again'),
    // A step checked again: { good, bad, badStatus? }
    recheck: (holdId, stepId, data) => apiCall(() => apiClient.put(`/quality/holds/${holdId}/rechecks/${stepId}`, data), '/quality/holds/rechecks'),
    // A hold that comes from no issue: { title, source, location, estimatedQuantity?, holdTagNumber?, line?, productNames? }
    placeHold: (data) => apiCall(
      () => apiClient.post('/quality/holds', data),
      '/quality/holds'
    ),

    // Dashboard summary
    getDashboard: () => apiCall(
      () => apiClient.get('/quality/dashboard'),
      '/quality/dashboard'
    ),
    
    // Issues needing follow-up (incomplete hold info)
    getIssuesNeedingFollowup: () => apiCall(
      () => apiClient.get('/quality/issues/needs-followup'),
      '/quality/issues/needs-followup'
    ),
    
    // Issues not on hold (with reason)
    getIssuesNotOnHold: () => apiCall(
      () => apiClient.get('/quality/issues/not-on-hold'),
      '/quality/issues/not-on-hold'
    ),
    
    // Issues pending disposition
    getIssuesPendingDisposition: () => apiCall(
      () => apiClient.get('/quality/issues/pending-disposition'),
      '/quality/issues/pending-disposition'
    ),
    
    // Get detailed quality hold info for an issue
    getIssueQualityHold: (issueId) => apiCall(
      () => apiClient.get(`/quality/issues/${issueId}`),
      `/quality/issues/${issueId}`
    ),
    
    // Disposition a quality hold
    dispositionHold: (issueId, data) => apiCall(
      () => apiClient.put(`/quality/issues/${issueId}/disposition`, data),
      `/quality/issues/${issueId}/disposition`
    ),
    
    // Update quality hold info on a line issue
    updateQualityHold: (lineId, issueId, data) => apiCall(
      () => apiClient.put(`/lines/${lineId}/issues/${issueId}/quality-hold`, data),
      `/lines/${lineId}/issues/${issueId}/quality-hold`
    ),
    
    // Get toolings with products for quality hold modal
    getToolingsWithProducts: (lineId) => apiCall(
      () => apiClient.get(`/lines/${lineId}/tooling-with-products`),
      `/lines/${lineId}/tooling-with-products`
    ),
    
    // Get products with active quality issues for a specific problem (for duplicate prevention)
    getActiveQualityIssues: (lineId, description, toolingId = null) => apiCall(
      () => apiClient.get(`/lines/${lineId}/active-quality-issues`, {
        params: { description, toolingId }
      }),
      `/lines/${lineId}/active-quality-issues`
    ),
    
    // Analytics
    getAnalytics: (params = {}) => apiCall(
      () => apiClient.get('/quality/analytics', { params }),
      '/quality/analytics'
    ),
    
    // Recent dispositions
    getRecentDispositions: (params = {}) => apiCall(
      () => apiClient.get('/quality/analytics/recent-dispositions', { params }),
      '/quality/analytics/recent-dispositions'
    )
  },

  // ============= PURCHASE REQUESTS =============
  // Purchase requests (server: routes/purchaseRequest.js, services/purchaseService.js)
  purchaseRequests: {
    // { view: 'mine'|'toApprove'|'toOrder'|'ordered'|'all' } or { issue }: { requests }
    list: (params = {}) => apiCall(() => apiClient.get('/purchase-requests', { params }), '/purchase-requests'),
    get: (id) => apiCall(() => apiClient.get(`/purchase-requests/${id}`), `/purchase-requests/${id}`),
    // { kind: 'items'|'service', items | service, why?, urgency?, for?, issue?, bought? }
    ask: (data) => apiCall(() => apiClient.post('/purchase-requests', data), '/purchase-requests'),
    approve: (id) => apiCall(() => apiClient.put(`/purchase-requests/${id}/approve`), `/purchase-requests/${id}/approve`),
    refuse: (id, why) => apiCall(() => apiClient.put(`/purchase-requests/${id}/refuse`, { why }), `/purchase-requests/${id}/refuse`),
    // { vendor?, number?, due? }
    order: (id, data) => apiCall(() => apiClient.put(`/purchase-requests/${id}/order`, data), `/purchase-requests/${id}/order`),
    // { where?, note? }
    receive: (id, data) => apiCall(() => apiClient.put(`/purchase-requests/${id}/receive`, data), `/purchase-requests/${id}/receive`),
    cancel: (id, why) => apiCall(() => apiClient.put(`/purchase-requests/${id}/cancel`, { why }), `/purchase-requests/${id}/cancel`)
  },

  // ============= HELP ARTICLES =============
  help: {
    // Public methods (all authenticated users)
    search: (query, limit = 10) => apiCall(
      () => apiClient.get('/help/search', { params: { q: query, limit } }),
      '/help/search'
    ),
    
    getCategories: () => apiCall(
      () => apiClient.get('/help/categories'),
      '/help/categories'
    ),
    
    getArticles: (category = null) => apiCall(
      () => apiClient.get('/help/articles', { params: category ? { category } : {} }),
      '/help/articles'
    ),
    
    getBySlug: (slug) => apiCall(
      () => apiClient.get(`/help/articles/${slug}`),
      `/help/articles/${slug}`
    ),
    
    getForPage: (pageRoute) => apiCall(
      () => apiClient.get(`/help/page${pageRoute}`),
      `/help/page${pageRoute}`
    ),

    // The stops of the first-use tour for the person signed in
    getTour: () => apiCall(
      () => apiClient.get('/help/tour'),
      '/help/tour'
    ),

    // Admin methods
    admin: {
      getAll: (params = {}) => apiCall(
        () => apiClient.get('/help/admin/articles', { params }),
        '/help/admin/articles'
      ),
      
      getById: (id) => apiCall(
        () => apiClient.get(`/help/admin/articles/${id}`),
        `/help/admin/articles/${id}`
      ),
      
      create: (data) => apiCall(
        () => apiClient.post('/help/admin/articles', data),
        '/help/admin/articles'
      ),
      
      update: (id, data) => apiCall(
        () => apiClient.put(`/help/admin/articles/${id}`, data),
        `/help/admin/articles/${id}`
      ),
      
      delete: (id) => apiCall(
        () => apiClient.delete(`/help/admin/articles/${id}`),
        `/help/admin/articles/${id}`
      ),

      // The app's own version of a built-in article again, in place of the plant's changes
      reset: (id) => apiCall(
        () => apiClient.post(`/help/admin/articles/${id}/reset`),
        `/help/admin/articles/${id}/reset`
      ),
      
      uploadScreenshot: (articleId, formData) => apiCall(
        () => apiClient.post(`/help/admin/articles/${articleId}/screenshot`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' }
        }),
        `/help/admin/articles/${articleId}/screenshot`
      ),
      
      deleteScreenshot: (cloudinaryId) => apiCall(
        () => apiClient.delete(`/help/admin/screenshot/${encodeURIComponent(cloudinaryId)}`),
        `/help/admin/screenshot/${encodeURIComponent(cloudinaryId)}`
      ),
      
      reorder: (category, articleIds) => apiCall(
        () => apiClient.put('/help/admin/articles/reorder', { category, articleIds }),
        '/help/admin/articles/reorder'
      )
    }
  },

  // ============= TRAINING MANAGEMENT =============
  training: {
    // Get all trainings (with filters)
    getAll: (params = {}) => apiCall(
      () => apiClient.get('/training', { params }),
      '/training'
    ),

    // Get trainings for dropdown (lightweight: _id, title, category only)
    getForDropdown: () => apiCall(
      () => apiClient.get('/training/for-dropdown'),
      '/training/for-dropdown'
    ),

    // Get single training by ID
    getById: (id, includeAnswers = false) => apiCall(
      () => apiClient.get(`/training/${id}`, { params: { includeAnswers } }),
      `/training/${id}`
    ),
    
    // Create new training
    create: (formData) => apiCall(
      () => apiClient.post('/training', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      }),
      '/training'
    ),
    
    // Update training
    update: (id, formData) => apiCall(
      () => apiClient.put(`/training/${id}`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      }),
      `/training/${id}`
    ),
    
    // Publish/unpublish training
    publish: (id, publish = true) => apiCall(
      () => apiClient.put(`/training/${id}/publish`, { publish }),
      `/training/${id}/publish`
    ),
    
    // Delete training
    delete: (id) => apiCall(
      () => apiClient.delete(`/training/${id}`),
      `/training/${id}`
    ),
    
    // Get available frequency options
    getFrequencies: () => apiCall(
      () => apiClient.get('/training/frequencies'),
      '/training/frequencies'
    ),
    
    // ============= ASSIGNMENTS =============
    assignments: {
      // Get current user's assignments
      getMy: (params = {}) => apiCall(
        () => apiClient.get('/training/assignments/my', { params }),
        '/training/assignments/my'
      ),
      
      // Get current user's assignment stats
      getMyStats: () => apiCall(
        () => apiClient.get('/training/assignments/stats'),
        '/training/assignments/stats'
      ),
      
      // Create assignments (assign training to users) - supports recurring
      create: (data) => apiCall(
        () => apiClient.post('/training/assignments', data),
        '/training/assignments'
      ),
      
      // Get single assignment details
      getById: (id) => apiCall(
        () => apiClient.get(`/training/assignments/${id}`),
        `/training/assignments/${id}`
      ),
      
      // Update progress (mark content viewed)
      updateProgress: (id, data) => apiCall(
        () => apiClient.put(`/training/assignments/${id}/progress`, data),
        `/training/assignments/${id}/progress`
      ),
      
      // Update recurrence settings for an assignment
      updateRecurrence: (id, data) => apiCall(
        () => apiClient.put(`/training/assignments/${id}/recurrence`, data),
        `/training/assignments/${id}/recurrence`
      ),

      // Waive (cancel) an assignment
      waive: (id, data) => apiCall(
        () => apiClient.put(`/training/assignments/${id}/waive`, data),
        `/training/assignments/${id}/waive`
      )
    },
    
    // ============= QUIZ =============
    quiz: {
      // Start quiz attempt
      start: (assignmentId) => apiCall(
        () => apiClient.post(`/training/assignments/${assignmentId}/quiz/start`),
        `/training/assignments/${assignmentId}/quiz/start`
      ),
      
      // Submit quiz answer
      submitAnswer: (assignmentId, data) => apiCall(
        () => apiClient.post(`/training/assignments/${assignmentId}/quiz/submit`, data),
        `/training/assignments/${assignmentId}/quiz/submit`
      ),
      
      // Complete quiz attempt
      complete: (assignmentId, attemptId) => apiCall(
        () => apiClient.post(`/training/assignments/${assignmentId}/quiz/complete`, { attemptId }),
        `/training/assignments/${assignmentId}/quiz/complete`
      ),

      // Review a pending explanation/practical response (manager only)
      review: (assignmentId, data) => apiCall(
        () => apiClient.put(`/training/assignments/${assignmentId}/quiz/review`, data),
        `/training/assignments/${assignmentId}/quiz/review`
      )
    },
    
    // ============= REPORTS =============
    reports: {
      // Get overview statistics
      getOverview: () => apiCall(
        () => apiClient.get('/training/reports/overview'),
        '/training/reports/overview'
      ),
      
      // Get stats for specific training
      getByTraining: (id) => apiCall(
        () => apiClient.get(`/training/reports/by-training/${id}`),
        `/training/reports/by-training/${id}`
      ),
      
      // Get users the manager can view training history for
      getViewableUsers: () => apiCall(
        () => apiClient.get('/training/reports/viewable-users'),
        '/training/reports/viewable-users'
      ),
      
      // Get viewable users assigned to a specific training (for filtering)
      getUsersByTraining: (trainingId) => apiCall(
        () => apiClient.get(`/training/reports/users-by-training/${trainingId}`),
        `/training/reports/users-by-training/${trainingId}`
      ),
      
      // Get aggregated team compliance summary (server-calculated)
      getTeamSummary: () => apiCall(
        () => apiClient.get('/training/reports/team-summary'),
        '/training/reports/team-summary'
      ),
      
      // Get real-time training stats for all trainings (for Training Overview table)
      getTrainingStats: () => apiCall(
        () => apiClient.get('/training/reports/training-stats'),
        '/training/reports/training-stats'
      ),
      
      // Get complete training history for a user
      getUserHistory: (userId) => apiCall(
        () => apiClient.get(`/training/reports/user/${userId}/history`),
        `/training/reports/user/${userId}/history`
      ),
      
      // Get all quiz attempts for a user (paginated)
      getUserAttempts: (userId, params = {}) => apiCall(
        () => apiClient.get(`/training/reports/user/${userId}/attempts`, { params }),
        `/training/reports/user/${userId}/attempts`
      ),
      
      // Get detailed quiz attempt with question-level responses (for managers)
      getAttemptDetails: (userId, attemptId) => apiCall(
        () => apiClient.get(`/training/reports/user/${userId}/attempt/${attemptId}/details`),
        `/training/reports/user/${userId}/attempt/${attemptId}/details`
      )
    },
    
    // ============= SCHEDULER (Admin) =============
    scheduler: {
      // Get scheduler status
      getStatus: () => apiCall(
        () => apiClient.get('/training/scheduler/status'),
        '/training/scheduler/status'
      ),
      
      // Manually trigger recurrence check
      triggerRecurrenceCheck: () => apiCall(
        () => apiClient.post('/training/scheduler/trigger-recurrence-check'),
        '/training/scheduler/trigger-recurrence-check'
      ),
      
      // Get assignments pending recurrence reset
      getPendingResets: () => apiCall(
        () => apiClient.get('/training/scheduler/pending-resets'),
        '/training/scheduler/pending-resets'
      )
    },

    // ============= ROLE TRAINING CONFIGS =============
    roleConfigs: {
      getAll: (params = {}) => apiCall(
        () => apiClient.get('/training/role-configs', { params }),
        '/training/role-configs'
      ),
      getById: (id) => apiCall(
        () => apiClient.get(`/training/role-configs/${id}`),
        `/training/role-configs/${id}`
      ),
      create: (data) => apiCall(
        () => apiClient.post('/training/role-configs', data),
        '/training/role-configs'
      ),
      update: (id, data) => apiCall(
        () => apiClient.put(`/training/role-configs/${id}`, data),
        `/training/role-configs/${id}`
      ),
      delete: (id) => apiCall(
        () => apiClient.delete(`/training/role-configs/${id}`),
        `/training/role-configs/${id}`
      )
    },

    // ============= ONBOARDING TEMPLATES =============
    onboardingTemplates: {
      getAll: (params = {}) => apiCall(
        () => apiClient.get('/training/onboarding-templates', { params }),
        '/training/onboarding-templates'
      ),
      getById: (id) => apiCall(
        () => apiClient.get(`/training/onboarding-templates/${id}`),
        `/training/onboarding-templates/${id}`
      ),
      create: (data) => apiCall(
        () => apiClient.post('/training/onboarding-templates', data),
        '/training/onboarding-templates'
      ),
      update: (id, data) => apiCall(
        () => apiClient.put(`/training/onboarding-templates/${id}`, data),
        `/training/onboarding-templates/${id}`
      ),
      delete: (id) => apiCall(
        () => apiClient.delete(`/training/onboarding-templates/${id}`),
        `/training/onboarding-templates/${id}`
      )
    }
  },

  // ============= USER ACTIVITY TRACKING =============
  activity: {
    // Send heartbeat (called every 5 seconds while app is active)
    heartbeat: () => apiCall(
      () => apiClient.post('/activity/heartbeat'),
      '/activity/heartbeat'
    ),
    
    // End session (called on logout or app going to background)
    endSession: () => apiCall(
      () => apiClient.post('/activity/end-session'),
      '/activity/end-session'
    ),
    
    // Get current user's activity stats
    getMyStats: (params = {}) => apiCall(
      () => apiClient.get('/activity/my-stats', { params }),
      '/activity/my-stats'
    ),
    
    // Admin endpoints (MANAGE_USERS only)
    admin: {
      // Get overall activity summary for all users
      getSummary: (params = {}) => apiCall(
        () => apiClient.get('/activity/admin/summary', { params }),
        '/activity/admin/summary'
      ),
      
      // Get detailed activity for a specific user
      getUserActivity: (userId, params = {}) => apiCall(
        () => apiClient.get(`/activity/admin/user/${userId}`, { params }),
        `/activity/admin/user/${userId}`
      ),
      
      // Get list of inactive users
      getInactiveUsers: (days = 7) => apiCall(
        () => apiClient.get('/activity/admin/inactive', { params: { days } }),
        '/activity/admin/inactive'
      ),
      
      // Manually trigger aggregation (for testing)
      triggerAggregation: (dateString) => apiCall(
        () => apiClient.post('/activity/admin/aggregate', { dateString }),
        '/activity/admin/aggregate'
      )
    }
  },

  // ============= THE CLAUDE CONNECTOR (MCP) =============
  connector: {
    // Who a token can be made for (MANAGE_CONNECTOR_TOKENS)
    people: () => apiCall(
      () => apiClient.get('/connector/people'),
      '/connector/people'
    ),
    tokens: {
      list: () => apiCall(
        () => apiClient.get('/connector/tokens'),
        '/connector/tokens'
      ),
      // The answer carries the token, this once only
      create: ({ userId, label }) => apiCall(
        () => apiClient.post('/connector/tokens', { userId, label }),
        '/connector/tokens'
      ),
      revoke: (id) => apiCall(
        () => apiClient.delete(`/connector/tokens/${id}`),
        `/connector/tokens/${id}`
      )
    }
  },

  // ============= PLC MONITORING =============
  plc: {
    // ============= GATEWAYS =============
    gateways: {
      // Get all gateways with signal counts
      getAll: () => apiCall(
        () => apiClient.get('/plc/gateways'),
        '/plc/gateways'
      ),
      
      // Get gateways for dropdown (lightweight)
      getForDropdown: () => apiCall(
        () => apiClient.get('/plc/gateways/for-dropdown'),
        '/plc/gateways/for-dropdown'
      ),
      
      // Get gateway statistics
      getStats: () => apiCall(
        () => apiClient.get('/plc/gateways/stats'),
        '/plc/gateways/stats'
      ),
      
      // Get single gateway by ID
      getById: (gatewayId) => apiCall(
        () => apiClient.get(`/plc/gateways/${gatewayId}`),
        `/plc/gateways/${gatewayId}`
      ),
      
      // Create new gateway
      create: (data) => apiCall(
        () => apiClient.post('/plc/gateways', data),
        '/plc/gateways'
      ),
      
      // Update gateway
      update: (gatewayId, data) => apiCall(
        () => apiClient.put(`/plc/gateways/${gatewayId}`, data),
        `/plc/gateways/${gatewayId}`
      ),
      
      // Delete gateway
      delete: (gatewayId, deleteSignals = false) => apiCall(
        () => apiClient.delete(`/plc/gateways/${gatewayId}`, {
          params: deleteSignals ? { deleteSignals: 'true' } : {}
        }),
        `/plc/gateways/${gatewayId}`
      ),
      
      // Generate authentication token for gateway service
      generateToken: (gatewayId) => apiCall(
        () => apiClient.post(`/plc/gateways/${gatewayId}/generate-token`),
        `/plc/gateways/${gatewayId}/generate-token`
      )
    },
    
    // ============= SIGNALS =============
    signals: {
      // Get all signals with optional filtering
      getAll: (params = {}) => apiCall(
        () => apiClient.get('/plc/signals', { params }),
        '/plc/signals'
      ),
      
      // Get signal groups
      getGroups: () => apiCall(
        () => apiClient.get('/plc/signals/groups'),
        '/plc/signals/groups'
      ),
      
      // Get single signal by ID
      getById: (signalId) => apiCall(
        () => apiClient.get(`/plc/signals/${signalId}`),
        `/plc/signals/${signalId}`
      ),
      
      // Create new signal
      create: (data) => apiCall(
        () => apiClient.post('/plc/signals', data),
        '/plc/signals'
      ),
      
      // Update signal
      update: (signalId, data) => apiCall(
        () => apiClient.put(`/plc/signals/${signalId}`, data),
        `/plc/signals/${signalId}`
      ),
      
      // Assign lines to signal
      assignLines: (signalId, lineIds) => apiCall(
        () => apiClient.put(`/plc/signals/${signalId}/lines`, { lineIds }),
        `/plc/signals/${signalId}/lines`
      ),
      
      // Delete signal
      delete: (signalId) => apiCall(
        () => apiClient.delete(`/plc/signals/${signalId}`),
        `/plc/signals/${signalId}`
      ),
      
      // Get signals for a specific line
      getByLine: (lineId) => apiCall(
        () => apiClient.get(`/plc/lines/${lineId}/signals`),
        `/plc/lines/${lineId}/signals`
      )
    },
    
    // ============= SIGNAL HISTORY =============
    history: {
      // Get signal history with time range filtering
      get: (signalId, params = {}) => apiCall(
        () => apiClient.get(`/plc/signals/${signalId}/history`, { params }),
        `/plc/signals/${signalId}/history`
      ),
      
      // Get signal statistics
      getStats: (signalId, from, to) => apiCall(
        () => apiClient.get(`/plc/signals/${signalId}/history/stats`, {
          params: { from, to }
        }),
        `/plc/signals/${signalId}/history/stats`
      ),
      
      // Get chart data (downsampled for visualization)
      getChartData: (signalId, from, to, buckets = 100) => apiCall(
        () => apiClient.get(`/plc/signals/${signalId}/history/chart`, {
          params: { from, to, buckets }
        }),
        `/plc/signals/${signalId}/history/chart`
      )
    },
    
    // ============= STORAGE =============
    storage: {
      // Get storage statistics
      getStats: () => apiCall(
        () => apiClient.get('/plc/storage/stats'),
        '/plc/storage/stats'
      )
    }
  },

  // ============= ASSET TYPES =============
  assetTypes: {
    getAll: (params = {}) => apiCall(
      () => apiClient.get('/asset-types', { params }),
      '/asset-types'
    ),
    getById: (id) => apiCall(
      () => apiClient.get(`/asset-types/${id}`),
      `/asset-types/${id}`
    ),
    create: (data) => apiCall(
      () => apiClient.post('/asset-types', data),
      '/asset-types'
    ),
    update: (id, data) => apiCall(
      () => apiClient.put(`/asset-types/${id}`, data),
      `/asset-types/${id}`
    ),
    delete: (id) => apiCall(
      () => apiClient.delete(`/asset-types/${id}`),
      `/asset-types/${id}`
    )
  },

  // ============= ASSET DOCUMENTS =============
  assetDocuments: {
    list: (assetId) => apiCall(
      () => apiClient.get(`/asset-documents/assets/${assetId}/documents`),
      `/asset-documents/assets/${assetId}/documents`
    ),
    upload: (assetId, formData) => apiCall(
      () => apiClient.post(
        `/asset-documents/assets/${assetId}/documents`,
        formData,
        { headers: { 'Content-Type': 'multipart/form-data' } }
      ),
      `/asset-documents/assets/${assetId}/documents`
    ),
    get: (docId) => apiCall(
      () => apiClient.get(`/asset-documents/documents/${docId}`),
      `/asset-documents/documents/${docId}`
    ),
    delete: (docId) => apiCall(
      () => apiClient.delete(`/asset-documents/documents/${docId}`),
      `/asset-documents/documents/${docId}`
    ),
    reprocess: (docId) => apiCall(
      () => apiClient.post(`/asset-documents/documents/${docId}/reprocess`),
      `/asset-documents/documents/${docId}/reprocess`
    ),
    getStatus: (docId) => apiCall(
      () => apiClient.get(`/asset-documents/documents/${docId}/status`),
      `/asset-documents/documents/${docId}/status`
    ),
    reprocessAll: () => apiCall(
      () => apiClient.post(`/asset-documents/documents/reprocess-all`),
      `/asset-documents/documents/reprocess-all`
    ),
    /** Returns a URL string for the page image (not an API call) */
    getPageImageUrl: (docId, pageNumber) =>
      `${apiClient.defaults.baseURL}/asset-documents/documents/${docId}/page/${pageNumber}`,
    /** Link an existing document to additional assets */
    linkToAssets: (docId, assetIds) => apiCall(
      () => apiClient.post(`/asset-documents/documents/${docId}/link`, { assetIds }),
      `/asset-documents/documents/${docId}/link`
    ),
    /** Unlink a document from a specific asset */
    unlinkFromAsset: (docId, assetId) => apiCall(
      () => apiClient.delete(`/asset-documents/documents/${docId}/link/${assetId}`),
      `/asset-documents/documents/${docId}/link/${assetId}`
    ),
    /** Search documents by title/description (for LinkDocumentModal) */
    searchDocuments: (params = {}) => apiCall(
      () => apiClient.get('/asset-documents/documents/search', { params }),
      '/asset-documents/documents/search'
    ),
    /** List all documents with optional filtering and pagination */
    listAll: (params = {}) => apiCall(
      () => apiClient.get('/asset-documents/documents/all', { params }),
      '/asset-documents/documents/all'
    )
  },

  // ============= DOCUMENT CONTROL =============
  documents: {
    listAll: (params = {}) => apiCall(
      () => apiClient.get('/documents/documents/all', { params }),
      '/documents/documents/all'
    ),
    listByAsset: (assetId) => apiCall(
      () => apiClient.get(`/documents/assets/${assetId}/documents`),
      `/documents/assets/${assetId}/documents`
    ),
    uploadForAsset: (assetId, formData) => apiCall(
      () => apiClient.post(
        `/documents/assets/${assetId}/documents`,
        formData,
        { headers: { 'Content-Type': 'multipart/form-data' } }
      ),
      `/documents/assets/${assetId}/documents`
    ),
    uploadStandalone: (formData) => apiCall(
      () => apiClient.post('/documents', formData,
        { headers: { 'Content-Type': 'multipart/form-data' } }),
      '/documents'
    ),
    get: (docId) => apiCall(
      () => apiClient.get(`/documents/documents/${docId}`),
      `/documents/documents/${docId}`
    ),
    update: (docId, data) => apiCall(
      () => apiClient.patch(`/documents/documents/${docId}`, data),
      `/documents/documents/${docId}`
    ),
    delete: (docId) => apiCall(
      () => apiClient.delete(`/documents/documents/${docId}`),
      `/documents/documents/${docId}`
    ),
    reprocess: (docId) => apiCall(
      () => apiClient.post(`/documents/documents/${docId}/reprocess`),
      `/documents/documents/${docId}/reprocess`
    ),
    getStatus: (docId) => apiCall(
      () => apiClient.get(`/documents/documents/${docId}/status`),
      `/documents/documents/${docId}/status`
    ),
    reprocessAll: () => apiCall(
      () => apiClient.post('/documents/documents/reprocess-all'),
      '/documents/documents/reprocess-all'
    ),
    getPageImageUrl: (docId, pageNumber) =>
      `${apiClient.defaults.baseURL}/documents/documents/${docId}/page/${pageNumber}`,
    linkToAssets: (docId, assetIds) => apiCall(
      () => apiClient.post(`/documents/documents/${docId}/link`, { assetIds }),
      `/documents/documents/${docId}/link`
    ),
    unlinkFromAsset: (docId, assetId) => apiCall(
      () => apiClient.delete(`/documents/documents/${docId}/link/${assetId}`),
      `/documents/documents/${docId}/link/${assetId}`
    ),
    searchDocuments: (params = {}) => apiCall(
      () => apiClient.get('/documents/documents/search', { params }),
      '/documents/documents/search'
    ),
    uploadRevision: (docId, formData) => apiCall(
      () => apiClient.post(
        `/documents/documents/${docId}/revision`,
        formData,
        { headers: { 'Content-Type': 'multipart/form-data' } }
      ),
      `/documents/documents/${docId}/revision`
    ),
    // A revision that waits for approval becomes the one in use
    approve: (docId) => apiCall(() => apiClient.post(`/documents/documents/${docId}/approve`), '/documents/documents/approve'),
    // The person read and understood the version in use
    read: (docId) => apiCall(() => apiClient.post(`/documents/documents/${docId}/read`), '/documents/documents/read'),
    readers: (docId) => apiCall(() => apiClient.get(`/documents/documents/${docId}/readers`), '/documents/documents/readers'),
    // Whose people must read it: { roles: [role ids] }
    setMustRead: (docId, roles) => apiCall(() => apiClient.put(`/documents/documents/${docId}/must-read`, { roles }), '/documents/documents/must-read'),
    roles: () => apiCall(() => apiClient.get('/documents/documents/roles'), '/documents/documents/roles'),
    getVersions: (docId) => apiCall(
      () => apiClient.get(`/documents/documents/${docId}/versions`),
      `/documents/documents/${docId}/versions`
    ),
    getOverdue: () => apiCall(
      () => apiClient.get('/documents/documents/overdue'),
      '/documents/documents/overdue'
    ),

    // Authored document methods
    createAuthored: (data) => apiCall(
      () => apiClient.post('/documents/documents/authored', data),
      '/documents/documents/authored'
    ),
    updateAuthored: (docId, data) => apiCall(
      () => apiClient.patch(`/documents/documents/${docId}/authored`, data),
      `/documents/documents/${docId}/authored`
    ),
    uploadScreenshot: (docId, formData) => apiCall(
      () => apiClient.post(
        `/documents/documents/${docId}/screenshot`,
        formData,
        { headers: { 'Content-Type': 'multipart/form-data' } }
      ),
      `/documents/documents/${docId}/screenshot`
    ),
    deleteScreenshot: (cloudinaryId) => apiCall(
      () => apiClient.delete(`/documents/documents/screenshot/${encodeURIComponent(cloudinaryId)}`),
      `/documents/documents/screenshot/${encodeURIComponent(cloudinaryId)}`
    ),
    getForLine: (lineId, type = null) => apiCall(
      () => apiClient.get(`/documents/documents/line/${lineId}`, { params: type ? { type } : {} }),
      `/documents/documents/line/${lineId}`
    ),
    searchForLine: (lineId, query, limit = 10) => apiCall(
      () => apiClient.get(`/documents/documents/line/${lineId}/search`, { params: { q: query, limit } }),
      `/documents/documents/line/${lineId}/search`
    )
  },

  // ============= ASSET TREE =============
  assetTree: {
    getTree: (params = {}) => apiCall(
      () => apiClient.get('/asset-tree/tree', { params }),
      '/asset-tree/tree'
    ),
    getAll: (params = {}) => apiCall(
      () => apiClient.get('/asset-tree', { params }),
      '/asset-tree'
    ),
    getStats: () => apiCall(
      () => apiClient.get('/asset-tree/stats'),
      '/asset-tree/stats'
    ),
    getById: (id) => apiCall(
      () => apiClient.get(`/asset-tree/${id}`),
      `/asset-tree/${id}`
    ),
    getChildren: (id) => apiCall(
      () => apiClient.get(`/asset-tree/${id}/children`),
      `/asset-tree/${id}/children`
    ),
    getDescendants: (id) => apiCall(
      () => apiClient.get(`/asset-tree/${id}/descendants`),
      `/asset-tree/${id}/descendants`
    ),
    create: (data) => apiCall(
      () => apiClient.post('/asset-tree', data),
      '/asset-tree'
    ),
    update: (id, data) => apiCall(
      () => apiClient.put(`/asset-tree/${id}`, data),
      `/asset-tree/${id}`
    ),
    delete: (id) => apiCall(
      () => apiClient.delete(`/asset-tree/${id}`),
      `/asset-tree/${id}`
    ),
    move: (id, data) => apiCall(
      () => apiClient.post(`/asset-tree/${id}/move`, data),
      `/asset-tree/${id}/move`
    ),
    // A retired node stays in the tree and in every record that names it, and is offered nowhere
    retire: (id) => apiCall(
      () => apiClient.post(`/asset-tree/${id}/retire`),
      `/asset-tree/${id}/retire`
    ),
    bringBack: (id) => apiCall(
      () => apiClient.post(`/asset-tree/${id}/bring-back`),
      `/asset-tree/${id}/bring-back`
    ),
    // A thing that leaves its place: where it is, a note, the date it is due back; and back
    markOut: (id, where) => apiCall(
      () => apiClient.post(`/asset-tree/${id}/out`, where),
      `/asset-tree/${id}/out`
    ),
    markBack: (id) => apiCall(
      () => apiClient.post(`/asset-tree/${id}/back`),
      `/asset-tree/${id}/back`
    ),
    // Nodes from a spreadsheet's rows; check: true only says what each row would do
    importRows: (rows, check = false) => apiCall(
      () => apiClient.post('/asset-tree/import', { rows, check }),
      '/asset-tree/import'
    ),
    linkAsset: (parentId, assetId) => apiCall(
      () => apiClient.post(`/asset-tree/${parentId}/link`, { assetId }),
      `/asset-tree/${parentId}/link`
    ),
    unlinkAsset: (parentId, assetId) => apiCall(
      () => apiClient.delete(`/asset-tree/${parentId}/link/${assetId}`),
      `/asset-tree/${parentId}/link/${assetId}`
    )
  }
};

// ============= UTILITY FUNCTIONS =============

// Manual logout (for error handling)
// API health check
export const checkApiHealth = async () => {
  try {
    const response = await api.auth.health();
    return response.data;
  } catch (error) {
    return null;
  }
};



export default apiClient;

// Export API base URL for debugging
export { API_BASE_URL };