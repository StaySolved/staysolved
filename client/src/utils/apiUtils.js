// client/src/utils/apiUtils.js - PRODUCTION FIX
import i18n from '../i18n';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../i18n/errors';

import { useState, useEffect, useCallback } from 'react';
import { api, ApiError } from './apiClient';
import { API_RETRY_DELAY_MS, DEFAULT_CACHE_TIME_MS, API_REQUEST_TIMEOUT_MS, API_SAFETY_TIMEOUT_MS } from '../constants/time';

// Client-side cache using Map
const cache = new Map();

// Helper function to extract resource without query parameters
const getResourceFromUrl = (url) => {
  // Remove query parameters if present
  const basePath = url.split('?')[0];
  // Extract resource (first segment of the path)
  const urlWithoutSlash = basePath.startsWith('/') ? basePath.slice(1) : basePath;
  return urlWithoutSlash.split('/')[0];
};

const withRetry = async (apiCall, maxRetries = 2) => {
  let lastError;
  
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await apiCall();
    } catch (error) {
      lastError = error;
      
      // Only retry on rate limit errors
      if (error.status === 429) {
        await new Promise(resolve => setTimeout(resolve, API_RETRY_DELAY_MS * (i + 1)));
        continue;
      }
      throw error;
    }
  }
  
  throw lastError;
};

export const useApiCall = (initialUrl, method = 'get', initialData = null, cacheTime = DEFAULT_CACHE_TIME_MS) => {
  const { t } = useTranslation('common');
  const [url, setUrl] = useState(initialUrl);
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  
  const fetchData = useCallback(async (body = null, customUrl = null) => {
    const currentUrl = customUrl || url;
    
    // FIX: Add null check for currentUrl
    if (!currentUrl) {
      setLoading(false);
      return null;
    }
    
    // Check cache for GET requests
    if (method.toLowerCase() === 'get' && cache.has(currentUrl)) {
      const cachedData = cache.get(currentUrl);
      // FIX: Add null check for cachedData
      if (cachedData && Date.now() - cachedData.timestamp < cacheTime) {
        setData(cachedData.data);
        setLoading(false);
        return cachedData.data;
      }
      cache.delete(currentUrl);
    }
  
    try {
      setLoading(true);
      setError(null);
  
      const response = await withRetry(async () => {
        // Extract resource from URL without query parameters
        const resource = getResourceFromUrl(currentUrl);
        
        let response;
        switch (resource) {
          case 'lines':
            if (currentUrl.includes('?')) {
              const queryString = currentUrl.split('?')[1];
              const params = {};
              new URLSearchParams(queryString).forEach((value, key) => {
                params[key] = value;
              });
              response = await api.lines.getAll(params);
            } else {
              response = await api.lines.getAll();
            }
            break;
          case 'tooling':
            // Handle query parameters properly for tooling
            if (currentUrl.includes('?')) {
              const queryString = currentUrl.split('?')[1];
              const params = {};
              new URLSearchParams(queryString).forEach((value, key) => {
                params[key] = value;
              });
              response = await api.toolings.getAll(params);
            } else {
              response = await api.toolings.getAll();
            }
            break;
          case 'products':
            response = await api.products.getAll();
            break;
          case 'problems':
            response = await api.problems.getAll();
            break;
          case 'resolution':
            // Handle resolution sub-resources
            const [, resolutionSubresource] = currentUrl.split('/').filter(Boolean);
            switch (resolutionSubresource) {
              case 'root-causes':
                response = await api.resolution.rootCauses.getAll();
                break;
              case 'actions-taken':
                response = await api.resolution.actionsTaken.getAll();
                break;
              default:
                response = await api.resolution.rootCauses.getAll();
                break;
            }
            break;
          case 'long-term-reasons':
            // Handle long-term reasons
            if (currentUrl.includes('?')) {
              const queryString = currentUrl.split('?')[1];
              const params = {};
              new URLSearchParams(queryString).forEach((value, key) => {
                params[key] = value;
              });
              response = await api.longTermReasons.getAll(params);
            } else {
              response = await api.longTermReasons.getAll();
            }
            break;
          case 'users':
            // Extract query parameters if present
            if (currentUrl.includes('?')) {
              const queryString = currentUrl.split('?')[1];
              const params = {};
              new URLSearchParams(queryString).forEach((value, key) => {
                params[key] = value;
              });
              response = await api.users.getAll(params);
            } else {
              response = await api.users.getAll();
            }
            break;
          case 'kaizen':
            response = await api.kaizen.getAll();
            break;
          case 'admin':
            response = await api.admin.getData();
            break;
          case 'supervisor':
            response = await api.supervisor.getData();
            break;
          case 'user':
            response = await api.user.getData();
            break;
          case 'safety':
            const [, subresource] = currentUrl.split('/');
            switch (subresource) {
              case 'areas':
                response = await api.safety.getAreas(body);
                break;
              case 'audits':
                response = await api.safety.getAudits(body);
                break;
              case 'inspections':
                response = await api.safety.getInspections(body);
                break;
              case 'incidents':
                response = await api.safety.getIncidents(body);
                break;
              case 'dashboard':
                response = await api.safety.getDashboard(body);
                break;
              case 'analytics':
                response = await api.safety.getAnalytics(body);
                break;
              default:
                response = await api.safety.getDashboard(body);
                break;
            }
            break;
          default:
            throw new Error(t('apiUtils.noApiHandlerForResource', { resource }));
        }
        return response;
      });
  
      // FIX: Only cache successful responses that aren't null/undefined
      if (method.toLowerCase() === 'get' && response) {
        cache.set(currentUrl, { 
          data: response, 
          timestamp: Date.now() 
        });
      }
  
      setData(response);
      setLoading(false);
      return response;
  
    } catch (err) {
      const errorMessage = err instanceof ApiError ? err.message : t('apiUtils.anUnexpectedErrorOccurred');
      setError(errorMessage);
      setLoading(false);
      throw err;
    }
  }, [url, method, cacheTime, t]);

  const clearCache = useCallback(() => {
    cache.clear();
  }, []);

  useEffect(() => {
    if (method.toLowerCase() === 'get' && url) { // FIX: Add url check
      fetchData();
    }
  }, [fetchData, method, url]); // Added url to dependency array

  const refetch = useCallback((body = null, customUrl = null) => {
    if (customUrl) {
      setUrl(customUrl);
    }
    const targetUrl = customUrl || url;
    if (method.toLowerCase() === 'get' && targetUrl) { // FIX: Add targetUrl check
      cache.delete(targetUrl);
    }
    return fetchData(body, customUrl);
  }, [fetchData, method, url]);

  return { 
    data, 
    loading, 
    error, 
    refetch,
    clearCache,
    setUrl 
  };
};

// Keep all your other helper functions unchanged...
export const handleApiError = (error, setError, setErrorDetails = null) => {
  
  // Enhanced error handling with structured response
  if (error instanceof ApiError) {
    // Extract error details from ApiError - data is directly on the error object
    const errorData = error.data || {};
    const details = errorData.details || {};
    
    // Set error details for UI components to use
    if (setErrorDetails && typeof setErrorDetails === 'function') {
      setErrorDetails({
        code: errorData.code || error.code,
        details: details,
        canRetry: error.status >= 500 || error.status === 429,
        isTemporary: error.status === 429 || error.status === 503
      });
    }
    
    // Handle specific error types with enhanced messaging
    if (error.status === 409 && error.message.includes('safety')) {
      setError(i18n.t('common:apiUtils.safetyViolation', { message: error.message }));
    } else if (error.status === 401 && (details.code || errorData.code)) {
      // Handle authentication errors with context
      const code = details.code || errorData.code;
      switch (code) {
        case 'ACCOUNT_LOCKED':
        case 'ACCOUNT_LOCKED_ATTEMPTS':
          setError(error.message);
          break;
        case 'INVALID_CREDENTIALS':
          setError(error.message);
          break;
        case 'ACCOUNT_NOT_VERIFIED':
          setError(error.message);
          break;
        case 'ACCOUNT_DEACTIVATED':
        case 'NO_ROLE_ASSIGNED':
          setError(error.message);
          break;
        default:
          setError(error.message);
      }
    } else if (error.status === 429) {
      setError(i18n.t('common:apiUtils.tooManyRequestsPleaseWait'));
    } else {
      setError(error.message);
    }
  } else {
    setError(i18n.t('common:apiUtils.anUnexpectedErrorOccurredPlease'));
    if (setErrorDetails && typeof setErrorDetails === 'function') {
      setErrorDetails({
        code: 'UNKNOWN_ERROR',
        details: {},
        canRetry: true,
        isTemporary: true
      });
    }
  }
};

export const formatRequestParams = (params) => {
  const formattedParams = { ...params };
  
  Object.keys(formattedParams).forEach(key => {
    if (formattedParams[key] === undefined || formattedParams[key] === null) {
      delete formattedParams[key];
    }
  });
  
  Object.keys(formattedParams).forEach(key => {
    if (formattedParams[key] instanceof Date) {
      formattedParams[key] = formattedParams[key].toISOString();
    }
  });
  
  if (formattedParams.severity) {
    formattedParams.severity = formattedParams.severity.toLowerCase();
  }
  
  return formattedParams;
};

export const withTimeout = (promise, timeout = API_REQUEST_TIMEOUT_MS) => {
  if (promise?.config?.url?.includes('safety')) {
    timeout = API_SAFETY_TIMEOUT_MS;
  }
  
  return Promise.race([
    promise,
    new Promise((_, reject) => 
      setTimeout(() => reject(new ApiError(i18n.t('common:apiUtils.requestTimedOut'), 408)), timeout)
    )
  ]);
};

export const batchRequests = async (requests, batchSize = 5) => {
  if (requests.some(req => req?.config?.url?.includes('safety'))) {
    batchSize = 3;
  }
  
  const results = [];
  for (let i = 0; i < requests.length; i += batchSize) {
    const batch = requests.slice(i, i + batchSize);
    const batchResults = await Promise.all(batch.map(request => withTimeout(request)));
    results.push(...batchResults);
  }
  return results;
};

export const validateSafetyData = (data, type) => {
  const errors = [];
  
  switch (type) {
    case 'incident':
      if (!data.area) errors.push(i18n.t('common:apiUtils.areaIsRequired'));
      if (!data.type) errors.push(i18n.t('common:apiUtils.incidentTypeIsRequired'));
      if (!data.severity) errors.push(i18n.t('common:apiUtils.severityIsRequired'));
      if (!data.description) errors.push(i18n.t('common:apiUtils.descriptionIsRequired'));
      break;
      
    case 'inspection':
      if (!data.area) errors.push(i18n.t('common:apiUtils.areaIsRequired'));
      if (!data.checkpoints || !data.checkpoints.length) {
        errors.push(i18n.t('common:apiUtils.atLeastOneCheckpointIs'));
      }
      break;
      
    case 'audit':
      if (!data.area) errors.push(i18n.t('common:apiUtils.areaIsRequired'));
      if (!data.questions || !data.questions.length) {
        errors.push(i18n.t('common:apiUtils.atLeastOneAuditQuestion'));
      }
      break;
      
    default:
      // Unknown type - no validation
      break;
  }
  
  return errors;
};

/** Forget every list this file keeps (a screen test starts each test with none) */
export const clearApiCache = () => cache.clear();

export const clearLineCache = () => {
  const keysToDelete = [];
  for (const [key] of cache) {
    if (key.startsWith('/lines') || key.includes('lines')) {
      keysToDelete.push(key);
    }
  }
  keysToDelete.forEach(key => cache.delete(key));
};

// Enhanced error message formatter for login-specific errors
export const formatLoginError = (error) => {
  if (!error) {
    return { message: i18n.t('errors:UNKNOWN'), type: 'error' };
  }
  
  // Handle ApiError instances - data is directly on the error object
  const errorData = error.data || {};
  const details = errorData.details || {};
  // In the person's language (translated by the error's code)
  const message = errorMessage(error);
  const code = errorData.code || 'UNKNOWN';
  
  switch (code) {
    case 'ACCOUNT_LOCKED':
    case 'ACCOUNT_LOCKED_ATTEMPTS':
      return {
        message,
        type: 'warning',
        showForgotPassword: !!details.canReset,
        supportContact: details.supportContact,
        timeRemaining: details.timeRemaining
      };
    
    case 'INVALID_CREDENTIALS':
      return {
        message,
        type: 'error',
        showForgotPassword: !!details.showForgotPassword,
        attemptsRemaining: details.attemptsRemaining,
        willLockWarning: details.willLockAfter ? i18n.t('nav:signIn.willLock', { count: details.willLockAfter }) : null
      };
    
    case 'ACCOUNT_NOT_VERIFIED':
      return {
        message,
        type: 'info',
        canResend: !!details.canResendVerification,
        supportContact: details.supportContact
      };
    
    case 'ACCOUNT_DEACTIVATED':
    case 'NO_ROLE_ASSIGNED':
      return {
        message,
        type: 'warning',
        supportContact: details.supportContact,
        requiresAdmin: !!details.requiresAdmin
      };
    
    case 'RATE_LIMIT_EXCEEDED':
      return {
        message,
        type: 'warning',
        timeRemaining: details.timeRemaining,
        retryAfter: details.retryAfter
      };
    
    default:
      return {
        message,
        type: 'error'
      };
  }
};

const apiUtilsExports = {
  useApiCall,
  handleApiError,
  formatRequestParams,
  withTimeout,
  batchRequests,
  validateSafetyData,
  formatLoginError
};

export default apiUtilsExports;