// client/src/components/app/SMED/ChangeoverChecks.js
// A changeover's checklist. It is a check the changeover asked for as it started (the
// server's services/checkService.js), so this shows the checks' own screens: the open one
// to work through, a finished one to read.

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';

// 7. Common components
import { AnswerList, DashboardSection, EmptyState, LoadingSpinner, SectionTitle, SecondaryText } from '../common';

// 9. Local/child components
import DoCheck from '../Checks/DoCheck';

function ChangeoverChecks({ checkIds, me, onChanged, onClose }) {
  const { t } = useTranslation('issues');
  const [checks, setChecks] = useState(null);
  const ids = checkIds.join(',');

  const load = useCallback(async () => {
    const found = await Promise.all(ids.split(',').filter(Boolean).map(id => api.checks.get(id).then(res => res?.data).catch(() => null)));
    setChecks(found.filter(Boolean));
  }, [ids]);
  useEffect(() => { load(); }, [load]);

  if (!checks) return <LoadingSpinner />;
  if (!checks.length) return <EmptyState titleAs="h2" title={t('checks.noneDone')} message="" />;
  const put = check => setChecks(prev => prev.map(one => (one._id === check._id ? check : one)));

  return (
    <div data-testid="changeover-checks">
      {checks.map(check => (check.state === 'open' ? (
        <DoCheck key={check._id} check={check} me={me} onChanged={(now) => { if (now) put(now); onChanged(); }} onClose={onClose} />
      ) : (
        <DashboardSection key={check._id} data-check={check._id}>
          <SectionTitle>{check.name}</SectionTitle>
          {check.state === 'missed'
            ? <SecondaryText>{check.missedReason}</SecondaryText>
            : <AnswerList answers={check.answers} fields={check.asked} />}
        </DashboardSection>
      )))}
    </div>
  );
}

ChangeoverChecks.propTypes = {
  // The checks the changeover asked for
  checkIds: PropTypes.arrayOf(PropTypes.string).isRequired,
  // The id of the person signed in
  me: PropTypes.string,
  // Something was answered or finished: the list behind reloads
  onChanged: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired
};

export default ChangeoverChecks;
