// gateway-service/src/services/BatchManager.js
// Manages batching of signal updates before sending to server

const { config } = require('../config');
const logger = require('../utils/logger');
const EventEmitter = require('events');

class BatchManager extends EventEmitter {
  constructor() {
    super();
    this.batch = [];
    this.previousValues = new Map(); // signalId -> previous value (for change detection)
    this.batchTimer = null;
  }

  /**
   * Add a value update to the batch
   * @param {Object} update - Signal update object
   */
  add(update) {
    const { signalId, value, nodeId } = update;

    // Check if value actually changed
    const prevValue = this.previousValues.get(signalId);
    const hasChanged = !this._valuesEqual(prevValue, value);

    if (hasChanged) {
      // Add to batch with previous value for history
      this.batch.push({
        ...update,
        previousValue: prevValue
      });

      // Update previous value cache
      this.previousValues.set(signalId, value);

      // Start batch timer if not running
      this._startTimer();

      // Check if batch is full
      if (this.batch.length >= config.batch.size) {
        this._flush();
      }
    }
  }

  /**
   * Compare values for equality (handles objects, arrays, primitives)
   */
  _valuesEqual(val1, val2) {
    if (val1 === val2) return true;
    if (val1 === undefined || val1 === null) return false;
    if (val2 === undefined || val2 === null) return false;

    // For objects/arrays, compare JSON representation
    if (typeof val1 === 'object' || typeof val2 === 'object') {
      return JSON.stringify(val1) === JSON.stringify(val2);
    }

    return false;
  }

  /**
   * Start batch timeout timer
   */
  _startTimer() {
    if (this.batchTimer) return;

    this.batchTimer = setTimeout(() => {
      this._flush();
    }, config.batch.timeout);
  }

  /**
   * Flush the current batch
   */
  _flush() {
    // Clear timer
    if (this.batchTimer) {
      clearTimeout(this.batchTimer);
      this.batchTimer = null;
    }

    // Get batch contents
    const updates = this.batch;
    this.batch = [];

    if (updates.length === 0) return;

    logger.debug(`Flushing batch of ${updates.length} updates`);

    // Emit batch ready event
    this.emit('batchReady', updates);
  }

  /**
   * Force flush any pending updates
   */
  flush() {
    this._flush();
  }

  /**
   * Get current batch size
   */
  size() {
    return this.batch.length;
  }

  /**
   * Clear batch and timer
   */
  clear() {
    if (this.batchTimer) {
      clearTimeout(this.batchTimer);
      this.batchTimer = null;
    }
    this.batch = [];
  }

  /**
   * Initialize previous values from current signal states
   */
  initializePreviousValues(signals) {
    for (const signal of signals) {
      if (signal.currentValue?.value !== undefined) {
        this.previousValues.set(signal._id, signal.currentValue.value);
      }
    }
    logger.debug(`Initialized ${this.previousValues.size} previous values`);
  }
}

module.exports = BatchManager;
