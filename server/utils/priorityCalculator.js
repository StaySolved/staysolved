// server/utils/priorityCalculator.js

/**
 * Calculate line priority based on admin ranking and open issues
 * @param {number} adminRank - Admin assigned rank position (1 = highest priority)
 * @param {number} openIssues - Number of open issues for the line
 * @param {number} totalLines - Total number of lines for base score calculation
 * @returns {object} Priority calculation result
 */
const calculateLinePriority = (adminRank, openIssues, totalLines) => {
  // Calculate base score from admin ranking
  // Higher rank (lower number) = higher base score
  const baseScore = adminRank ? (totalLines - adminRank + 1) * 3 : 0;
  
  // Calculate issue multiplier based on admin ranking
  let issueMultiplier = 1;
  if (adminRank && adminRank <= 3) {
    issueMultiplier = 2;        // Top 3 lines get 2x issue impact
  } else if (adminRank && adminRank <= 6) {
    issueMultiplier = 1.5;      // Mid-tier lines get 1.5x issue impact
  }
  // Lower priority lines get 1x (default)
  
  // Calculate issue score
  const issueScore = openIssues * 15 * issueMultiplier;
  
  // Calculate final priority score
  const finalScore = baseScore + issueScore;
  
  // Determine severity level
  let severity = 'normal';
  if (finalScore >= 100) {
    severity = 'critical';
  } else if (finalScore >= 80) {
    severity = 'high';
  } else if (finalScore >= 40) {
    severity = 'medium';
  }
  
  return {
    finalScore: Math.round(finalScore),
    severity,
    breakdown: {
      baseScore: Math.round(baseScore),
      issueScore: Math.round(issueScore),
      issueMultiplier,
      adminRank: adminRank || null,
      openIssues
    }
  };
};

/**
 * Calculate priorities for multiple lines
 * @param {Array} lines - Array of line objects with ranking and issue data
 * @param {number} totalLines - Total number of lines
 * @returns {Array} Lines with calculated priority data
 */
const calculateLinesPriorities = (lines, totalLines) => {
  return lines.map(line => {
    const priority = calculateLinePriority(
      line.adminRank,
      line.openIssuesCount || 0,
      totalLines
    );
    
    return {
      ...line,
      priorityLevel: priority.severity,
      priorityScore: priority.finalScore,
      priorityBreakdown: priority.breakdown
    };
  });
};

/**
 * Sort lines by priority (highest priority first)
 * @param {Array} lines - Array of lines with priority data
 * @returns {Array} Sorted lines array
 */
const sortLinesByPriority = (lines) => {
  return lines.sort((a, b) => {
    // First sort by priority score (higher first)
    if (b.priorityScore !== a.priorityScore) {
      return b.priorityScore - a.priorityScore;
    }
    
    // If same priority score, sort by line name alphabetically
    return a.name.localeCompare(b.name);
  });
};

/**
 * Check if line priority escalation should trigger notifications
 * @param {object} priorityData - Priority calculation result
 * @param {number} adminRank - Admin assigned rank
 * @returns {boolean} Whether to trigger escalation notifications
 */
const shouldTriggerEscalation = (priorityData, adminRank) => {
  return (adminRank && adminRank <= 3 && priorityData.breakdown.openIssues > 0) || 
         priorityData.severity === 'critical';
};

module.exports = {
  calculateLinePriority,
  calculateLinesPriorities,
  sortLinesByPriority,
  shouldTriggerEscalation
};