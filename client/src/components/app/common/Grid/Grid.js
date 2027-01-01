// client/src/components/app/common/Grid/Grid.js

import styled from 'styled-components';

export const Grid = styled.div`
  display: grid;
  width: 100%;
  max-width: 100%;
  
  /* Stretch cards to equal height within each row */
  align-items: stretch;

  /* Default responsive grid */
  grid-template-columns: 1fr;
  gap: ${({ theme }) => theme.spacing[2]};
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    /* $fit: the columns there are share the width (a wall display with two lines fills it) */
    grid-template-columns: repeat(${({ $fit }) => ($fit ? 'auto-fit' : 'auto-fill')}, minmax(${({ $minWidth = '250px' }) => $minWidth}, 1fr));
    gap: ${({ theme }) => theme.spacing[3]};
  }
  
  /* Allow custom gap override */
  ${({ gap }) => gap && `gap: ${typeof gap === 'number' ? `${gap * 4}px` : gap};`}
`;

export default Grid;