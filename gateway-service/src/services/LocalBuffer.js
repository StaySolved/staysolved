// gateway-service/src/services/LocalBuffer.js
// Local file-based buffer for when server is unreachable

const fs = require('fs');
const path = require('path');
const { config } = require('../config');
const logger = require('../utils/logger');

class LocalBuffer {
  constructor() {
    this.bufferDir = path.resolve(config.buffer.path);
    this.maxSizeBytes = config.buffer.maxSizeMB * 1024 * 1024;
    this.currentFile = null;
    this.currentFileSize = 0;
    this.pendingWrites = [];
    this.isWriting = false;

    // Ensure buffer directory exists
    if (!fs.existsSync(this.bufferDir)) {
      fs.mkdirSync(this.bufferDir, { recursive: true });
    }
  }

  /**
   * Get current buffer file path
   */
  _getBufferFilePath() {
    const date = new Date().toISOString().split('T')[0];
    return path.join(this.bufferDir, `buffer-${date}.jsonl`);
  }

  /**
   * Write updates to buffer file
   * @param {Array} updates - Array of signal updates
   */
  async write(updates) {
    if (!config.buffer.enabled || !updates || updates.length === 0) {
      return;
    }

    // Add to pending writes
    this.pendingWrites.push(...updates);

    // Process writes if not already writing
    if (!this.isWriting) {
      await this._processWrites();
    }
  }

  /**
   * Process pending writes to file
   */
  async _processWrites() {
    if (this.pendingWrites.length === 0) {
      return;
    }

    this.isWriting = true;

    try {
      const filePath = this._getBufferFilePath();
      
      // Check if we need to rotate
      await this._checkRotation();

      // Write pending updates as JSONL (one JSON object per line)
      const lines = this.pendingWrites.map(update => 
        JSON.stringify({
          ...update,
          bufferedAt: new Date().toISOString()
        })
      ).join('\n') + '\n';

      // Append to file
      await fs.promises.appendFile(filePath, lines);
      
      const count = this.pendingWrites.length;
      this.pendingWrites = [];
      
      logger.buffer(`Buffered ${count} updates to ${path.basename(filePath)}`);

    } catch (error) {
      logger.error('Failed to write to buffer', { error: error.message });
    } finally {
      this.isWriting = false;
    }
  }

  /**
   * Check if buffer needs rotation (size limit)
   */
  async _checkRotation() {
    try {
      const files = await this._getBufferFiles();
      let totalSize = 0;

      for (const file of files) {
        const filePath = path.join(this.bufferDir, file);
        const stats = await fs.promises.stat(filePath);
        totalSize += stats.size;
      }

      // If over limit, delete oldest files
      if (totalSize > this.maxSizeBytes) {
        logger.buffer('Buffer size limit reached, removing oldest files');
        
        // Sort by date (oldest first)
        files.sort();
        
        while (totalSize > this.maxSizeBytes * 0.8 && files.length > 1) {
          const oldestFile = files.shift();
          const filePath = path.join(this.bufferDir, oldestFile);
          const stats = await fs.promises.stat(filePath);
          
          await fs.promises.unlink(filePath);
          totalSize -= stats.size;
          
          logger.buffer(`Removed old buffer file: ${oldestFile}`);
        }
      }

    } catch (error) {
      logger.error('Buffer rotation check failed', { error: error.message });
    }
  }

  /**
   * Get list of buffer files
   */
  async _getBufferFiles() {
    try {
      const files = await fs.promises.readdir(this.bufferDir);
      return files.filter(f => f.startsWith('buffer-') && f.endsWith('.jsonl'));
    } catch (error) {
      return [];
    }
  }

  /**
   * Read and clear buffered data (for sending when server reconnects)
   * @returns {AsyncGenerator} Yields batches of updates
   */
  async *readAndClear(batchSize = 100) {
    const files = await this._getBufferFiles();
    files.sort(); // Oldest first

    for (const file of files) {
      const filePath = path.join(this.bufferDir, file);
      
      try {
        const content = await fs.promises.readFile(filePath, 'utf8');
        const lines = content.trim().split('\n').filter(l => l);
        
        // Yield in batches
        let batch = [];
        for (const line of lines) {
          try {
            batch.push(JSON.parse(line));
            
            if (batch.length >= batchSize) {
              yield batch;
              batch = [];
            }
          } catch (e) {
            logger.error('Failed to parse buffered line', { error: e.message });
          }
        }

        // Yield remaining
        if (batch.length > 0) {
          yield batch;
        }

        // Delete file after successful read
        await fs.promises.unlink(filePath);
        logger.buffer(`Processed and removed buffer file: ${file}`);

      } catch (error) {
        logger.error(`Failed to read buffer file: ${file}`, { error: error.message });
      }
    }
  }

  /**
   * Get buffer statistics
   */
  async getStats() {
    try {
      const files = await this._getBufferFiles();
      let totalSize = 0;
      let totalLines = 0;

      for (const file of files) {
        const filePath = path.join(this.bufferDir, file);
        const stats = await fs.promises.stat(filePath);
        totalSize += stats.size;

        // Count lines
        const content = await fs.promises.readFile(filePath, 'utf8');
        totalLines += content.trim().split('\n').filter(l => l).length;
      }

      return {
        fileCount: files.length,
        totalSizeBytes: totalSize,
        totalSizeMB: (totalSize / 1024 / 1024).toFixed(2),
        totalRecords: totalLines,
        pendingWrites: this.pendingWrites.length
      };

    } catch (error) {
      return {
        fileCount: 0,
        totalSizeBytes: 0,
        totalSizeMB: '0.00',
        totalRecords: 0,
        pendingWrites: this.pendingWrites.length,
        error: error.message
      };
    }
  }

  /**
   * Check if there's buffered data waiting
   */
  async hasBufferedData() {
    const files = await this._getBufferFiles();
    return files.length > 0 || this.pendingWrites.length > 0;
  }

  /**
   * Clear all buffered data
   */
  async clear() {
    const files = await this._getBufferFiles();
    
    for (const file of files) {
      const filePath = path.join(this.bufferDir, file);
      await fs.promises.unlink(filePath);
    }

    this.pendingWrites = [];
    logger.buffer('Buffer cleared');
  }
}

module.exports = LocalBuffer;
