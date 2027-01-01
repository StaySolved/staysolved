// client/src/components/app/ResolutionManagement/components/LibraryCard.js
// The list side of a tab: a title with a count, a search box, and the table (or a line
// saying there is nothing to show).

import React from 'react';

import PropTypes from 'prop-types';

import styled from 'styled-components';

import {
  EmptyState,
  ListCard,
  ListCardHeader,
  ListCardTitle,
  CountBadge,
  ControlsBar,
  MgmtSearchContainer as SearchContainer,
  MgmtSearchIcon as SearchIcon,
  MgmtSearchInput as SearchInput,
  MgmtResponsiveTable as ResponsiveTable,
  MgmtTableContainer as TableContainer,
  MgmtCardBody as CardBody
} from '../../common';

// The buttons at the end of a row
export const RowActions = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
  flex-wrap: wrap;

  @media (max-width: ${({ theme }) => theme.breakpoints.md}) {
    flex-direction: column;
  }
`;

export function LibraryCard({
  icon: Icon,
  title,
  countLabel,
  search,
  onSearch,
  searchLabel,
  isEmpty,
  emptyIcon,
  emptyTitle,
  emptyMessage,
  children
}) {
  return (
    <ListCard>
      <ListCardHeader>
        <ListCardTitle>
          <Icon size={20} />
          {title}
          <CountBadge>{countLabel}</CountBadge>
        </ListCardTitle>
      </ListCardHeader>

      <ControlsBar>
        <SearchContainer>
          <SearchIcon size={16} />
          <SearchInput
            type="text"
            aria-label={searchLabel}
            placeholder={searchLabel}
            value={search}
            onChange={(e) => onSearch(e.target.value)}
          />
        </SearchContainer>
      </ControlsBar>

      <CardBody>
        {isEmpty ? (
          <EmptyState icon={emptyIcon || Icon} title={emptyTitle} message={emptyMessage} />
        ) : (
          <TableContainer>
            <ResponsiveTable>{children}</ResponsiveTable>
          </TableContainer>
        )}
      </CardBody>
    </ListCard>
  );
}

LibraryCard.propTypes = {
  icon: PropTypes.elementType.isRequired,
  title: PropTypes.string.isRequired,
  countLabel: PropTypes.string.isRequired,
  search: PropTypes.string.isRequired,
  onSearch: PropTypes.func.isRequired,
  searchLabel: PropTypes.string.isRequired,
  isEmpty: PropTypes.bool.isRequired,
  emptyIcon: PropTypes.elementType,
  emptyTitle: PropTypes.string.isRequired,
  emptyMessage: PropTypes.string.isRequired,
  // The table's <thead> and <tbody>
  children: PropTypes.node.isRequired
};

export default LibraryCard;
