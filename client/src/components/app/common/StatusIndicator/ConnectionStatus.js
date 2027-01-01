// client/src/components/app/common/StatusIndicator/ConnectionStatus.js
// Whether a board is live: the coloured line, plus words when it isn't.
// The colour alone can't be told apart by a red-green colour-blind supervisor, and a board
// that has quietly stopped updating can hide a line that's down, so "Reconnecting" and
// "Offline" are written out and announced to screen readers.

// 1. React and React hooks
import React from 'react';

// 3. Third-party libraries
import styled from 'styled-components';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 4. Icons
import { WifiOff } from 'lucide-react';

// 8. Components
import StatusIndicator from './StatusIndicator';

// ==================== STYLED COMPONENTS ====================

const Message = styled.p`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  margin: 0 0 ${({ theme }) => theme.spacing[3]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

// ==================== COMPONENT ====================

/**
 * @param {Object} props
 * @param {'connected'|'connecting'|'reconnecting'|'offline'} props.status
 */
function ConnectionStatus({ status }) {
  const { t } = useTranslation('issues');
  const words = {
    reconnecting: t('live.reconnecting'),
    offline: t('live.offline')
  }[status];

  return (
    <>
      <StatusIndicator $status={status} aria-hidden="true" />
      <div role="status">
        {words && (
          <Message>
            <WifiOff size={16} aria-hidden="true" />
            {words}
          </Message>
        )}
      </div>
    </>
  );
}

ConnectionStatus.propTypes = {
  status: PropTypes.string
};

export default ConnectionStatus;
