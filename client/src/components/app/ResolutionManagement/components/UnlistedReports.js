// client/src/components/app/ResolutionManagement/components/UnlistedReports.js
// Problems reported as "something else": in the person's own words, or as a photo alone,
// because nothing in the plant's list fitted. Whoever keeps the list makes each one a
// problem: one that is in the list already, or a new one named from the words. The issue
// then counts with that problem's. Shown above the problem list while there are any.

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../../utils/apiClient';
import { errorMessage } from '../../../../i18n/errors';
import { formatDate } from '../../../../i18n/format';

// 6. Custom hooks
import { useLocalName } from '../../../../hooks';
import { useNotifications } from '../../../../hooks/useNotifications';

// 7. Common components
import { Button, ButtonGroup, HelperText, Input, MessageBanner, SecondaryText, Select } from '../../common';

const Report = styled.div`
  padding: ${({ theme }) => `${theme.spacing[3]} 0`};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

const Fields = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-top: ${({ theme }) => theme.spacing[2]};

  > * {
    flex: 1 1 200px;
  }
`;

const Photo = styled.a`
  margin-right: ${({ theme }) => theme.spacing[2]};
`;

function UnlistedReports({ problems, onNamed }) {
  const { t } = useTranslation('setup');
  const localName = useLocalName();
  const { showNotification } = useNotifications();
  const [reports, setReports] = useState([]);
  // What is typed or picked for each report: { [issue id]: { name, problemId } }
  const [naming, setNaming] = useState({});
  const [busy, setBusy] = useState(false);

  const read = useCallback(() => api.problems.unlisted()
    .then(res => setReports(res.data?.reports || []))
    .catch(() => setReports([])), []);
  useEffect(() => { read(); }, [read]);

  if (!reports.length) return null;

  const of = report => naming[report._id] || { name: report.words, problemId: '' };
  const set = (report, values) => setNaming(prev => ({ ...prev, [report._id]: { ...of(report), ...values } }));

  const name = async (report) => {
    const { name: typed, problemId } = of(report);
    setBusy(true);
    try {
      const res = await api.problems.nameUnlisted(report._id, problemId ? { problemId } : { problemName: typed.trim() });
      showNotification({ type: 'success', message: t('unlisted.named', { name: res.data?.problem?.problemName || typed }) });
      await read();
      onNamed();
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'setup:unlisted.failed') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <MessageBanner $variant="info" data-testid="unlisted-reports">
      <strong>{t('unlisted.title', { count: reports.length })}</strong>
      <HelperText>{t('unlisted.help')}</HelperText>
      {reports.map(report => (
        <Report key={report._id} data-report={report._id}>
          <div>{report.words || t('unlisted.photoOnly')}</div>
          <SecondaryText>
            {t('unlisted.from', { line: report.line ? localName(report.line, 'name') : '', name: report.reportedBy, when: formatDate(report.reportedAt, 'dateTime') })}
          </SecondaryText>
          {report.photos.map((url, index) => (
            <Photo key={url} href={url} target="_blank" rel="noopener noreferrer">{t('unlisted.photo', { number: index + 1 })}</Photo>
          ))}
          <Fields>
            <Input aria-label={t('unlisted.newName')} placeholder={t('unlisted.newName')} value={of(report).name} maxLength={100} disabled={busy || Boolean(of(report).problemId)} onChange={event => set(report, { name: event.target.value })} />
            <Select aria-label={t('unlisted.existing')} value={of(report).problemId} disabled={busy} onChange={event => set(report, { problemId: event.target.value })}>
              <option value="">{t('unlisted.orExisting')}</option>
              {problems.map(problem => <option key={problem._id} value={problem._id}>{localName(problem, 'problemName')}</option>)}
            </Select>
          </Fields>
          <ButtonGroup>
            <Button type="button" $size="sm" disabled={busy || (!of(report).problemId && !of(report).name.trim())} onClick={() => name(report)}>
              {t('unlisted.make')}
            </Button>
          </ButtonGroup>
        </Report>
      ))}
    </MessageBanner>
  );
}

UnlistedReports.propTypes = {
  // The plant's problems, to pick one that is in the list already
  problems: PropTypes.array.isRequired,
  // Called after one was made a problem (the page reads its problem list again)
  onNamed: PropTypes.func.isRequired
};

export default UnlistedReports;
