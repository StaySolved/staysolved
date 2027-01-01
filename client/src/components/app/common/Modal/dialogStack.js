// client/src/components/app/common/Modal/dialogStack.js
// The windows open right now, newest last, for Modal.Background.
// One keyboard listener serves them all:
// - Escape closes only the window on top (it called that window's close, the same as a tap
//   on its backdrop), unless an open list inside it takes Escape first.
// - Tab and Shift+Tab stay inside the window on top.

const stack = [];

const FOCUSABLE = [
  'a[href]', 'button:not([disabled])', 'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])', 'textarea:not([disabled])', '[tabindex]:not([tabindex="-1"])'
].join(',');

/** The controls inside a window that Tab can reach, in order */
function focusables(element) {
  return [...element.querySelectorAll(FOCUSABLE)]
    .filter(el => el.offsetParent !== null || el === document.activeElement);
}

/** The window on top: the newest backdrop whose element is still on the page */
export const topDialog = () => {
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    if (stack[i].element?.isConnected) return stack[i];
  }
  return null;
};

function onKeyDown(event) {
  const top = topDialog();
  if (!top) return;

  if (event.key === 'Escape') {
    // An open list (a combobox) closes itself first
    if (event.target?.closest?.('[aria-expanded="true"]')) return;
    event.preventDefault();
    // Only the top window reacts; the ones below don't see this Escape at all
    event.stopImmediatePropagation();
    top.close?.();
    return;
  }

  if (event.key === 'Tab') {
    const items = focusables(top.element);
    if (items.length === 0) {
      event.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const inside = top.element.contains(document.activeElement);
    if (!inside) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    } else if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
}

/**
 * Adds a window to the stack. Returns the function that takes it off.
 * @param {{ element: HTMLElement, close?: () => void }} entry - close is read at call time
 */
export function pushDialog(entry) {
  if (stack.length === 0) document.addEventListener('keydown', onKeyDown, true);
  stack.push(entry);
  return () => {
    const index = stack.indexOf(entry);
    if (index > -1) stack.splice(index, 1);
    if (stack.length === 0) document.removeEventListener('keydown', onKeyDown, true);
  };
}
