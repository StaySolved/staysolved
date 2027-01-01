const mongoose = require('mongoose');
const { logger } = require('./errorHandler');
const config = require('../config');

const connectDB = async () => {
  try {
    logger.info('Starting MongoDB connection', {
      environment: config.NODE_ENV
    });

    // Base connection options
    const baseOptions = {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 30000,
      socketTimeoutMS: 45000,
      family: 4
    };

    // MONGO_DB_NAME picks the database regardless of the name in MONGO_URI,
    // e.g. MONGO_DB_NAME=staysolved-cookie to run against the demo plant
    if (process.env.MONGO_DB_NAME) baseOptions.dbName = process.env.MONGO_DB_NAME;

    // TLS follows the address: Atlas (mongodb+srv://) turns it on by itself, and
    // ?tls=true does for any other server. The MongoDB in docker-compose.yml runs on a
    // private network without it.

    // Connect with retries
    let retries = 5;
    while (retries > 0) {
      try {
        await mongoose.connect(process.env.MONGO_URI, baseOptions);
        logger.info('MongoDB connected successfully', { database: mongoose.connection.name });
        
        // Add connection listeners
        mongoose.connection.on('error', (err) => {
          logger.error('MongoDB connection error', { error: err.message });
        });

        mongoose.connection.on('disconnected', () => {
          logger.warn('MongoDB disconnected');
        });

        mongoose.connection.on('reconnected', () => {
          logger.info('MongoDB reconnected');
        });

        return true;
      } catch (err) {
        retries--;
        if (retries === 0) {
          throw new Error(`MongoDB connection failed after 5 attempts: ${err.message}`);
        }
        logger.warn(`MongoDB connection failed, retrying...`, {
          attemptsRemaining: retries,
          error: err.message
        });
        await new Promise(resolve => setTimeout(resolve, 5000));
      }
    }
  } catch (error) {
    logger.error('Fatal MongoDB connection error', {
      error: error.message
    });
    throw error;
  }
};

module.exports = connectDB;