// client/src/components/app/LineDashboard/components/MyReportsStrip.js
// At the top of the board, for the person signed in: what happened to the problems they
// reported. "Your report on Line 1, Product jam, was fixed by Luis in 25 minutes. Cause:
// worn infeed guide. Done: replaced the guide." Operators stop reporting when nothing
// visibly follows. It stays until they close it, and appears at once when a fix comes in
// while they are on the board. A shared tablet account sees that account's reports.

// 1. React and React hooks
import React from 'react';
import { useTranslation } from 'react-i18next';

// 2. React Router
import { Link } from 'react-router-dom';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';

// 4. Icons
import { CheckCircle } from 'lucide-react';

// 5. API and utilities
import { hasPermission } from '../../../../utils/permissions';
import { outcomeWords } from '../../MyReports/reportWords';

// 6. Custom hooks
import { useLanguage, useMyReports, useProblemName } from '../../../../hooks';

// 7. Common components
import { Button, ButtonGroup, MessageBanner } from '../../common';

// The outcomes spelled out before "and N more"
const SHOWN = 3;

const Outcomes = styled.ul`
  list-style: none;
  margin: 0 0 ${({ theme }) => theme.spacing[3]};
  padding: 0;

  li {
    display: flex;
    gap: ${({ theme }) => theme.spacing[2]};
    align-items: flex-start;
    padding: ${({ theme }) => `${theme.spacing[1]} 0`};
    font-size: ${({ theme }) => theme.typography.fontSizes.base};
    color: ${({ theme }) => theme.colors.neutral.text.primary};
    overflow-wrap: anywhere;
  }

  svg {
    flex: none;
    margin-top: 3px;
    color: ${({ theme }) => theme.colors.status.success};
  }
`;

function MyReportsStrip({ user }) {
  const { t } = useTranslation('issues');
  const { language } = useLanguage();
  const problemName = useProblemName();
  const { reports, unseen, markSeen } = useMyReports({ enabled: hasPermission(user, 'VIEW_LINES') });

  const fresh = reports.filter(report => report.unseen);
  if (!unseen || !fresh.length) return null;

  return (
    <MessageBanner $variant="success" role="status" aria-label={t('myReports.title')} data-tour="my-reports">
      <Outcomes>
        {fresh.slice(0, SHOWN).map(report => (
          <li key={report._id}>
            <CheckCircle size={18} aria-hidden="true" />
            <span>{outcomeWords(report, problemName, language)}</span>
          </li>
        ))}
        {fresh.length > SHOWN && <li><span>{t('myReports.more', { count: fresh.length - SHOWN })}</span></li>}
      </Outcomes>
      <ButtonGroup>
        <Button type="button" $size="sm" onClick={markSeen}>{t('myReports.gotIt')}</Button>
        <Button as={Link} to="/my-reports" $variant="outline" $size="sm">{t('myReports.open')}</Button>
      </ButtonGroup>
    </MessageBanner>
  );
}

MyReportsStrip.propTypes = {
  user: PropTypes.object
};

export default MyReportsStrip;
