// client/src/components/app/common/Form/LabelledGroup.js
// The box a label and its field sit in (FormGroup, FilterGroup). It links the two wherever
// the label has no htmlFor of its own, so a screen reader reads the label with the field and
// a tap on the label puts the cursor in it. One place, so every form in every module gets it.

// 1. React and React hooks
import React, { useEffect, useId, useRef } from 'react';

// Tick boxes and option buttons carry their own label per option; files have a button
const FIELDS = 'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]), select, textarea';
const hasName = field => field.getAttribute('aria-label') || field.getAttribute('aria-labelledby');

const LabelledGroup = React.forwardRef(function LabelledGroup(props, forwardedRef) {
  const ref = useRef(null);
  const id = useId();

  // After every render, because the fields inside can come and go
  useEffect(() => {
    const group = ref.current;
    if (!group) return;
    const mine = element => element.closest('[data-labelled-group]') === group;
    const label = [...group.querySelectorAll('label')].find(mine);
    if (!label || label.htmlFor) return;
    const fields = [...group.querySelectorAll(FIELDS)].filter(field => mine(field) && !label.contains(field) && !hasName(field));
    if (!fields.length) return;
    const [first, ...rest] = fields;
    if (!first.id) first.id = `${id}field`;
    label.htmlFor = first.id;
    // A second field under the same label (a date range) is named by it too
    if (rest.length) {
      if (!label.id) label.id = `${id}label`;
      rest.forEach(field => field.setAttribute('aria-labelledby', label.id));
    }
  });

  const setRef = (node) => {
    ref.current = node;
    if (typeof forwardedRef === 'function') forwardedRef(node);
    else if (forwardedRef) forwardedRef.current = node;
  };

  return <div data-labelled-group="" ref={setRef} {...props} />;
});

export default LabelledGroup;
