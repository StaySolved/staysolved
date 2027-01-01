// client/src/hooks/useColorMode.js
// The light or dark choice of this browser (utils/colorMode.js), for the theme provider
// and the picker in the user menu.

import { useSyncExternalStore } from 'react';
import { getColorMode, getResolvedColorMode, setColorMode, subscribeColorMode } from '../utils/colorMode';

/**
 * @returns {{ mode: 'system'|'light'|'dark', resolved: 'light'|'dark', setMode: Function }}
 */
export function useColorMode() {
  const mode = useSyncExternalStore(subscribeColorMode, getColorMode);
  const resolved = useSyncExternalStore(subscribeColorMode, getResolvedColorMode);
  return { mode, resolved, setMode: setColorMode };
}

export default useColorMode;
