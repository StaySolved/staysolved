// client/src/components/app/QualityManagement/QualityCalls.js
// On the quality page: the calls for quality that wait now (a kind of call the plant says
// quality answers, Issue Configuration > Kinds of call; the server's
// callKindService.openForQuality). Each says its line, who sent it and how long it has
// waited, and opens its line on the board. Nothing shows while nothing waits.

// 1. React and React hooks
import React from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { timeAgo } from '../../../i18n/format';
import { callKindIcon } from '../../../utils/callKinds';

// 6. Custom hooks
import { useLocalName } from '../../../hooks';

// 7. Common components
import { Badge, DashboardSection, SectionTitle, SecondaryText } from '../common';

const Call = styled.li`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[3]} 0`};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};

  a {
    flex: 1 1 200px;
    display: inline-flex;
    align-items: center;
    gap: ${({ theme }) => theme.spacing[2]};
    font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
    color: ${({ theme }) => theme.colors.primary.text};
  }
`;

const Calls = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
`;

function QualityCalls({ calls }) {
  const { t } = useTranslation('quality');
  const localName = useLocalName();
  if (!calls?.length) return null;
  return (
    <DashboardSection data-testid="quality-calls">
      <SectionTitle>{t('qualityCalls.title', { count: calls.length })}</SectionTitle>
      <SecondaryText as="p">{t('qualityCalls.help')}</SecondaryText>
      <Calls>
        {calls.map((call) => {
          const Icon = callKindIcon(call.kind);
          return (
            <Call key={call._id} data-call={call._id}>
              <Link to={call.line ? `/dashboard?line=${call.line._id}` : '/dashboard'}>
                <Icon size={18} aria-hidden="true" />
                {t('qualityCalls.on', { kind: localName(call.kind, 'name'), line: call.line ? localName(call.line, 'name') : t('qualityCalls.noLine') })}
              </Link>
              {call.status === 'in_progress' && <Badge $variant="info">{t('qualityCalls.someoneOnIt')}</Badge>}
              <SecondaryText>
                {call.createdBy
                  ? t('qualityCalls.sentBy', { name: call.createdBy, time: timeAgo(call.createdAt) })
                  : t('qualityCalls.sent', { time: timeAgo(call.createdAt) })}
              </SecondaryText>
            </Call>
          );
        })}
      </Calls>
    </DashboardSection>
  );
}

QualityCalls.propTypes = {
  calls: PropTypes.arrayOf(PropTypes.shape({
    _id: PropTypes.string.isRequired,
    kind: PropTypes.object,
    line: PropTypes.object,
    status: PropTypes.string,
    createdAt: PropTypes.string,
    createdBy: PropTypes.string
  }))
};

export default QualityCalls;
