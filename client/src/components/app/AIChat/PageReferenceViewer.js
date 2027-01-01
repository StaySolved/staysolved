// client/src/components/app/AIChat/PageReferenceViewer.js
// Modal component for viewing PDF pages cited by Merlin in chat.

import React, { useState, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { X, ChevronLeft, ChevronRight, FileText, Loader } from 'lucide-react';
import { api } from '../../../utils/apiClient';
import { IconActionButton } from '../common';

// ==================== STYLED COMPONENTS ====================

const Overlay = styled.div`
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.7);
  z-index: 1200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: ${({ theme }) => theme.spacing[4]};
`;

const Modal = styled.div`
  background: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.lg};
  width: 90%;
  max-width: 900px;
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  box-shadow: ${({ theme }) => theme.shadows.xl};
`;

const Header = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: ${({ theme }) => `${theme.spacing[3]} ${theme.spacing[4]}`};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
`;

const HeaderTitle = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;


const ImageContainer = styled.div`
  flex: 1;
  overflow: auto;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: ${({ theme }) => theme.spacing[4]};
  background: ${({ theme }) => theme.colors.neutral.background.main};
  min-height: 400px;
`;

const PageImage = styled.img`
  max-width: 100%;
  height: auto;
  box-shadow: ${({ theme }) => theme.shadows.md};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
`;

const LoadingContainer = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing[2]};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  height: 300px;
`;

const ErrorContainer = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing[2]};
  color: ${({ theme }) => theme.colors.status.error};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  height: 300px;
`;

const Footer = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing[3]};
  padding: ${({ theme }) => `${theme.spacing[3]} ${theme.spacing[4]}`};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
`;

const NavButton = styled.button`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  background: none;
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.md};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  cursor: pointer;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  &:hover:not(:disabled) { background: ${({ theme }) => theme.colors.neutral.background.main}; }
  &:disabled { opacity: 0.4; cursor: not-allowed; }
`;

const PageInput = styled.input`
  width: 50px;
  text-align: center;
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  padding: ${({ theme }) => theme.spacing[1]};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
`;

const PageInfo = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

// ==================== COMPONENT ====================

function PageReferenceViewer({ documentId, pageNumber, sourceTitle = '', totalPages = 0, onClose }) {
  const { t } = useTranslation('merlin');
  const [currentPage, setCurrentPage] = useState(pageNumber);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [inputPage, setInputPage] = useState(String(pageNumber));

  const imageUrl = api.documents.getPageImageUrl(documentId, currentPage);

  const goToPage = useCallback((page) => {
    const p = Math.max(1, Math.min(page, totalPages || 9999));
    setCurrentPage(p);
    setInputPage(String(p));
    setLoading(true);
    setError(null);
  }, [totalPages]);

  const handlePageInputSubmit = (e) => {
    e.preventDefault();
    const p = parseInt(inputPage, 10);
    if (!isNaN(p) && p >= 1) goToPage(p);
  };

  const handleOverlayClick = (e) => {
    if (e.target === e.currentTarget) onClose();
  };

  return (
    <Overlay onClick={handleOverlayClick}>
      <Modal onClick={e => e.stopPropagation()}>
        <Header>
          <HeaderTitle>
            <FileText size={16} />
            {t('pageReferenceViewer.titlePage', { title: sourceTitle || t('pageReferenceViewer.document'), page: currentPage })}
          </HeaderTitle>
          <IconActionButton onClick={onClose} title={t('pageReferenceViewer.close')}>
            <X size={18} />
          </IconActionButton>
        </Header>

        <ImageContainer>
          {loading && !error && (
            <LoadingContainer>
              <Loader size={24} className="spin" />
             {t('pageReferenceViewer.renderingPage', { currentPage })}
            </LoadingContainer>
          )}
          {error && (
            <ErrorContainer>
             {t('pageReferenceViewer.failedToLoadPage', { currentPage })}
              <small>{error}</small>
            </ErrorContainer>
          )}
          <PageImage
            src={imageUrl}
            alt={t('pageReferenceViewer.pageOf', { currentPage, sourceTitle: sourceTitle || t('pageReferenceViewer.document') })}
            onLoad={() => setLoading(false)}
            onError={() => { setLoading(false); setError(t('pageReferenceViewer.couldNotRenderThisPage')); }}
            style={{ display: loading ? 'none' : 'block' }}
          />
        </ImageContainer>

        <Footer>
          <NavButton
            onClick={() => goToPage(currentPage - 1)}
            disabled={currentPage <= 1}
          >
            <ChevronLeft size={14} /> {t('pageReferenceViewer.prev')}
          </NavButton>

          <form onSubmit={handlePageInputSubmit} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <PageInfo>{t('pageReferenceViewer.page')}</PageInfo>
            <PageInput
              value={inputPage}
              onChange={e => setInputPage(e.target.value)}
              onBlur={handlePageInputSubmit}
            />
            {totalPages > 0 && <PageInfo>{t('pageReferenceViewer.of', { totalPages })}</PageInfo>}
          </form>

          <NavButton
            onClick={() => goToPage(currentPage + 1)}
            disabled={totalPages > 0 && currentPage >= totalPages}
          >
           {t('pageReferenceViewer.next')} <ChevronRight size={14} />
          </NavButton>
        </Footer>
      </Modal>
    </Overlay>
  );
}

PageReferenceViewer.propTypes = {
  documentId: PropTypes.string.isRequired,
  pageNumber: PropTypes.number.isRequired,
  sourceTitle: PropTypes.string,
  totalPages: PropTypes.number,
  onClose: PropTypes.func.isRequired
};

export default PageReferenceViewer;
