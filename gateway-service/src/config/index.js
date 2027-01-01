// gateway-service/src/config/index.js
// Centralized configuration management

require('dotenv').config();

const config = {
  // Gateway Identity
  gateway: {
    id: process.env.GATEWAY_ID,
    authToken: process.env.GATEWAY_AUTH_TOKEN
  },

  // Webapp Server
  server: {
    url: process.env.SERVER_URL || 'http://localhost:5000',
    apiBasePath: process.env.API_BASE_PATH || '/api/plc',
    retryDelay: parseInt(process.env.SERVER_RETRY_DELAY) || 5000,
    maxRetryDelay: parseInt(process.env.SERVER_MAX_RETRY_DELAY) || 60000
  },

  // OPC UA Connection
  opcua: {
    endpoint: process.env.PLC_ENDPOINT || 'opc.tcp://192.168.1.50:4840',
    securityMode: process.env.SECURITY_MODE || 'None',
    securityPolicy: process.env.SECURITY_POLICY || 'None',
    applicationName: process.env.APPLICATION_NAME || 'StaySolvedGateway',
    retryDelay: parseInt(process.env.OPCUA_RETRY_DELAY) || 5000,
    maxRetryDelay: parseInt(process.env.OPCUA_MAX_RETRY_DELAY) || 60000,
    // OPC UA Authentication (username/password for PLC login)
    username: process.env.OPCUA_USERNAME || null,
    password: process.env.OPCUA_PASSWORD || null,
    // Certificate paths (optional)
    certPath: process.env.CERT_PATH || null,
    keyPath: process.env.KEY_PATH || null,
    caPath: process.env.CA_PATH || null
  },

  // Monitoring Settings
  monitoring: {
    publishingInterval: parseInt(process.env.PUBLISHING_INTERVAL) || 250,
    samplingInterval: parseInt(process.env.SAMPLING_INTERVAL) || 100,
    queueSize: parseInt(process.env.QUEUE_SIZE) || 10,
    heartbeatInterval: parseInt(process.env.HEARTBEAT_INTERVAL) || 30000
  },

  // Local Buffer
  buffer: {
    enabled: process.env.BUFFER_ENABLED !== 'false',
    maxSizeMB: parseInt(process.env.BUFFER_MAX_SIZE_MB) || 100,
    path: process.env.BUFFER_PATH || './buffer'
  },

  // Batch Settings
  batch: {
    size: parseInt(process.env.BATCH_SIZE) || 50,
    timeout: parseInt(process.env.BATCH_TIMEOUT) || 1000
  },

  // Logging
  logging: {
    level: process.env.LOG_LEVEL || 'info',
    path: process.env.LOG_PATH || './logs',
    maxSize: process.env.LOG_MAX_SIZE || '10m',
    maxFiles: process.env.LOG_MAX_FILES || '7'
  }
};

// Validation
const validateConfig = () => {
  const errors = [];

  if (!config.gateway.id) {
    errors.push('GATEWAY_ID is required');
  }

  if (!config.gateway.authToken) {
    errors.push('GATEWAY_AUTH_TOKEN is required');
  }

  if (!config.server.url) {
    errors.push('SERVER_URL is required');
  }

  if (!config.opcua.endpoint) {
    errors.push('PLC_ENDPOINT is required');
  }

  // Validate OPC UA endpoint format
  if (config.opcua.endpoint && !config.opcua.endpoint.startsWith('opc.tcp://')) {
    errors.push('PLC_ENDPOINT must start with opc.tcp://');
  }

  return errors;
};

module.exports = { config, validateConfig };
