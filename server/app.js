// app.js
// The Express app: security middleware, CORS, logging, /api routes and the error handler.
// server.js adds the startup (database, services, Socket.IO, listen, shutdown).
// Tests load this file on its own (tests/helpers/testApp.js).

const helmet = require('helmet');
const mongoSanitize = require('express-mongo-sanitize');
const hpp = require('hpp');
const compression = require('compression');
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const requestLogger = require('./middleware/requestLogger');
const securityMonitor = require('./middleware/securityMonitor');
const { errorHandler } = require('./utils/errorHandler');
const { APIError } = require('./utils/APIError');
const apiRoutes = require('./routes/api');
const { serveUploads, UPLOADS_URL } = require('./utils/fileStorage');
const { clientBuildMiddleware } = require('./middleware/serveClient');
const config = require('./config');

const app = express();

// Behind a reverse proxy (Caddy, nginx), req.ip comes from X-Forwarded-For. By default it
// is trusted only from this machine: on a plant network every PC has a private address, so
// trusting private networks let anyone there fake their address to get a fresh rate limit
// and a false entry in the audit log. A proxy elsewhere (another
// container, another machine) is named in TRUST_PROXY.
app.set('trust proxy', process.env.TRUST_PROXY || 'loopback');
app.disable('x-powered-by');
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      // The client is built without inline scripts (Vite writes none); JSON-LD
      // data blocks don't run, so they need no exception
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
      connectSrc: ["'self'", process.env.API_URL].filter(Boolean),
      // A training's video plays in its own player (TrainingDetails.js); nothing else is framed
      frameSrc: ['https://www.youtube.com', 'https://player.vimeo.com'],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      frameAncestors: ["'none'"],
      formAction: ["'self'"],
      // Not upgrade-insecure-requests: a plant may open the app over plain http on its
      // own network, and everything the page loads is on the same site anyway
      upgradeInsecureRequests: null
    },
  },
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: { policy: 'cross-origin' }
}));
// Files people uploaded, from the server's disk or S3 (utils/fileStorage.js), served so
// they can never run as a page, and only to someone signed in
app.use(UPLOADS_URL, require('./middleware/uploadsAuth').uploadsAuth, serveUploads());

// Browser features the app never uses stay off (the camera opens through file inputs)
app.use((req, res, next) => {
  res.set('Permissions-Policy', 'geolocation=(), microphone=(), payment=(), usb=(), interest-cohort=()');
  next();
});

app.use(mongoSanitize());
app.use(hpp());
app.use(compression());
app.use(cookieParser()); // Add cookie parser middleware
// No route takes large JSON; photos and documents come as multipart uploads with their own limits
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
// The body too, once it is read: no database operators in it (middleware/cleanBody.js)
app.use(require('./middleware/cleanBody').cleanBody);
app.use(cors({
  origin: config.NODE_ENV === 'production' 
    ? process.env.CORS_ORIGIN 
    : ['http://localhost:3000', 'http://localhost:5000'],
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Client-Key'],
  credentials: true,
  exposedHeaders: ['Set-Cookie'] // Expose Set-Cookie header for cookie auth
}));
app.use(requestLogger);
app.use(securityMonitor);

app.use('/api', apiRoutes);

// The built React app, in production (middleware/serveClient.js)
const client = clientBuildMiddleware();
if (client) app.use(client);

app.all('*', (req, res, next) => {
  next(new APIError({
    message: `Cannot find ${req.originalUrl} on this server`,
    status: 404,
    code: 'NOT_FOUND'
  }));
});

app.use(errorHandler);

module.exports = app;
