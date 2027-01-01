// client/src/utils/pressable.js
// Something that is not a button but opens, picks or expands something when clicked (a card,
// a row, a heading that folds): spread pressable(onPress) on it, in place of onClick, and it
// is a button to a keyboard and a screen reader too: reached with Tab, said as a button,
// pressed with Enter or Space. A real <button> needs none of this; use one where you can.

/**
 * @param {(event: Event) => void} onPress - what a click, Enter or Space does
 * @returns {{ role: string, tabIndex: number, onClick: Function, onKeyDown: Function }}
 */
export const pressable = onPress => ({
  role: 'button',
  tabIndex: 0,
  onClick: onPress,
  onKeyDown: (event) => {
    // Only the element itself: a key pressed in a field or button inside it is that one's
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onPress(event);
    }
  }
});
