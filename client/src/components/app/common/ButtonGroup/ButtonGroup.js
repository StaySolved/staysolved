// client/src/components/app/common/ButtonGroup/ButtonGroup.js

import styled from 'styled-components';

export const ButtonGroup = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[3]};
  flex-direction: column;
  width: 100%;
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: row;
  }
`;

export default ButtonGroup;
