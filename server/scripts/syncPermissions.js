/**
 * Write the permissions the modules declare (modules/<key>.js) to the database.
 * The server does the same each time it starts (services/setupService.js); run this to do it
 * without a restart.
 *
 * Usage: node scripts/syncPermissions.js
 */

require('dotenv').config();
const mongoose = require('mongoose');
const Permission = require('../models/Permission');
const { SYSTEM_PERMISSIONS } = require('../config/permissions');
const { syncPermissions } = require('../services/setupService');

const run = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGO_URI);
    console.log(`MongoDB connected: ${conn.connection.host}`);

    const ids = await syncPermissions();
    console.log(`${Object.keys(SYSTEM_PERMISSIONS).length} permissions declared, ${ids.size} in the database.`);
    if (ids.added.length) {
      console.log(`New, and held by no role yet: ${ids.added.join(', ')}`);
    }

    // In the database but declared by no module: left alone, for a person to decide
    const orphaned = [...ids.keys()].filter(key => !SYSTEM_PERMISSIONS[key]);
    const custom = new Set((await Permission.find({ isSystem: false }).select('key').lean()).map(p => p.key));
    const leftOver = orphaned.filter(key => !custom.has(key));
    if (leftOver.length) {
      console.log(`In the database but declared by no module (not deleted): ${leftOver.join(', ')}`);
    }

    process.exit(0);
  } catch (error) {
    console.error('Permission sync failed:', error.message);
    process.exit(1);
  }
};

run();
