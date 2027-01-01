// client/src/components/app/common/Views/ViewBar.js
// A page's views (hooks/useViews.js), for any page that keeps its filters in its address:
// pick one of your own saved views, keep the page as it is now under a name, remove one,
// and, for whoever manages roles, say that a role opens the page this way.
//   const views = useViews('/issue-analytics');
//   <ViewBar page="/issue-analytics" views={views} user={user} />

// 1. React and React hooks
import React, { useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../../utils/apiClient';
import { errorMessage } from '../../../../i18n/errors';
import { hasPermission } from '../../../../utils/permissions';
import { weekdayName } from '../../../../i18n/format';

// 6. Custom hooks
import { useNotifications } from '../../../../hooks/useNotifications';

// 7. Common components
import Button from '../Button/Button';
import Input, { Select } from '../Input/Input';

const Bar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[3]};

  select, input {
    width: auto;
    min-width: 10rem;
    flex: 0 1 14rem;
  }
`;

// A view's schedule as the one box holds it ('', 'day', 'week:1'), and back
const sendValue = view => (view.send?.every === 'week' ? `week:${view.send.weekday ?? 1}` : view.send?.every || '');
const sendFrom = (value, hour = 7) => (value.startsWith('week:') ? { every: 'week', weekday: Number(value.slice(5)), hour } : { every: value || null, hour });

function ViewBar({ page, views, user = null }) {
  const { t } = useTranslation();
  const { showNotification } = useNotifications();
  const { named, query, apply, save, remove, schedule } = views;
  // 'save': typing a name. 'role': picking the role that opens the page this way.
  const [mode, setMode] = useState(null);
  const [name, setName] = useState('');
  const [roles, setRoles] = useState([]);
  const [busy, setBusy] = useState(false);
  const here = named.find(view => view.query === query);
  const mayRoles = hasPermission(user, 'MANAGE_ROLES');
  // (nothing is kept on the demo: hooks/useViews.js says why)
  if (views.off) return null;

  const run = async (work, said) => {
    setBusy(true);
    try {
      await work();
      if (said) showNotification({ type: 'success', message: said });
      setMode(null);
      setName('');
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'common:views.failed') });
    } finally {
      setBusy(false);
    }
  };
  const forRole = async () => {
    setMode('role');
    const res = await api.rbac.hierarchy.getRolesForDropdown().catch(() => null);
    setRoles(res?.data?.roles || res?.data || []);
  };

  return (
    <Bar data-testid="view-bar">
      {named.length > 0 && (
        <Select aria-label={t('views.mine')} value={here?._id || ''} disabled={busy} onChange={(event) => { const picked = named.find(view => view._id === event.target.value); if (picked) apply(picked.query); }}>
          <option value="">{t('views.mine')}</option>
          {named.map(view => <option key={view._id} value={view._id}>{view.name}</option>)}
        </Select>
      )}
      {mode === 'save' && (
        <>
          <Input aria-label={t('views.name')} placeholder={t('views.name')} value={name} maxLength={60} disabled={busy} onChange={event => setName(event.target.value)} />
          <Button type="button" $size="sm" disabled={busy || !name.trim()} onClick={() => run(() => save(name.trim()), t('views.kept'))}>{t('views.keep')}</Button>
        </>
      )}
      {mode === 'role' && (
        <Select aria-label={t('views.forRole')} value="" disabled={busy} onChange={event => event.target.value && run(() => api.views.setRoleDefault(page, event.target.value, query), t('views.roleKept'))}>
          <option value="">{t('views.pickRole')}</option>
          {roles.map(role => <option key={role._id || role.id} value={role._id || role.id}>{role.name}</option>)}
        </Select>
      )}
      {!mode && <Button type="button" $variant="outline" $size="sm" disabled={busy} onClick={() => setMode('save')}>{t('views.save')}</Button>}
      {!mode && here && <Button type="button" $variant="ghost" $size="sm" disabled={busy} onClick={() => run(() => remove(here._id), t('views.removed'))}>{t('views.remove')}</Button>}
      {/* A view of one's own can be sent to its owner: every day, or every week on a day, at an hour of the plant's clock */}
      {!mode && here && (
        <>
          <Select aria-label={t('views.send')} value={sendValue(here)} disabled={busy} onChange={event => run(() => schedule(here._id, sendFrom(event.target.value, here.send?.hour)), t('views.sendKept'))}>
            <option value="">{t('views.sendNever')}</option>
            <option value="day">{t('views.sendDaily')}</option>
            {[1, 2, 3, 4, 5, 6, 0].map(day => <option key={day} value={`week:${day}`}>{t('views.sendWeekly', { day: weekdayName(day) })}</option>)}
          </Select>
          {here.send?.every && (
            <Select aria-label={t('views.sendAt')} value={String(here.send.hour ?? 7)} disabled={busy} onChange={event => run(() => schedule(here._id, { every: here.send.every, weekday: here.send.weekday, hour: Number(event.target.value) }), t('views.sendKept'))}>
              {Array.from({ length: 24 }, (unused, hour) => <option key={hour} value={hour}>{t('views.sendHour', { hour: String(hour).padStart(2, '0') })}</option>)}
            </Select>
          )}
        </>
      )}
      {!mode && mayRoles && <Button type="button" $variant="ghost" $size="sm" disabled={busy} onClick={forRole}>{t('views.forRole')}</Button>}
      {mode && <Button type="button" $variant="ghost" $size="sm" disabled={busy} onClick={() => { setMode(null); setName(''); }}>{t('views.cancel')}</Button>}
    </Bar>
  );
}

ViewBar.propTypes = {
  // The page's path as its module declares it
  page: PropTypes.string.isRequired,
  // What useViews(page) gives
  views: PropTypes.object.isRequired,
  user: PropTypes.object
};

export default ViewBar;
