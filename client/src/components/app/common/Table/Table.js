// client/src/components/app/common/Table/Table.js

import styled from 'styled-components';

export const Table = styled.table`
  width: 100%;
  border-collapse: collapse;
  margin-bottom: ${({ theme }) => theme.spacing[4]};
`;

export const Th = styled.th`
  padding: ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme }) => theme.colors.neutral.background};
  text-align: left;
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  cursor: ${({ onClick }) => onClick ? 'pointer' : 'default'};

  &:hover {
    background-color: ${({ onClick, theme }) => 
      onClick ? theme.colors.neutral.border : theme.colors.neutral.background};
  }
`;

export const Td = styled.td`
  padding: ${({ theme }) => theme.spacing[3]};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border};
`;

const TableComponents = {
  Table,
  Th,
  Td
};

export default TableComponents;