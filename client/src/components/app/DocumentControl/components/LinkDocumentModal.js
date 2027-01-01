// client/src/components/app/DocumentControl/components/LinkDocumentModal.js
// Modal for searching and linking existing documents to an asset

import React, { useState, useCallback, useEffect, useRef } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { FileText, Link2, Check, Loader } from 'lucide-react';
import { api } from '../../../../utils/apiClient';
import { unwrapResponse } from '../../../../utils/unwrapResponse';
import { useNotifications } from '../../../../hooks/useNotifications';
import {
  Badge, LoadingSpinner, EmptyState,
  ModalBackground, ModalContent, ModalHeader, ModalTitle, CloseButton,
  Button, ModalFormActions, SearchBox
} from '../../common';
import { DOCUMENT_CATEGORY_LABELS } from '../../../../utils/assetConstants';
import { errorMessage } from '../../../../i18n/errors';
import { pressable } from '../../../../utils/pressable';

const StyledModalContent = styled(ModalContent)`
  max-width: 560px;
  width: 95vw;
`;

const FormBody = styled.div`
  padding: ${({ theme }) => theme.spacing[4]};
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[3]};
  max-height: 60vh;
  overflow-y: auto;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
  }
`;

const ResultsList = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
  min-height: 120px;
`;

const ResultItem = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[2]} ${({ theme }) => theme.spacing[3]};
  background: ${({ theme, $selected }) =>
    $selected ? `${theme.colors.primary.main}10` : theme.colors.neutral.background.main};
  border: 1px solid ${({ theme, $selected }) =>
    $selected ? theme.colors.primary.main : 'transparent'};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.base};

  &:hover {
    background: ${({ theme, $selected }) =>
      $selected ? `${theme.colors.primary.main}15` : theme.colors.neutral.background.dark};
  }
`;

const CheckMark = styled.div`
  width: 18px;
  height: 18px;
  border-radius: 3px;
  border: 2px solid ${({ theme, $checked }) =>
    $checked ? theme.colors.primary.main : theme.colors.neutral.border.main};
  background: ${({ theme, $checked }) =>
    $checked ? theme.colors.primary.main : 'transparent'};
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: all ${({ theme }) => theme.transitions.base};
`;

const DocResultInfo = styled.div`
  flex: 1;
  min-width: 0;
`;

const DocResultTitle = styled.div`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const DocResultMeta = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-top: 2px;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  flex-wrap: wrap;
`;

const AssetList = styled.span`
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 200px;
`;

const ActionsRow = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: column;
    width: 100%;

    button {
      width: 100%;
    }
  }
`;

const SelectedCount = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

function LinkDocumentModal({ isOpen, onClose, assetId, onSuccess }) {
  const { t } = useTranslation('docs');
  const { showNotification } = useNotifications();
  const [searchQuery, setSearchQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [linking, setLinking] = useState(false);
  const debounceRef = useRef(null);

  const searchDocuments = useCallback(async (query) => {
    setLoading(true);
    try {
      const response = await api.documents.searchDocuments({
        q: query || '',
        excludeAssetId: assetId,
        limit: 20
      });
      const data = unwrapResponse(response);
      setResults(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Document search failed:', error);
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, [assetId]);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      searchDocuments(searchQuery);
    }, 300);
    return () => clearTimeout(debounceRef.current);
  }, [searchQuery, searchDocuments]);

  useEffect(() => {
    if (isOpen) {
      searchDocuments('');
    }
  }, [isOpen, searchDocuments]);

  const toggleSelect = (docId) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(docId)) {
        next.delete(docId);
      } else {
        next.add(docId);
      }
      return next;
    });
  };

  const handleLink = async () => {
    if (selectedIds.size === 0) return;
    setLinking(true);
    try {
      let successCount = 0;
      for (const docId of selectedIds) {
        await api.documents.linkToAssets(docId, [assetId]);
        successCount++;
      }
      showNotification({
        type: 'success',
        message: t('linkDocumentModal.documentSLinkedToThis', { successCount })
      });
      onSuccess?.();
      onClose();
    } catch (error) {
      showNotification({
        type: 'error',
        message: errorMessage(error, 'docs:linkDocumentModal.failedToLinkDocuments')
      });
    } finally {
      setLinking(false);
    }
  };

  if (!isOpen) return null;

  return (
    <ModalBackground onClick={onClose}>
      <StyledModalContent onClick={(e) => e.stopPropagation()}>
        <ModalHeader>
          <ModalTitle>
            <Link2 size={18} /> {t('linkDocumentModal.linkExistingDocument')}
          </ModalTitle>
          <CloseButton onClick={onClose}>&times;</CloseButton>
        </ModalHeader>

        <FormBody>
          <SearchBox
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('linkDocumentModal.searchDocumentsByTitle')}
            margin={0}
          />

          <ResultsList>
            {loading ? (
              <LoadingSpinner message={t('linkDocumentModal.searching')} />
            ) : results.length === 0 ? (
              <EmptyState
                icon={FileText}
                title={searchQuery ? t('linkDocumentModal.noMatchingDocuments') : t('linkDocumentModal.noDocumentsAvailable')}
                message={searchQuery ? t('linkDocumentModal.noMatchingDocumentsFound') : t('linkDocumentModal.noDocumentsAvailableToLink')}
              />
            ) : (
              results.map(doc => {
                const isSelected = selectedIds.has(doc._id);
                const assetNames = (doc.assets || []).map(a => a.name || a).filter(Boolean);
                return (
                  <ResultItem
                    key={doc._id}
                    $selected={isSelected}
                    {...pressable(() => toggleSelect(doc._id))}
                  >
                    <CheckMark $checked={isSelected}>
                      {isSelected && <Check size={12} color="white" />}
                    </CheckMark>
                    <DocResultInfo>
                      <DocResultTitle>{doc.title}</DocResultTitle>
                      <DocResultMeta>
                        <Badge $variant="neutral">
                          {DOCUMENT_CATEGORY_LABELS[doc.category] || doc.category}
                        </Badge>
                        {doc.totalPages > 0 && <span>{t('linkDocumentModal.pages', { totalPages: doc.totalPages })}</span>}
                        {assetNames.length > 0 && (
                          <AssetList title={assetNames.join(', ')}>
                            {assetNames.length === 1
                              ? assetNames[0]
                              : t('linkDocumentModal.more', { value: assetNames[0], value2: assetNames.length - 1 })}
                          </AssetList>
                        )}
                      </DocResultMeta>
                    </DocResultInfo>
                  </ResultItem>
                );
              })
            )}
          </ResultsList>
        </FormBody>

        <ModalFormActions>
          <SelectedCount>
            {selectedIds.size > 0 ? t('linkDocumentModal.selected', { size: selectedIds.size }) : ''}
          </SelectedCount>
          <ActionsRow>
            <Button type="button" $variant="secondary" onClick={onClose}>
             {t('linkDocumentModal.cancel')}
            </Button>
            <Button
              type="button"
              onClick={handleLink}
              disabled={selectedIds.size === 0 || linking}
            >
              {linking ? (
                <><Loader size={14} className="spin" /> {t('linkDocumentModal.linking')}</>
              ) : (
                <><Link2 size={14} /> {t('linkDocumentModal.linkSelected')}</>
              )}
            </Button>
          </ActionsRow>
        </ModalFormActions>
      </StyledModalContent>
    </ModalBackground>
  );
}

LinkDocumentModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  assetId: PropTypes.string.isRequired,
  onSuccess: PropTypes.func
};

export default LinkDocumentModal;
