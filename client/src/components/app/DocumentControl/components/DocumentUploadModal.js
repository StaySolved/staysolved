// client/src/components/app/DocumentControl/components/DocumentUploadModal.js
// Modal for uploading documents (standalone or to an asset), also handles revisions

import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Upload, FileText, X, History, ChevronDown, Link2, Check, Loader } from 'lucide-react';
import { api } from '../../../../utils/apiClient';
import { unwrapResponse } from '../../../../utils/unwrapResponse';
import { useNotifications } from '../../../../hooks/useNotifications';
import {
  ModalBackground,
  ModalContent,
  ModalHeader,
  ModalTitle,
  CloseButton,
  Button,
  Input,
  Select,
  TextArea,
  FormGroup,
  FormSectionHeader,
  ModalFormActions,
  IconActionButton
} from '../../common';
import { DOCUMENT_CATEGORIES } from '../../../../utils/assetConstants';
import { formatFileSize } from '../documentUtils';
import { errorMessage } from '../../../../i18n/errors';

const ACCEPTED_TYPES = '.pdf,.txt,.md';

const StyledModalContent = styled(ModalContent)`
  max-width: 520px;
  width: 95vw;
`;

const FormBody = styled.div`
  padding: ${({ theme }) => theme.spacing[4]};
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[4]};
  max-height: 60vh;
  overflow-y: auto;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
    gap: ${({ theme }) => theme.spacing[3]};
  }
`;

const DropZone = styled.div`
  border: 2px dashed ${({ theme, $hasFile }) =>
    $hasFile ? theme.colors.primary.main : theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  padding: ${({ theme }) => theme.spacing[6]};
  text-align: center;
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.base};
  background: ${({ theme, $hasFile }) =>
    $hasFile ? `${theme.colors.primary.main}08` : theme.colors.neutral.background.main};

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary.main};
    background: ${({ theme }) => `${theme.colors.primary.main}08`};
  }

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[4]};
  }
`;

const DropZoneText = styled.p`
  margin: ${({ theme }) => theme.spacing[2]} 0 0;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const SelectedFile = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[2]} ${({ theme }) => theme.spacing[3]};
  background: ${({ theme }) => theme.colors.neutral.background.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

const FileName = styled.span`
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const FileSizeText = styled.span`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  flex-shrink: 0;
`;

const Label = styled.label`
  display: block;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  margin-bottom: ${({ theme }) => theme.spacing[1]};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

/* ── Asset Selector Styles ── */
const AssetSectionToggle = styled.button`
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: ${({ theme }) => theme.spacing[2]} ${({ theme }) => theme.spacing[3]};
  background: ${({ theme }) => theme.colors.neutral.background.main};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.base};

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary.main};
  }
`;

const ToggleLeft = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const SelectedBadge = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  background: ${({ theme }) => theme.colors.primary.main};
  color: white;
  border-radius: ${({ theme }) => theme.borderRadius.full};
  font-size: 11px;
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
`;

const ChevronIcon = styled.div`
  display: flex;
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  transition: transform ${({ theme }) => theme.transitions.base};
  transform: ${({ $open }) => $open ? 'rotate(180deg)' : 'rotate(0)'};
`;

const AssetPanel = styled.div`
  max-height: ${({ $open }) => $open ? '220px' : '0'};
  opacity: ${({ $open }) => $open ? 1 : 0};
  overflow: hidden;
  transition: max-height 0.25s ease, opacity 0.2s ease;
  border: ${({ $open, theme }) => $open ? `1px solid ${theme.colors.neutral.border.main}` : 'none'};
  border-top: none;
  border-radius: 0 0 ${({ theme }) => theme.borderRadius.base} ${({ theme }) => theme.borderRadius.base};
`;

const AssetPanelInner = styled.div`
  padding: ${({ theme }) => theme.spacing[2]};
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const AssetSearchInput = styled.input`
  width: 100%;
  padding: ${({ theme }) => theme.spacing[1]} ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  outline: none;

  &:focus {
    border-color: ${({ theme }) => theme.colors.primary.main};
  }
`;

const AssetCheckList = styled.div`
  max-height: 150px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
`;

const AssetCheckItem = styled.label`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: 4px ${({ theme }) => theme.spacing[2]};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  cursor: pointer;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  transition: background ${({ theme }) => theme.transitions.base};

  &:hover {
    background: ${({ theme }) => theme.colors.neutral.background.dark};
  }
`;

const MiniCheckBox = styled.div`
  width: 16px;
  height: 16px;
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

const TypeDot = styled.span`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${({ $color }) => $color || '#888'};
  flex-shrink: 0;
`;

function DocumentUploadModal({ isOpen, onClose, assetId, uploadFn, revisionOf, revisionTitle, onSuccess }) {
  const { t } = useTranslation('docs');
  const { showNotification } = useNotifications();
  const fileInputRef = useRef(null);

  const isRevision = !!revisionOf;
  const isStandalone = !assetId && !isRevision && !uploadFn;
  const [file, setFile] = useState(null);
  const [title, setTitle] = useState(revisionTitle || '');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('manual');
  const [reviewDate, setReviewDate] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Asset linking (standalone only)
  const [assetSectionOpen, setAssetSectionOpen] = useState(false);
  const [allAssets, setAllAssets] = useState([]);
  const [assetsLoading, setAssetsLoading] = useState(false);
  const [assetsLoaded, setAssetsLoaded] = useState(false);
  const [assetSearch, setAssetSearch] = useState('');
  const [selectedAssetIds, setSelectedAssetIds] = useState(new Set());

  // Lazy-load assets when section is first expanded
  useEffect(() => {
    if (!assetSectionOpen || assetsLoaded) return;
    const load = async () => {
      setAssetsLoading(true);
      try {
        const response = await api.assetTree.getAll({ limit: 500 });
        const data = unwrapResponse(response);
        setAllAssets(Array.isArray(data) ? data : data.assets || []);
        setAssetsLoaded(true);
      } catch (err) {
        console.error('Failed to load assets:', err);
      } finally {
        setAssetsLoading(false);
      }
    };
    load();
  }, [assetSectionOpen, assetsLoaded]);

  const filteredAssets = useMemo(() => {
    if (!assetSearch.trim()) return allAssets;
    const regex = new RegExp(assetSearch.trim(), 'i');
    return allAssets.filter(a => regex.test(a.name) || regex.test(a.assetType?.name || ''));
  }, [allAssets, assetSearch]);

  const toggleAsset = useCallback((id) => {
    setSelectedAssetIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }, []);

  const handleFileSelect = (e) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    setFile(selected);
    if (!title && !isRevision) {
      setTitle(selected.name.replace(/\.[^/.]+$/, ''));
    }
  };

  const handleDropZoneClick = () => {
    fileInputRef.current?.click();
  };

  const handleRemoveFile = () => {
    setFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) {
      showNotification({ type: 'error', message: t('documentUploadModal.pleaseSelectAFile') });
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('document', file);
      formData.append('title', title || file.name);
      formData.append('description', description);
      formData.append('category', category);
      if (reviewDate) formData.append('reviewDate', reviewDate);
      if (isStandalone && selectedAssetIds.size > 0) {
        formData.append('assetIds', JSON.stringify([...selectedAssetIds]));
      }

      let response;
      if (isRevision) {
        response = await api.documents.uploadRevision(revisionOf, formData);
      } else if (uploadFn) {
        response = await uploadFn(formData);
      } else if (assetId) {
        response = await api.documents.uploadForAsset(assetId, formData);
      } else {
        response = await api.documents.uploadStandalone(formData);
      }
      unwrapResponse(response);
      showNotification({
        type: 'success',
        message: isRevision
          ? t('documentUploadModal.newRevisionUploadedProcessingWill')
          : t('documentUploadModal.documentUploadedProcessingWillBegin')
      });
      onSuccess?.();
      onClose();
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'docs:documentUploadModal.failedToUploadDocument') });
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <ModalBackground onClick={onClose}>
      <StyledModalContent onClick={(e) => e.stopPropagation()}>
        <ModalHeader>
          <ModalTitle>
            {isRevision ? <History size={18} /> : <Upload size={18} />}
            {isRevision ? t('documentUploadModal.uploadNewRevision') : t('documentUploadModal.uploadDocument')}
          </ModalTitle>
          <CloseButton onClick={onClose}><X size={18} /></CloseButton>
        </ModalHeader>

        <form onSubmit={handleSubmit}>
          <FormBody>
            {/* File Selection */}
            <FormGroup>
              <FormSectionHeader>{t('documentUploadModal.file')}</FormSectionHeader>
              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPTED_TYPES}
                onChange={handleFileSelect}
                style={{ display: 'none' }}
              />
              {!file ? (
                <DropZone onClick={handleDropZoneClick} $hasFile={false}>
                  <FileText size={32} style={{ opacity: 0.4 }} />
                  <DropZoneText>{t('documentUploadModal.clickToSelectAPdf')}</DropZoneText>
                </DropZone>
              ) : (
                <SelectedFile>
                  <FileText size={16} />
                  <FileName>{file.name}</FileName>
                  <FileSizeText>{formatFileSize(file.size)}</FileSizeText>
                  <IconActionButton $variant="danger" $size="sm" type="button" onClick={handleRemoveFile} title={t('documentUploadModal.removeFile')} aria-label={t('documentUploadModal.removeFile')}>
                    <X size={14} aria-hidden="true" />
                  </IconActionButton>
                </SelectedFile>
              )}
            </FormGroup>

            {/* Title */}
            {!isRevision && (
              <FormGroup>
                <Label>{t('documentUploadModal.title')}</Label>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t('documentUploadModal.documentTitle')}
                  maxLength={200}
                />
              </FormGroup>
            )}

            {/* Category */}
            {!isRevision && (
              <FormGroup>
                <Label>{t('documentUploadModal.category')}</Label>
                <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                  {DOCUMENT_CATEGORIES.map(c => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </Select>
              </FormGroup>
            )}

            {/* Review Date */}
            <FormGroup>
              <Label>{t('documentUploadModal.reviewDateOptional')}</Label>
              <Input
                type="date"
                value={reviewDate}
                onChange={(e) => setReviewDate(e.target.value)}
              />
            </FormGroup>

            {/* Description */}
            <FormGroup>
              <Label>{t('documentUploadModal.descriptionOptional')}</Label>
              <TextArea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={isRevision ? t('documentUploadModal.whatChangedInThisRevision') : t('documentUploadModal.briefDescriptionOfThisDocument')}
                maxLength={500}
                rows={3}
              />
            </FormGroup>

            {/* Link to Assets (standalone uploads only) */}
            {isStandalone && (
              <FormGroup>
                <AssetSectionToggle type="button" onClick={() => setAssetSectionOpen(o => !o)}>
                  <ToggleLeft>
                    <Link2 size={14} />
                   {t('documentUploadModal.linkToAssets')}
                    {selectedAssetIds.size > 0 && (
                      <SelectedBadge>{selectedAssetIds.size}</SelectedBadge>
                    )}
                  </ToggleLeft>
                  <ChevronIcon $open={assetSectionOpen}>
                    <ChevronDown size={16} />
                  </ChevronIcon>
                </AssetSectionToggle>
                <AssetPanel $open={assetSectionOpen}>
                  <AssetPanelInner>
                    {assetsLoading ? (
                      <div style={{ textAlign: 'center', padding: '8px 0' }}>
                        <Loader size={16} className="spin" />
                      </div>
                    ) : (
                      <>
                        <AssetSearchInput
                          value={assetSearch}
                          onChange={(e) => setAssetSearch(e.target.value)}
                          aria-label={t('documentUploadModal.searchAssets')}
                          placeholder={t('documentUploadModal.searchAssets')}
                        />
                        <AssetCheckList>
                          {filteredAssets.map(asset => {
                            const checked = selectedAssetIds.has(asset._id);
                            return (
                              <AssetCheckItem key={asset._id} onClick={() => toggleAsset(asset._id)}>
                                <MiniCheckBox $checked={checked}>
                                  {checked && <Check size={10} color="white" />}
                                </MiniCheckBox>
                                <TypeDot $color={asset.assetType?.color} />
                                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {asset.name}
                                </span>
                              </AssetCheckItem>
                            );
                          })}
                          {filteredAssets.length === 0 && assetsLoaded && (
                            <div style={{ textAlign: 'center', padding: '8px', fontSize: '12px', color: '#888' }}>
                              {assetSearch ? t('documentUploadModal.noMatchingAssets') : t('documentUploadModal.noAssetsAvailable')}
                            </div>
                          )}
                        </AssetCheckList>
                      </>
                    )}
                  </AssetPanelInner>
                </AssetPanel>
              </FormGroup>
            )}
          </FormBody>

          <ModalFormActions>
            <Button type="button" $variant="outline" onClick={onClose} disabled={submitting}>
             {t('documentUploadModal.cancel')}
            </Button>
            <Button type="submit" disabled={!file || submitting}>
              {submitting ? t('documentUploadModal.uploading') : isRevision ? t('documentUploadModal.uploadRevision') : t('documentUploadModal.upload')}
            </Button>
          </ModalFormActions>
        </form>
      </StyledModalContent>
    </ModalBackground>
  );
}

DocumentUploadModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  assetId: PropTypes.string,
  uploadFn: PropTypes.func,
  revisionOf: PropTypes.string,
  revisionTitle: PropTypes.string,
  onSuccess: PropTypes.func
};

export default DocumentUploadModal;
