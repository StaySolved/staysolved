// client/src/components/app/AssetTree/components/AssetDocumentsSection.js
// Collapsible section inside AssetDetailPanel showing documents list

import React, { useState, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { FileText, Upload, Trash2, RefreshCw, ChevronDown, ChevronRight, ExternalLink, Eye, Loader, Link2, Unlink } from 'lucide-react';
import { api } from '../../../../utils/apiClient';
import { unwrapResponse } from '../../../../utils/unwrapResponse';
import { useNotifications } from '../../../../hooks/useNotifications';
import { Badge, ConfirmationModal, FormSectionHeader } from '../../common';
import { DOCUMENT_CATEGORY_LABELS } from '../../../../utils/assetConstants';
import { SmallIconButton } from '../shared/AssetTreeShared';
import DocumentUploadModal from '../../DocumentControl/components/DocumentUploadModal';
import LinkDocumentModal from '../../DocumentControl/components/LinkDocumentModal';
import PageReferenceViewer from '../../AIChat/PageReferenceViewer';
import i18n from '../../../../i18n';
import { errorMessage } from '../../../../i18n/errors';
import { pressable } from '../../../../utils/pressable';

const STATUS_CONFIG = {
  pending: { get label() { return i18n.t('assets:assetDocumentsSection.pending'); }, variant: 'warning' },
  processing: { get label() { return i18n.t('assets:assetDocumentsSection.processing'); }, variant: 'warning' },
  completed: { get label() { return i18n.t('assets:assetDocumentsSection.ready'); }, variant: 'success' },
  failed: { get label() { return i18n.t('assets:assetDocumentsSection.failed'); }, variant: 'error' }
};

const SectionWrapper = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing[5]};
`;

const SectionHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  cursor: pointer;
  user-select: none;
`;

const HeaderLeft = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const DocCount = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  background: ${({ theme }) => theme.colors.neutral.background.main};
  padding: 2px 8px;
  border-radius: 10px;
`;

const DocList = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-top: ${({ theme }) => theme.spacing[3]};
`;

const DocItem = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[2]} ${({ theme }) => theme.spacing[3]};
  background: ${({ theme }) => theme.colors.neutral.background.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  transition: background ${({ theme }) => theme.transitions.base};

  &:hover {
    background: ${({ theme }) => theme.colors.neutral.background.dark};
  }
`;

const DocInfo = styled.div`
  flex: 1;
  min-width: 0;
`;

const DocTitle = styled.div`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: ${({ $clickable }) => $clickable ? 'pointer' : 'default'};
  color: ${({ theme, $clickable }) => $clickable ? theme.colors.primary.text : 'inherit'};

  &:hover {
    ${({ theme, $clickable }) => $clickable && `text-decoration: underline; color: ${theme.colors.primary.textStrong || theme.colors.primary.text};`}
  }
`;

const DocMeta = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-top: 2px;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const DocActions = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  flex-shrink: 0;
`;


const EmptyDocs = styled.div`
  text-align: center;
  padding: ${({ theme }) => theme.spacing[4]};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

const UploadBtn = styled.button`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => theme.spacing[1]} ${({ theme }) => theme.spacing[2]};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background: ${({ theme }) => theme.colors.neutral.background.light};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.base};

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary.main};
    color: ${({ theme }) => theme.colors.primary.text};
  }
`;

const HeaderActions = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const ReprocessBanner = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: ${({ theme }) => theme.spacing[2]} ${({ theme }) => theme.spacing[3]};
  margin-top: ${({ theme }) => theme.spacing[2]};
  background: ${({ theme }) => theme.colors.status.warning}10;
  border: 1px solid ${({ theme }) => theme.colors.status.warning}40;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const ProcessingIndicator = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.status.warning};
`;

const SharedBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.primary.text};
  background: ${({ theme }) => theme.colors.primary.main}12;
  padding: 1px 6px;
  border-radius: 8px;
  white-space: nowrap;
`;

function AssetDocumentsSection({ assetId, canManage = false }) {
  const { t } = useTranslation('assets');
  const { showNotification } = useNotifications();

  const [expanded, setExpanded] = useState(false);
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState({ open: false, doc: null, action: 'delete' });
  const [reprocessing, setReprocessing] = useState(false);
  const [viewingDoc, setViewingDoc] = useState(null);

  const fetchDocuments = useCallback(async () => {
    if (!assetId) return;
    setLoading(true);
    try {
      const response = await api.assetDocuments.list(assetId);
      const data = unwrapResponse(response);
      setDocuments(Array.isArray(data) ? data : []);
      setLoaded(true);
    } catch (error) {
      console.error('Failed to fetch documents:', error);
      setDocuments([]);
      setLoaded(true);
    } finally {
      setLoading(false);
    }
  }, [assetId]);

  // Fetch when expanded for the first time, or when assetId changes
  useEffect(() => {
    if (expanded && !loaded) {
      fetchDocuments();
    }
  }, [expanded, loaded, fetchDocuments]);

  // Reset when asset changes
  useEffect(() => {
    setDocuments([]);
    setLoaded(false);
    setExpanded(false);
  }, [assetId]);

  const handleConfirmAction = useCallback(async () => {
    const doc = confirmDialog.doc;
    if (!doc) return;
    try {
      if (confirmDialog.action === 'unlink') {
        await api.assetDocuments.unlinkFromAsset(doc._id, assetId);
        showNotification({ type: 'success', message: t('assetDocumentsSection.removedFromThisAsset', { title: doc.title }) });
      } else {
        await api.assetDocuments.delete(doc._id);
        showNotification({ type: 'success', message: `"${doc.title}" deleted` });
      }
      setConfirmDialog({ open: false, doc: null, action: 'delete' });
      fetchDocuments();
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'assets:assetDocumentsSection.failedToPerformAction') });
    }
  }, [confirmDialog.doc, confirmDialog.action, assetId, showNotification, fetchDocuments, t]);

  const handleReprocess = useCallback(async (doc) => {
    try {
      await api.assetDocuments.reprocess(doc._id);
      showNotification({ type: 'info', message: `Reprocessing "${doc.title}"...` });
      // Refresh after a delay to show updated status
      setTimeout(fetchDocuments, 2000);
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'assets:assetDocumentsSection.failedToReprocess') });
    }
  }, [showNotification, fetchDocuments]);

  const handleReprocessAll = useCallback(async () => {
    setReprocessing(true);
    try {
      const response = await api.assetDocuments.reprocessAll();
      const data = unwrapResponse(response);
      const queued = data?.queued || 0;
      if (queued > 0) {
        showNotification({ type: 'info', message: t('assetDocumentsSection.reprocessingDocumentSWithV2', { queued }) });
        // Poll for updates while reprocessing
        const pollInterval = setInterval(fetchDocuments, 5000);
        setTimeout(() => {
          clearInterval(pollInterval);
          setReprocessing(false);
          fetchDocuments();
        }, queued * 10000); // Rough estimate: ~10s per document
      } else {
        showNotification({ type: 'success', message: t('assetDocumentsSection.allDocumentsAlreadyAtLatest') });
        setReprocessing(false);
      }
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'assets:assetDocumentsSection.failedToStartReprocessing') });
      setReprocessing(false);
    }
  }, [showNotification, fetchDocuments, t]);

  const handleUploadSuccess = useCallback(() => {
    fetchDocuments();
  }, [fetchDocuments]);

  const handleLinkSuccess = useCallback(() => {
    fetchDocuments();
  }, [fetchDocuments]);

  const toggleExpand = () => setExpanded(prev => !prev);

  // Count documents needing reprocessing (v1 or no version)
  const v1Docs = documents.filter(d => !d.processingVersion || d.processingVersion < 2);
  const hasV1Docs = v1Docs.length > 0;

  return (
    <SectionWrapper>
      <SectionHeader {...pressable(toggleExpand)}>
        <HeaderLeft>
          {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          <FormSectionHeader style={{ margin: 0, cursor: 'pointer' }}>
            <FileText size={14} />
           {t('assetDocumentsSection.documents')}
          </FormSectionHeader>
          {loaded && <DocCount>{documents.length}</DocCount>}
        </HeaderLeft>
        {canManage && (
          <HeaderActions onClick={(e) => e.stopPropagation()}>
            <UploadBtn onClick={() => setLinkOpen(true)}>
              <Link2 size={12} /> {t('assetDocumentsSection.linkExisting')}
            </UploadBtn>
            <UploadBtn onClick={() => setUploadOpen(true)}>
              <Upload size={12} /> {t('assetDocumentsSection.upload')}
            </UploadBtn>
          </HeaderActions>
        )}
      </SectionHeader>

      {expanded && (
        <>
          {canManage && hasV1Docs && loaded && (
            <ReprocessBanner>
              <span>{t('assetDocumentsSection.documentSCanBeUpgraded', { count: v1Docs.length })}</span>
              <UploadBtn
                onClick={handleReprocessAll}
                disabled={reprocessing}
                style={{ opacity: reprocessing ? 0.6 : 1 }}
              >
                {reprocessing ? (
                  <><Loader size={12} className="spin" /> {t('assetDocumentsSection.reprocessing')}</>
                ) : (
                  <><RefreshCw size={12} /> {t('assetDocumentsSection.reprocessAll')}</>
                )}
              </UploadBtn>
            </ReprocessBanner>
          )}

          {loading && !loaded ? (
            <EmptyDocs><Loader size={16} /> {t('assetDocumentsSection.loading')}</EmptyDocs>
          ) : documents.length === 0 ? (
            <EmptyDocs>{t('assetDocumentsSection.noDocumentsAttachedToThis')}</EmptyDocs>
          ) : (
            <DocList>
              {documents.map(doc => {
                const status = STATUS_CONFIG[doc.processingStatus] || STATUS_CONFIG.pending;
                return (
                  <DocItem key={doc._id}>
                    <FileText size={16} style={{ flexShrink: 0, opacity: 0.6 }} />
                    <DocInfo>
                      <DocTitle
                        $clickable={doc.totalPages > 0 && doc.processingStatus === 'completed'}
                        onClick={() => {
                          if (doc.totalPages > 0 && doc.processingStatus === 'completed') {
                            setViewingDoc(doc);
                          }
                        }}
                        title={doc.totalPages > 0 && doc.processingStatus === 'completed' ? t('assetDocumentsSection.clickToViewDocument') : doc.title}
                      >
                        {doc.title}
                      </DocTitle>
                      <DocMeta>
                        <Badge $variant="neutral">{DOCUMENT_CATEGORY_LABELS[doc.category] || doc.category}</Badge>
                        <Badge $variant={status.variant}>{status.label}</Badge>
                        {doc.chunkCount > 0 && <span>{t('assetDocumentsSection.chunks', { chunkCount: doc.chunkCount })}</span>}
                        {doc.totalPages > 0 && <span>{t('assetDocumentsSection.pages', { totalPages: doc.totalPages })}</span>}
                        {(doc.assets?.length || 0) > 1 && (
                          <SharedBadge title={doc.assets.map(a => a.name || a).join(', ')}>
                            <Link2 size={9} /> {t('assetDocumentsSection.usedByAssets', { count: doc.assets.length })}
                          </SharedBadge>
                        )}
                        {doc.processingStatus === 'processing' && (
                          <ProcessingIndicator>
                            <Loader size={10} className="spin" /> {t('assetDocumentsSection.processing2')}
                          </ProcessingIndicator>
                        )}
                      </DocMeta>
                    </DocInfo>
                    <DocActions>
                      {doc.totalPages > 0 && doc.processingStatus === 'completed' && (
                        <SmallIconButton onClick={() => setViewingDoc(doc)} title={t('assetDocumentsSection.viewDocument')}>
                          <Eye size={14} />
                        </SmallIconButton>
                      )}
                      {doc.file?.url && (
                        <SmallIconButton as="a" href={doc.file.url} target="_blank" rel="noopener noreferrer" title={t('assetDocumentsSection.downloadFile')}>
                          <ExternalLink size={14} />
                        </SmallIconButton>
                      )}
                      {canManage && (doc.processingStatus === 'failed' || !doc.processingVersion || doc.processingVersion < 2) && doc.processingStatus !== 'processing' && (
                        <SmallIconButton onClick={() => handleReprocess(doc)} title={t('assetDocumentsSection.reprocessWithV2Pipeline')}>
                          <RefreshCw size={14} />
                        </SmallIconButton>
                      )}
                      {canManage && (doc.assets?.length || 0) > 1 && (
                        <SmallIconButton
                          onClick={() => setConfirmDialog({ open: true, doc, action: 'unlink' })}
                          title={t('assetDocumentsSection.removeFromThisAsset')}
                        >
                          <Unlink size={14} />
                        </SmallIconButton>
                      )}
                      {canManage && (
                        <SmallIconButton $danger onClick={() => setConfirmDialog({ open: true, doc, action: 'delete' })} title={t('assetDocumentsSection.deleteDocumentPermanently')}>
                          <Trash2 size={14} />
                        </SmallIconButton>
                      )}
                    </DocActions>
                  </DocItem>
                );
              })}
            </DocList>
          )}

        </>
      )}

      {/* Upload Modal */}
      {uploadOpen && (
        <DocumentUploadModal
          isOpen={uploadOpen}
          onClose={() => setUploadOpen(false)}
          assetId={assetId}
          onSuccess={handleUploadSuccess}
        />
      )}

      {/* Link Existing Document Modal */}
      {linkOpen && (
        <LinkDocumentModal
          isOpen={linkOpen}
          onClose={() => setLinkOpen(false)}
          assetId={assetId}
          onSuccess={handleLinkSuccess}
        />
      )}

      {/* Document Viewer */}
      {viewingDoc && (
        <PageReferenceViewer
          documentId={viewingDoc._id}
          pageNumber={1}
          sourceTitle={viewingDoc.title}
          totalPages={viewingDoc.totalPages || 0}
          onClose={() => setViewingDoc(null)}
        />
      )}

      {/* Delete / Unlink Confirmation */}
      <ConfirmationModal
        isOpen={confirmDialog.open}
        onClose={() => setConfirmDialog({ open: false, doc: null, action: 'delete' })}
        onConfirm={handleConfirmAction}
        title={confirmDialog.action === 'unlink' ? t('assetDocumentsSection.removeFromAsset') : t('assetDocumentsSection.deleteDocument')}
        message={
          confirmDialog.action === 'unlink'
            ? t('assetDocumentsSection.removeFromThisAssetThe', { title: confirmDialog.doc?.title, value: (confirmDialog.doc?.assets?.length || 1) - 1 })
            : (confirmDialog.doc?.assets?.length || 0) > 1
              ? t('assetDocumentsSection.areYouSureYouWant', { title: confirmDialog.doc?.title, count: confirmDialog.doc.assets.length })
              : t('assetDocumentsSection.areYouSureYouWant2', { title: confirmDialog.doc?.title })
        }
        confirmText={confirmDialog.action === 'unlink' ? t('assetDocumentsSection.remove') : t('assetDocumentsSection.delete')}
        confirmVariant="danger"
      />
    </SectionWrapper>
  );
}

AssetDocumentsSection.propTypes = {
  assetId: PropTypes.string.isRequired,
  canManage: PropTypes.bool
};

export default AssetDocumentsSection;
