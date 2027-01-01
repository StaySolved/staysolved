// client/src/components/app/common/Form/FormLayout.js - MOBILE FIRST

import styled from 'styled-components';
import { mixins } from '../../../../styles/app/theme';

export const FormRow = styled.div`
  /* Mobile first - single column */
  display: grid;
  grid-template-columns: 1fr;
  gap: ${({ theme }) => theme.spacing[3]};

  /* Desktop - multiple columns */
  ${mixins.mediaQuery('sm')} {
    grid-template-columns: ${({ columns = 2 }) => `repeat(${columns}, 1fr)`};
  }
`;

export const FormActions = styled.div`
  /* Mobile first - vertical stack, full width buttons */
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[3]};
  justify-content: ${({ align = 'stretch' }) => 
    align === 'flex-end' ? 'stretch' : align};

  /* Desktop - horizontal layout */
  ${mixins.mediaQuery('sm')} {
    flex-direction: row;
    justify-content: ${({ align = 'flex-end' }) => align};
  }
`;

export const HeaderActions = styled.div`
  /* Mobile first - vertical stack, center aligned */
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[3]};
  align-items: stretch;
  margin-bottom: ${({ theme }) => theme.spacing[4]};

  /* Desktop - horizontal layout, space between */
  ${mixins.mediaQuery('sm')} {
    ${mixins.flexBetween};
    flex-direction: row;
    align-items: center;
  }
`;

const FormLayout = {
  FormRow,
  FormActions,
  HeaderActions
};

export default FormLayout;