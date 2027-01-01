// client/src/utils/boardAreas.js
// The board's lines by area. An area is a node of the plant's tree above its lines; the
// server gives each line its area (or none). A plant with no areas gets one group with no
// name: the board as it is without areas.

// A board of up to this many lines shows every area open: there is room, and each card's
// "Report a problem" is one tap away. Above it, an area with nothing open starts folded, so
// a plant of sixty lines sees the ones that need someone.
export const FOLD_QUIET_ABOVE = 12;

/** Whether a quiet area starts folded on a board of these lines */
export const foldsQuietAreas = lines => lines.length > FOLD_QUIET_ABOVE;

/** A line has something open on it: reported, being worked on, or waiting on a long-term fix */
const hasSomethingOpen = line => (line.openIssuesCount || 0) + (line.inProgressIssuesCount || 0) + (line.longTermIssuesCount || 0) > 0;

/**
 * @param {object[]} lines - in the order the board shows them
 * @param {string[]} [mine] - the ids of the person's own areas: those come first, and are
 *   never folded for being quiet
 * @returns {{ id: string, area: object|null, lines: object[], open: number, quiet: boolean }[]}
 *   areas in the plant's order (then by name), the lines of no area last; inside a group the
 *   lines keep the order they came in. `quiet` is an area with nothing open: a big board folds it.
 */
export const linesByArea = (lines, mine = []) => {
  // (the person's own areas come first, and are not folded for being quiet)
  const own = new Set(mine.map(String));
  const groups = new Map();
  lines.forEach((line) => {
    const id = line.area?._id ? String(line.area._id) : '';
    if (!groups.has(id)) groups.set(id, { id, area: line.area || null, lines: [] });
    groups.get(id).lines.push(line);
  });
  return [...groups.values()]
    .sort((a, b) => {
      if (own.has(a.id) !== own.has(b.id)) return own.has(a.id) ? -1 : 1;
      if (!a.area || !b.area) return a.area ? -1 : b.area ? 1 : 0;
      return (a.area.order || 0) - (b.area.order || 0) || (a.area.name || '').localeCompare(b.area.name || '');
    })
    .map((group) => {
      const open = group.lines.filter(hasSomethingOpen).length;
      return { ...group, open, mine: own.has(group.id), quiet: open === 0 && !own.has(group.id) };
    });
};
