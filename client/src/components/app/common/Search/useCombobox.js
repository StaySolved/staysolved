// client/src/components/app/common/Search/useCombobox.js
// A search box with a list under it that works from the keyboard and reads well to screen
// readers: Down and Up move through the list (opening it first),
// Enter picks, Escape closes the list (not the window around it), and Tab or a click
// elsewhere closes it, so it never covers the next field. The input is a combobox, the
// list a listbox, each item an option. Picking with the mouse keeps the focus in the box.
//
//   const combo = useCombobox({ open, setOpen, count: items.length, onPick: i => pick(items[i]) });
//   <SearchableSelect ref={combo.containerRef}>
//     <SearchInput {...combo.inputProps} ... />
//     {open && <DropdownList {...combo.listProps}>
//       {items.map((item, i) => <DropdownItem key=... {...combo.optionProps(i, isPicked)}>...)}
//     </DropdownList>}

import { useCallback, useEffect, useId, useRef, useState } from 'react';

/**
 * @param {Object} options
 * @param {boolean} options.open - whether the list shows
 * @param {(open: boolean) => void} options.setOpen
 * @param {number} options.count - how many options the list has now
 * @param {(index: number) => void} options.onPick - an option was picked
 * @param {boolean} [options.multiple] - several can be picked; the list stays open after a pick
 */
export function useCombobox({ open, setOpen, count, onPick, multiple = false }) {
  const listId = `combo-${useId().replace(/:/g, '')}`;
  const [active, setActive] = useState(-1);
  const containerRef = useRef(null);

  // A new list (typing, opening) starts with nothing highlighted
  useEffect(() => { setActive(-1); }, [count, open]);

  const optionId = index => `${listId}-${index}`;

  // Keep the highlighted option in view
  useEffect(() => {
    if (open && active >= 0) document.getElementById(optionId(active))?.scrollIntoView?.({ block: 'nearest' });
  }, [open, active]); // eslint-disable-line react-hooks/exhaustive-deps

  // A click anywhere outside closes the list
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
    };
  }, [open, setOpen]);

  const onKeyDown = useCallback((event) => {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        if (!open) { setOpen(true); return; }
        setActive(i => (count === 0 ? -1 : (i + 1) % count));
        break;
      case 'ArrowUp':
        event.preventDefault();
        if (!open) { setOpen(true); return; }
        setActive(i => (count === 0 ? -1 : (i <= 0 ? count - 1 : i - 1)));
        break;
      case 'Enter':
        if (open && active >= 0 && active < count) {
          event.preventDefault();
          onPick(active);
        }
        break;
      case 'Escape':
        if (open) {
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
        }
        break;
      case 'Tab':
        if (open) setOpen(false);
        break;
      default:
    }
  }, [open, setOpen, count, active, onPick]);

  // Focus leaving the box (and its list) closes the list
  const onBlur = useCallback((event) => {
    if (open && !containerRef.current?.contains(event.relatedTarget)) setOpen(false);
  }, [open, setOpen]);

  return {
    containerRef,
    inputProps: {
      role: 'combobox',
      'aria-expanded': open,
      'aria-controls': listId,
      'aria-autocomplete': 'list',
      'aria-activedescendant': open && active >= 0 ? optionId(active) : undefined,
      autoComplete: 'off',
      onKeyDown,
      onBlur
    },
    listProps: { id: listId, role: 'listbox', 'aria-multiselectable': multiple || undefined },
    optionProps: (index, selected = false) => ({
      id: optionId(index),
      role: 'option',
      // One pick: the highlighted option is the one Enter takes. Several: what is picked
      'aria-selected': multiple ? selected : (selected || index === active),
      $active: index === active,
      // Keep the focus in the box when an option is pressed
      onMouseDown: event => event.preventDefault()
    })
  };
}

export default useCombobox;
