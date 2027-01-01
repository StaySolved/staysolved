// server/services/documentProcessing/tableDetector.js
// Heuristic table detection from pdfjs-dist textContent.
// Analyzes spatial positions of text items to detect grid/column patterns.
// Works without any LLM call — pure geometry analysis.


class TableDetector {

  /**
   * Detect and extract table structure from a page's textContent.
   * @param {Object} textContent - From page.getTextContent()
   * @returns {{ isTable: boolean, markdownTable: string, confidence: number }}
   */
  detectAndExtractTable(textContent) {
    const items = textContent.items || [];
    if (items.length < 4) {
      return { isTable: false, markdownTable: '', confidence: 0 };
    }

    // Filter to items with actual text content
    const textItems = items.filter(item => item.str?.trim());
    if (textItems.length < 4) {
      return { isTable: false, markdownTable: '', confidence: 0 };
    }

    // 1. Group items by Y-coordinate (rows) — tolerance of 3 units
    const rows = this._groupByRows(textItems, 3);
    if (rows.length < 2) {
      return { isTable: false, markdownTable: '', confidence: 0 };
    }

    // 2. Detect column boundaries
    const columns = this._detectColumns(rows);
    if (columns.length < 2) {
      return { isTable: false, markdownTable: '', confidence: 0 };
    }

    // 3. Score table likelihood
    const confidence = this._scoreTableLikelihood(rows, columns);
    if (confidence < 0.5) {
      return { isTable: false, markdownTable: '', confidence };
    }

    // 4. Build grid from row/column intersections
    const grid = this._buildGrid(rows, columns);

    // 5. Convert to markdown table
    const markdownTable = this._gridToMarkdown(grid);

    return {
      isTable: true,
      markdownTable,
      confidence
    };
  }

  /**
   * Group text items into rows by Y-coordinate proximity.
   * Returns array of rows, each row is array of items sorted left-to-right.
   */
  _groupByRows(items, yTolerance = 3) {
    // Sort items by Y-coordinate (descending — PDF Y-axis goes bottom-up)
    const sorted = [...items].sort((a, b) => b.transform[5] - a.transform[5]);

    const rows = [];
    let currentRow = [sorted[0]];
    let currentY = sorted[0].transform[5];

    for (let i = 1; i < sorted.length; i++) {
      const item = sorted[i];
      const y = item.transform[5];

      if (Math.abs(y - currentY) <= yTolerance) {
        currentRow.push(item);
      } else {
        // Sort current row left-to-right (by X)
        currentRow.sort((a, b) => a.transform[4] - b.transform[4]);
        rows.push(currentRow);
        currentRow = [item];
        currentY = y;
      }
    }

    // Don't forget last row
    currentRow.sort((a, b) => a.transform[4] - b.transform[4]);
    rows.push(currentRow);

    return rows;
  }

  /**
   * Detect column boundaries by clustering X-coordinates across all rows.
   * Returns sorted array of X-positions representing column left edges.
   */
  _detectColumns(rows) {
    // Collect all X-positions
    const allXs = [];
    for (const row of rows) {
      for (const item of row) {
        allXs.push(Math.round(item.transform[4]));
      }
    }

    // Cluster X-positions (tolerance of 15 units)
    const clusters = this._clusterValues(allXs, 15);

    // Only keep clusters that appear in multiple rows
    const significantClusters = clusters.filter(c => {
      let rowCount = 0;
      for (const row of rows) {
        const hasItemInCluster = row.some(item =>
          Math.abs(Math.round(item.transform[4]) - c.center) <= 15
        );
        if (hasItemInCluster) rowCount++;
      }
      return rowCount >= Math.max(2, rows.length * 0.4);
    });

    return significantClusters
      .map(c => c.center)
      .sort((a, b) => a - b);
  }

  /**
   * Cluster numeric values by proximity.
   */
  _clusterValues(values, tolerance) {
    const sorted = [...values].sort((a, b) => a - b);
    const clusters = [];
    let currentCluster = [sorted[0]];

    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i] - sorted[i - 1] <= tolerance) {
        currentCluster.push(sorted[i]);
      } else {
        const center = Math.round(currentCluster.reduce((a, b) => a + b, 0) / currentCluster.length);
        clusters.push({ center, count: currentCluster.length });
        currentCluster = [sorted[i]];
      }
    }
    const center = Math.round(currentCluster.reduce((a, b) => a + b, 0) / currentCluster.length);
    clusters.push({ center, count: currentCluster.length });

    return clusters;
  }

  /**
   * Score how likely the layout is a table (0-1).
   */
  _scoreTableLikelihood(rows, columns) {
    let score = 0;

    // More columns = more likely a table
    if (columns.length >= 3) score += 0.3;
    else if (columns.length >= 2) score += 0.15;

    // More rows = more likely a table
    if (rows.length >= 5) score += 0.3;
    else if (rows.length >= 3) score += 0.2;

    // Consistent items per row = more likely a table
    const itemCounts = rows.map(r => r.length);
    const avgItems = itemCounts.reduce((a, b) => a + b, 0) / rows.length;
    const variance = itemCounts.reduce((sum, c) => sum + Math.pow(c - avgItems, 2), 0) / rows.length;
    if (variance < 2) score += 0.3; // Low variance = consistent column count
    else if (variance < 4) score += 0.15;

    // Row heights should be relatively uniform
    if (rows.length >= 3) {
      const heights = [];
      for (let i = 1; i < rows.length; i++) {
        const prevY = rows[i - 1][0].transform[5];
        const currY = rows[i][0].transform[5];
        heights.push(Math.abs(prevY - currY));
      }
      const avgHeight = heights.reduce((a, b) => a + b, 0) / heights.length;
      const heightVariance = heights.reduce((sum, h) => sum + Math.pow(h - avgHeight, 2), 0) / heights.length;
      if (heightVariance / (avgHeight * avgHeight + 1) < 0.3) score += 0.1;
    }

    return Math.min(score, 1);
  }

  /**
   * Build a 2D grid by assigning each text item to its nearest column.
   */
  _buildGrid(rows, columns) {
    return rows.map(row => {
      const cells = new Array(columns.length).fill('');

      for (const item of row) {
        const x = Math.round(item.transform[4]);
        // Find nearest column
        let nearestIdx = 0;
        let nearestDist = Infinity;
        for (let c = 0; c < columns.length; c++) {
          const dist = Math.abs(x - columns[c]);
          if (dist < nearestDist) {
            nearestDist = dist;
            nearestIdx = c;
          }
        }
        // Append to cell (multiple items might map to same cell)
        const text = item.str?.trim() || '';
        cells[nearestIdx] = cells[nearestIdx]
          ? cells[nearestIdx] + ' ' + text
          : text;
      }

      return cells;
    });
  }

  /**
   * Convert a 2D grid to a markdown table.
   */
  _gridToMarkdown(grid) {
    if (grid.length === 0) return '';

    const numCols = grid[0].length;

    // Determine column widths
    const widths = new Array(numCols).fill(3); // minimum 3
    for (const row of grid) {
      for (let c = 0; c < numCols; c++) {
        widths[c] = Math.max(widths[c], (row[c] || '').length);
      }
    }

    const lines = [];

    // Header row (first row of grid)
    const header = grid[0].map((cell, c) => (cell || '').padEnd(widths[c]));
    lines.push('| ' + header.join(' | ') + ' |');

    // Separator
    const separator = widths.map(w => '-'.repeat(w));
    lines.push('| ' + separator.join(' | ') + ' |');

    // Data rows
    for (let r = 1; r < grid.length; r++) {
      const row = grid[r].map((cell, c) => (cell || '').padEnd(widths[c]));
      lines.push('| ' + row.join(' | ') + ' |');
    }

    return lines.join('\n');
  }
}

module.exports = new TableDetector();
