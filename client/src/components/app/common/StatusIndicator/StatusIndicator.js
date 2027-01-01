// client/src/components/app/common/StatusIndicator/StatusIndicator.js

import styled, { keyframes, css } from 'styled-components';

// Gentle heartbeat pulse for connected state - shows system is alive
const heartbeat = keyframes`
  0%, 100% { 
    opacity: 1;
    transform: scaleY(1);
  }
  50% { 
    opacity: 0.7;
    transform: scaleY(0.85);
  }
`;

// More aggressive pulse for reconnecting/warning states
const urgentPulse = keyframes`
  0%, 100% { opacity: 1; }
  50% { opacity: 0.3; }
`;

export const StatusIndicator = styled.div`
  height: 4px;
  width: 100%;
  border-radius: 2px;
  margin-bottom: ${({ theme }) => theme.spacing[3]};
  transform-origin: center;
  
  ${({ $status, theme }) => {
    switch ($status) {
      case 'connected':
        return css`
          background-color: ${theme.colors.status.success};
          animation: ${heartbeat} 3s ease-in-out infinite;
        `;
      case 'reconnecting':
        return css`
          background-color: ${theme.colors.status.warning};
          animation: ${urgentPulse} 1.5s infinite;
        `;
      case 'offline':
        return css`
          background-color: ${theme.colors.status.error};
          animation: ${urgentPulse} 1s infinite;
        `;
      default:
        return css`
          background-color: ${theme.colors.neutral.fill.disabled};
          animation: ${urgentPulse} 2s infinite;
        `;
    }
  }}

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    height: 3px;
    margin-bottom: ${({ theme }) => theme.spacing[2]};
  }
`;

export default StatusIndicator;
