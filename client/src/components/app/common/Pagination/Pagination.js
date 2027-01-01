// client/src/components/app/common/Pagination/Pagination.js - MOBILE FIRST

import React from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { mixins } from '../../../../styles/app/theme';
import { Button } from '../Button/Button';
import { ChevronLeft, ChevronRight } from 'lucide-react';

const PaginationContainer = styled.div`
  margin-top: ${({ theme }) => theme.spacing[6]};
  padding: ${({ theme }) => theme.spacing[4]} 0;
  
  /* Mobile first - column layout */
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[3]};

  /* Desktop - side by side layout */
  ${mixins.mediaQuery('sm')} {
    ${mixins.flexBetween};
    flex-direction: row;
    gap: 0;
  }
`;

const PaginationInfo = styled.span`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  
  /* Mobile first - center aligned */
  text-align: center;

  /* Desktop - left aligned */
  ${mixins.mediaQuery('sm')} {
    text-align: left;
  }
`;

const PaginationControls = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
  
  /* Mobile first - center aligned */
  justify-content: center;

  /* Desktop - right aligned */
  ${mixins.mediaQuery('sm')} {
    justify-content: flex-end;
  }
`;

const Pagination = ({ 
  currentPage, 
  totalPages, 
  totalItems, 
  itemsPerPage, 
  onPageChange,
  itemName = 'items'
}) => {
  const { t } = useTranslation('common');
  if (totalPages <= 1) return null;

  const startIndex = (currentPage - 1) * itemsPerPage + 1;
  const endIndex = Math.min(currentPage * itemsPerPage, totalItems);

  return (
    <PaginationContainer>
      <PaginationInfo>
        {/* Callers that know only the page numbers get "Page 2 of 5", not "Showing NaN-NaN" */}
        {Number.isFinite(startIndex) && Number.isFinite(endIndex)
          ? t('pagination.showingOf', { startIndex, endIndex, totalItems, itemName })
          : t('pagination.pageOfPages', { currentPage, totalPages })}
      </PaginationInfo>
      
      <PaginationControls>
        <Button
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage === 1}
          variant="secondary"
        >
          <ChevronLeft size={16} />
          {t('pagination.previous')}
        </Button>
        <Button
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage === totalPages}
          variant="secondary"
        >
          {t('pagination.next')}
          <ChevronRight size={16} />
        </Button>
      </PaginationControls>
    </PaginationContainer>
  );
};

Pagination.propTypes = {
  currentPage: PropTypes.number,
  totalPages: PropTypes.number,
  totalItems: PropTypes.number,
  itemsPerPage: PropTypes.number,
  onPageChange: PropTypes.func,
  itemName: PropTypes.string
};

export default Pagination;