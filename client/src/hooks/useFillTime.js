// client/src/hooks/useFillTime.js
// How long a form took to fill: from the first thing touched in it to its save. The form's
// save sends it as `fillSeconds`, and Plant Settings > Forms says how long each form takes
// (the middle of the times of the last 30 days; no person is kept with a time).
//   const fill = useFillTime();
//   <Form {...fill.watch}> ... </Form>
//   send({ ...values, fillSeconds: fill.seconds() });   then fill.reset()

import { useMemo, useRef } from 'react';

export function useFillTime() {
  const startedAt = useRef(null);
  return useMemo(() => {
    const start = () => { if (!startedAt.current) startedAt.current = Date.now(); };
    return {
      // Spread on the element that holds the form's fields
      watch: { onInputCapture: start, onChangeCapture: start, onClickCapture: start },
      /** Whole seconds since the form was first touched; undefined where it never was */
      seconds: () => (startedAt.current ? Math.max(1, Math.round((Date.now() - startedAt.current) / 1000)) : undefined),
      reset: () => { startedAt.current = null; }
    };
  }, []);
}
