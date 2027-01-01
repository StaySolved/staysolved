// client/src/components/app/common/Typography/Typography.js

import styled from 'styled-components';

export const PageTitle = styled.h1`
  color: ${({ theme }) => theme.colors.primary.text};
  font-size: ${({ theme }) => theme.typography.fontSizes['2xl']};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  text-align: center;
  margin-bottom: ${({ theme }) => theme.spacing[3]};
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes['3xl']};
    margin-bottom: ${({ theme }) => theme.spacing[4]};
  }
`

export const SectionTitle = styled.h2`
  color: ${({ theme }) => theme.colors.primary.text};
  font-size: ${({ theme }) => theme.typography.fontSizes['2xl']};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
`;

// role=alert: screen readers say the error when it appears
export const ErrorMessage = styled.div.attrs(props => ({ role: props.role || 'alert' }))`
  color: ${({ theme }) => theme.colors.status.error};
  background-color: ${({ theme }) => `${theme.colors.status.error}15`};
  padding: ${({ theme }) => theme.spacing[3]};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
`;

export const SuccessMessage = styled.div`
  color: ${({ theme }) => theme.colors.status.success};
  background-color: ${({ theme }) => `${theme.colors.status.success}15`};
  padding: ${({ theme }) => theme.spacing[3]};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
`;

const Typography = {
  PageTitle,
  SectionTitle,
  ErrorMessage,
  SuccessMessage
};

export default Typography;

/** Read by screen readers, not shown (a page heading where the design has none, for example) */
export const VisuallyHidden = styled.span`
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
`;
