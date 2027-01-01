// middleware/uploadsAuth.js
// Uploaded photos and documents open only for someone signed in: their
// addresses travel in alerts and browser history, and they show the plant's floor. The page
// and the files share an origin, so images in the app load as before (the sign-in cookie
// goes with them). Files kept on Cloudinary are served by Cloudinary and not covered.

const jwt = require('jsonwebtoken');
const config = require('../config');
const { extractToken, signInUserId } = require('./auth');
const User = require('../models/User');

async function uploadsAuth(req, res, next) {
  // (everything that reads the request is inside the try: Express 4 does not hear of a
  // middleware's failed promise, and the request would never be answered)
  try {
    const decoded = jwt.verify(extractToken(req) || '', config.JWT_SECRET);
    const userId = signInUserId(decoded);
    if (!userId) throw new Error('limited');
    // The account itself, as the API checks it: someone removed, past their last day or whose
    // password changed since stops opening files at once, not when the cookie ends
    const user = await User.findById(userId).select('deletedAt noSignIn endsOn passwordChangedAt');
    if (!user || !user.mayStillEnter(decoded.iat)) throw new Error('account');
    return next();
  } catch {
    return res.status(401).json({ status: 'error', code: 'AUTH_ERROR', message: 'Sign in to open this file' });
  }
}

module.exports = { uploadsAuth };
