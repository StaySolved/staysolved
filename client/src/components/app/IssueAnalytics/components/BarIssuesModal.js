// client/src/components/app/IssueAnalytics/components/BarIssuesModal.js
// The issues behind one Pareto bar: click a problem or root cause on
// Issue Analytics to see each issue in it, with the page's filters: when, where, who fixed
// it, the root cause, the actions and the details. Built on the common DetailListModal.

// 1. React and React hooks
import React, { useState, useEffect } from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Download } from 'lucide-react';

// 5. API and utilities
import { api } from '../../../../utils/apiClient';
import { formatDate } from '../../../../i18n/format';
import { localLabel, fixInLanguage } from '../../../../i18n/names';

// 6. Custom hooks
import { usePlantTerms, useProblemName, useLanguage } from '../../../../hooks';

// 7. Common components
import { DetailListModal, SecondaryText, Button } from '../../common';
import { downloadCsv } from '../../../../utils/csv';

// 10. Local constants/config
import { heldSays, toApiParams } from '../config/issueAnalyticsConfig';

const Head = styled.div`
  display: flex;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing[2]};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.primary.text};
`;

const Line = styled(SecondaryText)`
  display: block;
  margin-top: ${({ theme }) => theme.spacing[1]};
`;

/**
 * @param {Object} props
 * @param {{ kind: 'problem'|'rootCause', label: string, title?: string, key?: string }|null} props.bar - the bar clicked
 *   (label: the plant's own name, title: as shown); null closes it
 * @param {Object} props.filters - the page's filters (as kept in the URL)
 * @param {Function} props.onClose
 */
function BarIssuesModal({ bar, filters, suggestions = [], onClose }) {
  const { t } = useTranslation('analytics');
  const terms = usePlantTerms();
  const problemName = useProblemName();
  const { language } = useLanguage();
  const [state, setState] = useState({ issues: [], total: 0, loading: false, error: '' });

  useEffect(() => {
    if (!bar) return undefined;
    const params = toApiParams(filters);
    if (!params) return undefined;
    let cancelled = false;
    setState({ issues: [], total: 0, loading: true, error: '' });
    // A row of "Who can fix what" is one problem on one line
    api.analytics.getIssueList({ ...params, ...(bar.lineId && { lineId: bar.lineId }), ...(bar.kind === 'problem' ? (bar.key ? { problemId: bar.key } : { problem: bar.label }) : { rootCause: bar.key }) })
      .then((res) => {
        if (!cancelled) setState({ issues: res.data?.issues || [], total: res.data?.total || 0, loading: false, error: '' });
      })
      .catch(() => {
        if (!cancelled) setState({ issues: [], total: 0, loading: false, error: t('issues.couldNotLoadIssues') });
      });
    return () => { cancelled = true; };
  }, [bar, filters, t]);

  if (!bar) return null;

  const { issues, total, loading, error } = state;
  let subtitle = t('issues.newestFirst', { count: total });
  if (total > issues.length) subtitle = t('issues.newestOf', { shown: issues.length, total });
  if (loading) subtitle = t('common:actions.loading');
  // A root cause's bar: did its fixes hold?
  else if (bar?.kind === 'rootCause' && bar.fixed > 0) {
    subtitle = `${subtitle} ${heldSays(t, { count: bar.fixed, cameBack: bar.cameBack, tooNew: bar.tooNew, days: bar.days })}.`;
  }
  if (error) subtitle = error;

  // The issues as a file
  const download = () => downloadCsv(`issues-${(bar.label || 'list').replace(/[^\w-]+/g, '-').toLowerCase()}`, [
    [t('issues.csv.reported'), t('issues.problem'), terms.line, t('issues.csv.station'), t('issues.csv.status'),
      t('issues.csv.fixedBy'), t('issues.csv.rootCause'), t('issues.csv.actions'), t('issues.csv.details')],
    ...issues.map((item) => {
      const issue = fixInLanguage(item, language);
      return [
        formatDate(issue.createdAt, 'dateTime'), problemName(issue.description),
        localLabel(issue.line?.name, issue.line?.names, language),
        issue.station ? localLabel(issue.station, issue.stationNames, language) : '',
        t(`issues:statuses.${issue.status}`, { defaultValue: issue.status }),
        issue.fixedBy.join(', '), issue.rootCause || '', issue.actions.join(', '), issue.details || ''
      ];
    })
  ]);

  // A PM task is suggested for this root cause (it keeps coming back on a line): say so, with the way there
  const suggested = bar.kind === 'rootCause' ? suggestions.filter(s => s.rootCause.key === bar.key) : [];
  if (!loading && suggested.length) {
    subtitle = `${subtitle} ${t('issues.pmSuggested', { lines: suggested.map(s => localLabel(s.line.name, s.line.names, language)).join(', ') })}`;
  }

  const renderItem = (item) => {
    const issue = fixInLanguage(item, language);
    return (
      <>
        <Head>
          <span>{problemName(issue.description)}</span>
          <span>{formatDate(issue.createdAt, 'dateTime')}</span>
        </Head>
        <Line $size="sm">
          {[localLabel(issue.line?.name, issue.line?.names, language), issue.station && localLabel(issue.station, issue.stationNames, language)].filter(Boolean).join(' · ')}
          {issue.status !== 'resolved' && ` · ${t(`issues:statuses.${issue.status}`, { defaultValue: issue.status })}`}
        </Line>
        {issue.fixedBy.length > 0 && <Line $size="sm">{t('reports:timeline.fixedBy', { names: issue.fixedBy.join(', ') })}</Line>}
        {issue.rootCause && <Line $size="sm">{t('reports:timeline.rootCause', { cause: issue.rootCause })}</Line>}
        {issue.actions.length > 0 && <Line $size="sm">{t('reports:timeline.actions', { actions: issue.actions.join(', ') })}</Line>}
        {issue.details && <Line $size="sm">{issue.details}</Line>}
      </>
    );
  };

  return (
    <DetailListModal
      isOpen
      onClose={onClose}
      title={bar.kind === 'problem' ? (bar.title || bar.label) : t('reports:timeline.rootCause', { cause: bar.title || bar.label })}
      subtitle={subtitle}
      items={issues}
      headerAction={(issues.length > 0 || suggested.length > 0) && (
        <>
          {suggested.length > 0 && (
            <Button as={Link} to="/pm" $size="sm">{t('issues.openPmSuggestions')}</Button>
          )}
          {issues.length > 0 && (
            <Button type="button" $variant="outline" $size="sm" onClick={download}>
              <Download size={16} aria-hidden="true" />{t('issues.csv.download')}
            </Button>
          )}
        </>
      )}
      renderItem={renderItem}
      emptyMessage={loading ? t('common:actions.loading') : t('issues.noIssuesOnThese', { lines: terms.lower.lines })}
    />
  );
}

BarIssuesModal.propTypes = {
  bar: PropTypes.shape({
    kind: PropTypes.oneOf(['problem', 'rootCause']).isRequired,
    label: PropTypes.string.isRequired,
    title: PropTypes.string,
    key: PropTypes.string,
    // Narrows the list to one line, whatever the page's filter says
    lineId: PropTypes.string,
    // For a root cause: how many fixes, how many of them came back within the plant's days,
    // and how many are too new to say
    fixed: PropTypes.number,
    cameBack: PropTypes.number,
    tooNew: PropTypes.number,
    // The plant's days for "it came back"
    days: PropTypes.number
  }),
  filters: PropTypes.object.isRequired,
  // Open PM suggestions (api.pm.suggestions), for someone who can manage PM areas
  suggestions: PropTypes.array,
  onClose: PropTypes.func.isRequired
};

export default BarIssuesModal;
