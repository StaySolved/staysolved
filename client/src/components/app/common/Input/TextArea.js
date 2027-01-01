import styled from 'styled-components';
import { mixins } from '../../../../styles/app/theme';

const TextArea = styled.textarea`
  width: 100%;
  min-height: ${({ rows = 3 }) => rows * 1.5}em;
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  border: 1px solid ${({ theme, $hasError }) => 
    $hasError ? theme.colors.status.error : theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.md};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  line-height: ${({ theme }) => theme.typography.lineHeights.normal};
  resize: vertical;
  font-family: inherit;
  transition: all ${({ theme }) => theme.transitions.base};

  &:focus {
    ${mixins.fieldFocusRing}
  }

  &:disabled {
    background-color: ${({ theme }) => theme.colors.neutral.background.dark};
    cursor: not-allowed;
    opacity: 0.6;
  }

  &::placeholder {
    color: ${({ theme }) => theme.colors.neutral.text.hint};
  }

  &:hover:not(:disabled):not(:focus) {
    border-color: ${({ theme }) => theme.colors.neutral.border.dark};
  }

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => `${theme.spacing[3]} ${theme.spacing[4]}`};
    min-height: ${({ rows = 3 }) => rows * 1.8}em;
  }
`;

export default TextArea;