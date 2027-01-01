// client/src/components/app/Actions/index.js
// Actions: what is to be done, by whom and by when (the server's services/actionService.js).
// The page lists a person's own, what is overdue, what was passed up, and for those who see
// the plant's actions every open one; parked and closed ones sit in lists of their own.
// Anyone adds an action for themselves; someone who manages actions adds one for another.

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { hasPermission } from '../../../utils/permissions';
import { errorMessage } from '../../../i18n/errors';

// 6. Custom hooks
import { useNotifications } from '../../../hooks/useNotifications';

// 7. Common components
import {
  Content, DashboardSection, EmptyState, LoadingSpinner, PageContainer, PageTitle, Tab, TabList
} from '../common';

// 9. Local/child components
import ActionCard from './ActionCard';
import NewAction, { ACTION_STEPS } from './NewAction';

function Actions({ user }) {
  const { t } = useTranslation('issues');
  const { showNotification } = useNotifications();
  const seesAll = hasPermission(user, 'VIEW_ACTIONS') || hasPermission(user, 'MANAGE_ACTIONS');
  const canManage = hasPermission(user, 'MANAGE_ACTIONS');
  const lists = ['mine', 'overdue', 'passed_up', ...(seesAll ? ['all'] : []), 'parked', 'closed'];

  const [list, setList] = useState('mine');
  const [actions, setActions] = useState(null);
  const [counts, setCounts] = useState({});
  const [people, setPeople] = useState([]);

  const read = useCallback(async (which) => {
    try {
      const [listed, counted] = await Promise.all([api.actions.list(which), api.actions.counts()]);
      setActions(listed.data?.actions || []);
      setCounts(counted.data || {});
    } catch (error) {
      setActions([]);
      showNotification({ type: 'error', message: errorMessage(error, 'issues:actions.loadFailed') });
    }
  }, [showNotification]);
  useEffect(() => { read(list); }, [read, list]);
  useEffect(() => {
    let cancelled = false;
    api.forms.people().then((res) => { if (!cancelled) setPeople(res?.data?.people || []); }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // One step on one action; the lists are read again, since a step can move it between them
  const act = async (action, step, body) => {
    try {
      const res = await ACTION_STEPS[step](action._id, body);
      if (step === 'open') {
        // Only what opening changed (who saw it) is put back; the list stays as it is
        setActions(all => (all || []).map(one => (one._id === action._id ? { ...one, passedUp: res.data?.passedUp || one.passedUp } : one)));
        return true;
      }
      await read(list);
      return true;
    } catch (error) {
      if (step !== 'open') showNotification({ type: 'error', message: errorMessage(error, 'issues:actions.failed') });
      return false;
    }
  };

  const countOf = { mine: counts.mine, overdue: counts.overdue, passed_up: counts.passedUp };

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('actions.title')}</PageTitle>

        <NewAction canManage={canManage} people={people} me={user?.id} onAdded={() => read(list)} />

        <TabList role="tablist">
          {lists.map(one => (
            <Tab key={one} type="button" role="tab" $active={list === one} aria-selected={list === one} onClick={() => setList(one)}>
              {t(`actions.lists.${one}`)}{countOf[one] ? ` (${countOf[one]})` : ''}
            </Tab>
          ))}
        </TabList>

        <DashboardSection data-testid="action-list">
          {actions === null && <LoadingSpinner />}
          {actions?.length === 0 && <EmptyState titleAs="h2" title={t(`actions.empty.${list}`)} />}
          {(actions || []).map(action => (
            <ActionCard key={action._id} action={action} me={user?.id} canManage={canManage} people={people} onAct={act} />
          ))}
        </DashboardSection>
      </Content>
    </PageContainer>
  );
}

Actions.propTypes = {
  user: PropTypes.object
};

export default Actions;
