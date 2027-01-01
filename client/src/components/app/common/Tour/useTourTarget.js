// client/src/components/app/common/Tour/useTourTarget.js
// Where a tour's stop is on the page, and where its card goes so it never covers that.
// The target is measured often, because pages load and scroll after a stop opens. Once per
// stop it is scrolled into view; if the card then covers it, the card changes sides, the
// page scrolls the target clear, or the card goes to the top. Used with TourCard.

import { useState, useEffect, useRef } from 'react';

// Space kept between the card and what it points at
const CLEARANCE = 16;

/** The nearest box that scrolls (the app scrolls inside its layout, not the window) */
function scrollBox(element) {
  for (let box = element?.parentElement; box; box = box.parentElement) {
    const { overflowY } = getComputedStyle(box);
    if (/(auto|scroll)/.test(overflowY) && box.scrollHeight > box.clientHeight) return box;
  }
  return document.scrollingElement;
}

/**
 * Room below the page's content, as tall as the card, so a target near the end of a short
 * page can still scroll up clear of the card. Returns the function that removes it.
 */
function makeRoom(box, height) {
  if (!box || box.dataset.tourRoom !== undefined) return () => {};
  box.dataset.tourRoom = box.style.paddingBottom;
  box.style.paddingBottom = `${height}px`;
  return () => {
    box.style.paddingBottom = box.dataset.tourRoom;
    delete box.dataset.tourRoom;
  };
}

const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

// Where TourCard puts the card: this far from the side, and from the bottom when not raised
const CARD_SIDE = 40;
const CARD_BOTTOM = 36;

/** How much of a box another covers, in square pixels */
const coveredArea = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
  * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/** Of the card's four corners, the one where it covers least of the target */
export function leastCovered(box, card, raisedTop) {
  const { innerWidth, innerHeight } = window;
  const corners = [['right', false], ['left', false], ['right', true], ['left', true]].map(([side, raised]) => {
    const left = side === 'left' ? CARD_SIDE : innerWidth - CARD_SIDE - card.width;
    const top = raised ? raisedTop : innerHeight - CARD_BOTTOM - card.height;
    return { side, raised, area: coveredArea(box, { left, right: left + card.width, top, bottom: top + card.height }) };
  });
  return corners.reduce((best, corner) => (corner.area < best.area ? corner : best));
}

/**
 * @param {Object} options
 * @param {boolean} options.active - a stop is showing
 * @param {string} options.stopKey - changes when the stop or its page does
 * @param {() => Element|null} options.find - the element the stop points at, if it is on the page
 * @param {'left'|'right'} [options.side] - the side the stop asks for, where the card covers least
 * @param {number} options.raisedTop - how far down the bars at the top reach
 * @returns {{ rect: DOMRect|null, side: string, raised: boolean, cardRef: Object }}
 */
export function useTourTarget({ active, stopKey, find, side: asked = 'right', raisedTop }) {
  const [rect, setRect] = useState(null);
  const [side, setSide] = useState('right');
  const [raised, setRaised] = useState(false);
  const cardRef = useRef(null);
  const shownRef = useRef(null);
  // 0: not moved yet for this stop; 1: scrolled or switched sides; 2: raised to the top
  const movedRef = useRef(0);
  const removeRoomRef = useRef(() => {});
  // The stop's own way of finding its target, as it is on this render
  const findRef = useRef(find);
  findRef.current = find;
  const askedRef = useRef(asked);
  askedRef.current = asked;

  useEffect(() => {
    if (!active) { setRect(null); return undefined; }
    const measure = () => {
      const target = findRef.current();
      if (!target) { setRect(null); return; }
      // Once per stop: bring the target into view, then keep the card off it (one move)
      if (shownRef.current !== stopKey) {
        shownRef.current = stopKey;
        movedRef.current = 0;
        removeRoomRef.current();
        removeRoomRef.current = () => {};
        setRaised(false);
        setSide(askedRef.current || 'right');
        target.scrollIntoView({ block: 'center' });
        // A target taller than the screen's middle mustn't start under the bars at the top
        const top = target.getBoundingClientRect().top;
        if (top < raisedTop) scrollBox(target).scrollBy(0, top - raisedTop);
      }
      const box = target.getBoundingClientRect();
      const card = cardRef.current?.getBoundingClientRect();
      if (card && overlaps(box, card)) {
        if (movedRef.current === 0) {
          movedRef.current = 1;
          // Wide targets scroll up above the card when they fit between it and the bars at the
          // top (never under them); narrow ones get the card on the other side
          if (box.width > window.innerWidth * 0.55) {
            if (box.height + CLEARANCE <= card.top - raisedTop) {
              const scroller = scrollBox(target);
              removeRoomRef.current = makeRoom(scroller, card.height + 2 * CLEARANCE);
              scroller.scrollBy(0, box.bottom - card.top + CLEARANCE);
            }
          } else {
            setSide(value => (value === 'right' ? 'left' : 'right'));
          }
        } else if (movedRef.current === 1) {
          // Still covered: the card goes to the top when the target fits below it. A target
          // too tall for both keeps the card at the bottom, over the least of it.
          movedRef.current = 2;
          const below = raisedTop + card.height + CLEARANCE;
          if (box.height + CLEARANCE <= window.innerHeight - below) {
            setRaised(true);
            scrollBox(target).scrollBy(0, box.top - below);
          } else {
            // Too tall for both: the corner that covers least of it (a wide chart keeps its
            // legend and title; the card goes over the emptiest corner)
            const corner = leastCovered(box, card, raisedTop);
            setSide(corner.side);
            setRaised(corner.raised);
          }
        }
      }
      setRect(target.getBoundingClientRect());
    };
    measure();
    const timer = setInterval(measure, 400);
    window.addEventListener('resize', measure);
    return () => { clearInterval(timer); window.removeEventListener('resize', measure); };
  }, [active, stopKey, raisedTop]);

  // The room below the page goes when the tour ends
  useEffect(() => () => removeRoomRef.current(), []);
  useEffect(() => { if (!active) removeRoomRef.current(); }, [active]);

  return { rect, side, raised, cardRef };
}

export default useTourTarget;
