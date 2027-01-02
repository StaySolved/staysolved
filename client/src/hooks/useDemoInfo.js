// client/src/hooks/useDemoInfo.js
// The demo site's plant, one-click sign-ins, other plants' sites and links (GET /api/demo),
// shared by the public pages, the demo bar and the demo tour. Fetched once per page load.
// { enabled: false } off the demo site.

import { useState, useEffect } from 'react';
import { api } from '../utils/apiClient';

let demoRequest = null;

/** Ask again the next time (a test starts with nothing kept from the one before it) */
export function clearDemoInfo() {
  demoRequest = null;
}

export function useDemoInfo() {
  const [demo, setDemo] = useState(null);
  useEffect(() => {
    let active = true;
    demoRequest = demoRequest || api.demo.get()
      .then(res => res?.data || { enabled: false })
      .catch(() => ({ enabled: false }));
    demoRequest.then((data) => { if (active) setDemo(data); });
    return () => { active = false; };
  }, []);
  return demo;
}

export default useDemoInfo;
