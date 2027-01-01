// client/src/components/app/People/ReportToNobody.js
// For whoever sets the plant up: the people who report to nobody. Nobody is set for them,
// and nobody in the role above theirs shares their crew or an area. The plant's top person
// is one of them by right; the rest are worth a look.

// 1. React and React hooks
import React, { useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';

// 7. Common components
import { MessageBanner, Button } from '../common';

// How many names are said before "Show all"
const FIRST = 8;

function ReportToNobody({ refreshKey = 0 }) {
  const { t } = useTranslation('admin');
  const [people, setPeople] = useState([]);
  const [all, setAll] = useState(false);

  useEffect(() => {
    let alive = true;
    api.users.reportToNobody()
      .then((res) => { if (alive) setPeople(res.data?.people || []); })
      .catch(() => { if (alive) setPeople([]); });
    return () => { alive = false; };
  }, [refreshKey]);

  if (!people.length) return null;
  const shown = all ? people : people.slice(0, FIRST);
  return (
    <MessageBanner $variant="info" role="status" data-testid="report-to-nobody">
      <strong>{t('reportToNobody.title', { count: people.length })}</strong>{' '}
      {shown.map(person => person.name).join(', ')}
      {people.length > shown.length && (
        <>
          {' '}
          <Button type="button" $variant="ghost" $size="sm" onClick={() => setAll(true)}>{t('reportToNobody.showAll', { count: people.length - shown.length })}</Button>
        </>
      )}
      <div>{t('reportToNobody.help')}</div>
    </MessageBanner>
  );
}

ReportToNobody.propTypes = {
  // Changes when the list of people was saved, to read the answer again
  refreshKey: PropTypes.number
};

export default ReportToNobody;
