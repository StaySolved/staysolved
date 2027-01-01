// client/src/components/app/common/Card/Card.js

import styled from 'styled-components';
import { mixins } from '../../../../styles/app/theme';

const Card = styled.div`
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  padding: ${({ theme }) => theme.spacing[4]};
  border-radius: ${({ theme }) => theme.borderRadius.lg};
  box-shadow: ${({ theme }) => theme.shadows.sm};
  ${mixins.defaultTransition()};

  &:hover {
    box-shadow: ${({ theme }) => theme.shadows.md};
  }
`;

export const CardWithBorder = styled(Card)`
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  ${mixins.defaultTransition('border-color, box-shadow')};

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary.light};
    box-shadow: ${({ theme }) => theme.shadows.md};
  }

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
  }
`;

export const CardHeader = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing[3]};
`;

export const CardTitle = styled.h3`
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  margin-bottom: ${({ theme }) => theme.spacing[1]};
  display: flex;
  align-items: center;
`;

export const CardSubtitle = styled.p`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  margin: 0;
`;

export const CardContent = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing[4]};
`;

export const CardActions = styled.div`
  ${mixins.flexBetween};
  gap: ${({ theme }) => theme.spacing[2]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: column;
    gap: ${({ theme }) => theme.spacing[2]};
  }
`;

export default Card;