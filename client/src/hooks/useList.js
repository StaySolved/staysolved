// client/src/hooks/useList.js
// One of the plant's lists (the server's services/listService.js), read once for the app
// and kept. The set-up page reads them again after a change.
//   const { entries, nameOf, meansOf } = useList('dispositions');
//   entries        what is offered now, in order: [{ key, name, names, means }]
//   nameOf(key)    the name of an entry in the person's language, a switched-off one too
//                  (a record keeps naming what it used); the key itself when it is unknown
//   meansOf(key)   what an entry counts as, where the list has fixed meanings

import { useCallback, useEffect, useState } from 'react';

import { api } from '../utils/apiClient';
import { useLocalName } from './index';

let cache = null;
let pending = null;
const listeners = new Set();

/** Forget what was read (a test starts with none) */
export function clearListsCache() {
  cache = null;
  pending = null;
}

/** Read the lists; with `again`, from the server even when they are already here */
export function loadLists(again = false) {
  if (cache && !again) return Promise.resolve(cache);
  if (!pending || again) {
    pending = api.lists.getAll()
      .then((res) => {
        cache = res?.data?.lists || [];
        listeners.forEach(tell => tell(cache));
        return cache;
      })
      .catch(() => { pending = null; return []; });
  }
  return pending;
}

/** Every list (for a form whose fields choose from the plant's lists): [{ key, name, entries }] */
export function useLists() {
  const [lists, setLists] = useState(cache || []);
  useEffect(() => {
    listeners.add(setLists);
    loadLists().then(read => setLists(read));
    return () => { listeners.delete(setLists); };
  }, []);
  return lists;
}

export function useList(key) {
  const localName = useLocalName();
  const [lists, setLists] = useState(cache || []);
  useEffect(() => {
    listeners.add(setLists);
    loadLists().then(read => setLists(read));
    return () => { listeners.delete(setLists); };
  }, []);
  const all = lists.find(list => list.key === key)?.entries || [];
  const nameOf = useCallback((entryKey) => {
    const entry = all.find(one => one.key === entryKey);
    return entry ? localName(entry, 'name') : entryKey || '';
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lists, key, localName]);
  const meansOf = useCallback(entryKey => all.find(one => one.key === entryKey)?.means || null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lists, key]);
  return { entries: all.filter(entry => entry.isActive), nameOf, meansOf };
}

export default useList;
