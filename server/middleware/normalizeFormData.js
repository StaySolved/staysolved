// middleware/normalizeFormData.js
// Middleware to normalize FormData bracket notation into nested objects
// This ensures consistent data structure regardless of content type

/**
 * Normalizes FormData fields with bracket notation into proper nested objects
 * Examples:
 *   "resolution[rootCause]" → { resolution: { rootCause: "value" } }
 *   "resolution[actionsTaken][0]" → { resolution: { actionsTaken: ["value"] } }
 * 
 * This middleware should run AFTER multer but BEFORE validation
 */
const normalizeFormData = (req, res, next) => {
  // Only process if this is multipart/form-data (has files or FormData)
  if (!req.is('multipart/form-data')) {
    return next();
  }

  try {
    const normalized = {};
    const toDelete = [];

    // Process each field in req.body
    Object.keys(req.body).forEach(key => {
      // Check if this field uses bracket notation
      if (key.includes('[')) {
        toDelete.push(key); // Mark for deletion after processing
        
        // Parse the path: "resolution[rootCause]" → ["resolution", "rootCause"]
        const path = key.replace(/\]/g, '').split('[');
        
        // Build the nested structure
        let current = normalized;
        for (let i = 0; i < path.length - 1; i++) {
          const segment = path[i];
          const nextSegment = path[i + 1];
          
          // Check if next segment is a number (array index)
          const isNextArray = /^\d+$/.test(nextSegment);
          
          if (!current[segment]) {
            current[segment] = isNextArray ? [] : {};
          }
          current = current[segment];
        }
        
        // Set the final value
        const lastSegment = path[path.length - 1];
        if (/^\d+$/.test(lastSegment)) {
          // It's an array index
          current[parseInt(lastSegment)] = req.body[key];
        } else {
          // It's an object key
          current[lastSegment] = req.body[key];
        }
      } else {
        // Keep non-bracketed fields as-is
        normalized[key] = req.body[key];
      }
    });

    // Remove the bracket notation fields
    toDelete.forEach(key => {
      delete req.body[key];
    });

    // Merge normalized structure into req.body
    Object.assign(req.body, normalized);

    next();
  } catch (error) {
    console.error('Error normalizing FormData:', error);
    // Continue even if normalization fails - let validation catch issues
    next();
  }
};

module.exports = normalizeFormData;
