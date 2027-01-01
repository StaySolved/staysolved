// client/src/components/app/IssueAnalytics/components/ParetoChart.test.js
// The Pareto chart's names go on lines, whole: a cause cut to "Oven belt worn or out of…"
// left it unsaid in a demo. The chart leaves room under its bars for the longest of them.

import { axisRoom, wrapLabel } from './ParetoChart';

describe('a name on the Pareto chart', () => {
  it('is broken at its spaces into lines, every word kept', () => {
    expect(wrapLabel('Oven belt worn or out of tension')).toEqual(['Oven belt worn or', 'out of tension']);
    expect(wrapLabel('Product jam')).toEqual(['Product jam']);
  });

  it('keeps a long word whole, and gets longer lines of about one length where it does not fit', () => {
    expect(wrapLabel('Supercalifragilisticexpialidocious sensor')).toEqual(['Supercalifragilisticexpialidocious', 'sensor']);
    expect(wrapLabel('one two three four five six seven eight nine ten eleven twelve', 10, 3))
      .toEqual(['one two three four', 'five six seven eight', 'nine ten eleven twelve']);
    expect(wrapLabel('Die not up to temperature after a changeover', 24, 2)).toEqual(['Die not up to temperature', 'after a changeover']);
  });

  it('has the usual room under the bars, and more where a name is longer', () => {
    const steep = { angle: -60, letters: 24, lines: 2, height: 160 };
    expect(axisRoom(['Worn infeed guide', 'Dirty or misaligned sensor'], steep)).toBe(160);
    expect(axisRoom([], steep)).toBe(160);
    const long = 'Temperature controller not set back after the last changeover of the night';
    const longest = Math.max(...wrapLabel(long, 24, 2).map(line => line.length));
    // At this angle a letter of 12 pixels' height takes over 5 pixels down
    expect(axisRoom(['Worn infeed guide', long], steep)).toBeGreaterThan(longest * 5);
    expect(axisRoom(['Worn infeed guide', long], steep)).toBeGreaterThan(160);
  });
});
