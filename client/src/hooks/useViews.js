// client/src/hooks/useViews.js
// Views of a page that keeps its filters in its address (the server's
// services/viewService.js). The page is opened the way the person left it (or, the first
// time, the way their role opens it); how they leave it is kept as they go; and they keep
// views of their own by name. A link that arrives with filters of its own is left as it is.

import { useState, useEffect, useCallback, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../utils/apiClient';
import { usePlantSettings } from '../components/app/context/PlantSettingsContext';

const KEEP_AFTER_MS = 800;
// A query in a steady order, with no "?", as the server keeps one
const steady = (search) => { const params = new URLSearchParams(search.replace(/^\?/, '')); params.sort(); return params.toString(); };

/**
 * @param {string} page - the page's path as its module declares it ("/issue-analytics")
 * @returns {{ ready: boolean, off: boolean, named: Object[], query: string, apply: Function, save: Function, remove: Function }}
 *   ready: the page has been opened the way it should be (draw the filters after this)
 */
export function useViews(page) {
  const { search } = useLocation();
  const navigate = useNavigate();
  // On the demo site every visitor signs in as the same few people, so nothing is kept there:
  // one visitor would open a page the way a stranger left it
  const { demoLocked } = usePlantSettings();
  const [named, setNamed] = useState([]);
  // undefined until the views have come; then the query the page was opened on (null: as it
  // arrived). The router moves the address a moment after it is told to, so the page is ready
  // only once its address says that query: a page writing its own filters into the address
  // before then would write over the view it was opened on.
  const [opening, setOpening] = useState(undefined);
  const [opened, setOpened] = useState(false);
  const query = steady(search);
  const arrived = useRef(query);
  const ready = opened || (opening !== undefined && (opening === null || query === opening));
  useEffect(() => { if (ready && !opened) setOpened(true); }, [ready, opened]);
  const setReady = useCallback(() => setOpening(null), []);

  const apply = useCallback(next => navigate({ search: next ? `?${next}` : '' }, { replace: true }), [navigate]);

  // Opened: the person's views, and the page the way they left it
  useEffect(() => {
    if (demoLocked) { setReady(); return undefined; }
    let cancelled = false;
    api.views.forPage(page).then((res) => {
      if (cancelled) return;
      const { named: mine = [], last = null, roleDefault = null } = res?.data || {};
      setNamed(mine);
      // (a link that came with filters keeps them)
      const open = last !== null ? last : roleDefault;
      if (!arrived.current && open) {
        apply(open);
        setOpening(steady(open));
      } else {
        setReady();
      }
    }).catch(() => { if (!cancelled) setReady(); });
    return () => { cancelled = true; };
  }, [page, apply, demoLocked, setReady]);

  // Left this way: kept a moment after the last change
  useEffect(() => {
    if (!ready || demoLocked) return undefined;
    const timer = setTimeout(() => { api.views.leave(page, query).catch(() => {}); }, KEEP_AFTER_MS);
    return () => clearTimeout(timer);
  }, [ready, page, query, demoLocked]);

  const save = useCallback(async (name) => {
    const res = await api.views.save(page, name, query);
    setNamed(prev => [...prev.filter(view => view.name !== res.data.name), res.data].sort((a, b) => a.name.localeCompare(b.name)));
    return res.data;
  }, [page, query]);

  const remove = useCallback(async (id) => {
    await api.views.remove(id);
    setNamed(prev => prev.filter(view => view._id !== id));
  }, []);

  /** Say when one of the person's views is sent to them */
  const schedule = useCallback(async (id, when) => {
    const res = await api.views.schedule(id, when);
    setNamed(prev => prev.map(view => (view._id === id ? { ...view, send: res.data.send } : view)));
  }, []);

  return { ready, off: Boolean(demoLocked), named, query, apply, save, remove, schedule };
}

export default useViews;
