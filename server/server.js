// server.js

require('dotenv').config();

// ADD TIMEZONE VALIDATION
const { validateServerTimezone } = require('./utils/timezoneValidator');
validateServerTimezone();

const config = require('./config');
const { logger } = require('./utils/errorHandler');
const { initializeServices } = require('./services');
const connectDB = require('./utils/mongodb');
const mongoose = require('mongoose');
const { setupSocketHandlers } = require('./utils/realTimeUpdates');
const app = require('./app');

let shutdownInProgress = false;
let shutdownTimers = new Set(); 

logger.info('Server module loaded', {
  nodeVersion: process.version,
  platform: process.platform,
  pid: process.pid,
  timestamp: new Date().toISOString()
});

if (global.serverShutdownTimers) {
  global.serverShutdownTimers.forEach(timer => clearTimeout(timer));
  global.serverShutdownTimers.clear();
  logger.info('Cleared orphaned shutdown timers from previous instance');
}
global.serverShutdownTimers = new Set();


const initializeApp = async () => {
  try {
    try {
      await connectDB();
    } catch (dbError) {
      console.error('MongoDB connection failed:', dbError);
      throw dbError;
    }

    // Wait until every collection and index exists before taking requests. Mongoose builds
    // them in the background, and on a fresh database a build that overlaps a transaction
    // (login uses one) fails with "Unable to acquire IX lock". Quick when they already exist.
    const { prepareIndexes, runMigrations } = require('./migrations');
    await prepareIndexes();
    logger.info('Database collections and indexes ready', { models: Object.keys(mongoose.models).length });

    // Data changes this database hasn't had yet (migrations/index.js), before any request
    await runMigrations();

    // Permissions added in a release reach installs that already have users
    try {
      if (await mongoose.connection.collection('users').countDocuments({}, { limit: 1 })) {
        await require('./services/setupService').syncPermissions();
      }
    } catch (permissionError) {
      logger.warn('Permission sync skipped', { error: permissionError.message });
    }

    // Use the plant's saved timezone and shift hours before the scheduler starts
    await require('./services/plantSettingsService').getSettings();

    // The Help articles that come with this version reach an install that had an older one
    try {
      await require('./services/helpArticleService').syncBuiltInArticles();
    } catch (helpError) {
      logger.warn('Help article sync skipped', { error: helpError.message });
    }

    // A new install: say how to create the first administrator, with the one-time code
    try {
      const setupService = require('./services/setupService');
      if (await setupService.needsFirstAdmin() && setupService.setupCode()) {
        console.log(`\n  New install. Open the app and create the first administrator.\n  Setup code: ${setupService.setupCode()}\n`);
      }
    } catch (setupError) {
      logger.warn('Setup check skipped', { error: setupError.message });
    }

    const services = initializeServices();
    app.locals.services = services;
    logger.info('Services initialized successfully');

    // Load persisted LLM config from DB (API keys, model assignments)
    try {
      const { loadConfigFromDB } = require('./services/llm');
      await loadConfigFromDB();
    } catch (llmConfigErr) {
      logger.warn('LLM config load skipped', { error: llmConfigErr.message });
    }
    logger.info('Server initialization:', {
      environment: config.NODE_ENV,
      port: config.PORT,
      servicesInitialized: Object.keys(services)
    });

    const http = require('http');
    const { Server } = require('socket.io');
    
    const server = http.createServer(app);
    
    const io = new Server(server, {
      cors: {
        origin: config.NODE_ENV === 'production' 
          ? process.env.CORS_ORIGIN 
          : ["http://localhost:3000", "http://localhost:5000"],
        methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
        allowedHeaders: ["Content-Type", "Authorization"],
        // Sockets sign in with the session cookie (utils/realTimeUpdates.js)
        credentials: true
      },
      transports: ['websocket', 'polling'],
      pingTimeout: 60000,
      pingInterval: 25000,
      upgradeTimeout: 30000,
      allowUpgrades: true
    });

    app.locals.io = io;
    setupSocketHandlers(io);

    // Wire io into security event emitter and incident hook
    const { setIO: setEventIO } = require('./utils/securityEventEmitter');
    setEventIO(io);
    const { setIO: setIncidentIO } = require('./hooks/securityIncidentHook');
    setIncidentIO(io);

    // Start security event correlation engine
    const securityCorrelationEngine = require('./services/securityCorrelationEngine');
    securityCorrelationEngine.start();
    io.engine.on("connection_error", (err) => {
      logger.error('Socket.IO connection error:', {
        req: err.req?.url,
        code: err.code,
        message: err.message,
        context: err.context
      });
    });

    server.listen(config.PORT, () => {
      logger.info(`Server running in ${config.NODE_ENV} mode on port ${config.PORT}`);
      logger.info('Socket.io initialized for real-time communications');

      // Signal PM2 that the server is ready to accept connections
      if (process.send) {
        process.send('ready');
      }
    });

    const gracefulShutdown = async (signal) => {
      if (shutdownInProgress) {
        logger.warn(`Graceful shutdown already in progress, ignoring ${signal}`);
        return;
      }
      
      shutdownInProgress = true;
      logger.info(`Received ${signal}. Initiating graceful shutdown...`, {
        signal,
        timestamp: new Date().toISOString(),
        processUptime: process.uptime(),
        memoryUsage: process.memoryUsage()
      });
      
      shutdownTimers.forEach(timer => clearTimeout(timer));
      shutdownTimers.clear();
      
      const shutdownStartTime = Date.now();
      
      const forceShutdownTimer = setTimeout(() => {
        logger.error('Could not close connections in time, forcefully shutting down', {
          signal,
          shutdownDuration: Date.now() - shutdownStartTime,
          activeHandles: process._getActiveHandles().length,
          activeRequests: process._getActiveRequests().length
        });
        process.exit(1);
      }, 30000);
      
      shutdownTimers.add(forceShutdownTimer);
      global.serverShutdownTimers.add(forceShutdownTimer);

      server.close(async () => {
        try {
          clearTimeout(forceShutdownTimer);
          shutdownTimers.delete(forceShutdownTimer);
          
          logger.info('HTTP server closed, proceeding with cleanup...');

          // Stop correlation engine before closing connections
          try {
            const securityCorrelationEngine = require('./services/securityCorrelationEngine');
            securityCorrelationEngine.stop();
          } catch (e) { /* ignore if not loaded */ }

          if (io) {
            const connectedSockets = io.sockets.sockets.size;
            logger.info(`Closing Socket.IO (${connectedSockets} connected sockets)...`);
            io.close();
            logger.info('Socket.io connections closed');
          }

          if (mongoose.connection.readyState === 1) {
            logger.info('Closing MongoDB connection...');
            await mongoose.connection.close();
            logger.info('MongoDB connection closed');
          }

          if (app.locals.services) {
            logger.info('Cleaning up services...');
            const cleanupPromises = Object.entries(app.locals.services).map(async ([name, service]) => {
              if (service.cleanup && typeof service.cleanup === 'function') {
                logger.info(`Cleaning up service: ${name}`);
                try {
                  await service.cleanup();
                  logger.info(`Service ${name} cleaned up successfully`);
                } catch (err) {
                  logger.error(`Error cleaning up service ${name}:`, err);
                }
              } else {
                logger.info(`Service ${name} has no cleanup method`);
              }
            });
            
            await Promise.all(cleanupPromises);
            logger.info('All services cleaned up');
          }

          const shutdownDuration = Date.now() - shutdownStartTime;
          logger.info('Graceful shutdown completed', {
            duration: shutdownDuration,
            signal
          });
          process.exit(0);
        } catch (err) {
          logger.error('Error during graceful shutdown:', err);
          process.exit(1);
        }
      });
    };

    ['SIGTERM', 'SIGINT'].forEach(signal => {
      process.on(signal, () => gracefulShutdown(signal));
    });

    process.on('uncaughtException', (err) => {
      logger.error('UNCAUGHT EXCEPTION - This may have triggered shutdown:', {
        error: err.message,
        stack: err.stack,
        timestamp: new Date().toISOString(),
        uptime: process.uptime()
      });
      gracefulShutdown('UNCAUGHT EXCEPTION');
    });

    // A promise that failed with nobody listening is a mistake in one place, and the plant
    // works on: it is logged as an error and the server stays up. (An exception nobody caught,
    // above, still ends it: what it left half done is not known.)
    process.on('unhandledRejection', (err) => {
      logger.error('UNHANDLED REJECTION - the server carries on:', {
        error: err?.message || err,
        stack: err?.stack,
        timestamp: new Date().toISOString(),
        uptime: process.uptime()
      });
    });

    setInterval(() => {
      const usage = process.memoryUsage();
      const activeHandles = process._getActiveHandles().length;
      const activeRequests = process._getActiveRequests().length;
      
      if (activeHandles > 50 || activeRequests > 10) {
        logger.debug('Process monitoring', {
          memoryUsage: usage,
          activeHandles,
          activeRequests,
          uptime: process.uptime()
        });
      }
    }, 30000);

    return server;
  } catch (error) {
    logger.error('Failed to initialize application:', error);
    process.exit(1);
  }
};

const server = initializeApp();

module.exports = server;