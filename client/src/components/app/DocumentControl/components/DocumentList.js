// client/src/components/app/DocumentControl/components/DocumentList.js
// System-wide document list for the Document Control module

import React, { useState, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { FileText, BookOpen, ExternalLink, Eye, Edit2, Link2, RefreshCw, Trash2, History, AlertTriangle, Clock, Loader } from 'lucide-react';
import { api } from '../../../../utils/apiClient';
import { unwrapResponse } from '../../../../utils/unwrapResponse';
import { useNotifications } from '../../../../hooks/useNotifications';
import { useAddressFilters } from '../../../../hooks/useAddressFilters';
import { hasPermission } from '../../../../utils/permissions';
import {
  Badge, ClassificationBadge, ConfirmationModal, Pagination, SearchBox, LoadingSpinner, EmptyState,
  IconActionButton, CollapsibleFilterBar, FilterBar, FilterGroup, FilterLabel, FilterSelect
} from '../../common';
import { DOCUMENT_CATEGORIES, DOCUMENT_CATEGORY_LABELS } from '../../../../utils/assetConstants';
import { STATUS_CONFIG, REVIEW_STATUS_CONFIG, STATUS_OPTIONS, REVIEW_STATUS_OPTIONS, CONTENT_TYPE_OPTIONS } from '../documentConstants';
import PageReferenceViewer from '../../AIChat/PageReferenceViewer';
import AuthoredDocumentViewer from './AuthoredDocumentViewer';
import LinkAssetsModal from './LinkAssetsModal';
import i18n from '../../../../i18n';
import { errorMessage } from '../../../../i18n/errors';
import { pressable } from '../../../../utils/pressable';

const CATEGORY_OPTIONS = [
  { value: '', get label() { return i18n.t('docs:documentList.allCategories'); } },
  ...DOCUMENT_CATEGORIES.map(c => ({ value: c.value, label: c.label }))
];

const Container = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[3]};
`;

const DocCount = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const DocList = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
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

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-wrap: wrap;
    padding: ${({ theme }) => theme.spacing[3]};
  }
`;

const DocIcon = styled.div`
  flex-shrink: 0;
  opacity: 0.6;
  display: flex;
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
  flex-wrap: wrap;
`;

const DocActions = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  flex-shrink: 0;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: 100%;
    justify-content: flex-end;
    border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
    padding-top: ${({ theme }) => theme.spacing[2]};
    margin-top: ${({ theme }) => theme.spacing[1]};
  }
`;

const MetaBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme, $variant }) =>
    $variant === 'error' ? theme.colors.status.error :
    $variant === 'warning' ? theme.colors.status.warning :
    $variant === 'success' ? theme.colors.status.success :
    $variant === 'primary' ? theme.colors.primary.text :
    theme.colors.neutral.text.secondary};
  background: ${({ theme, $variant }) =>
    ($variant === 'error' ? theme.colors.status.error :
    $variant === 'warning' ? theme.colors.status.warning :
    $variant === 'success' ? theme.colors.status.success :
    $variant === 'primary' ? theme.colors.primary.main :
    theme.colors.neutral.background.dark) + '12'};
  padding: 1px 6px;
  border-radius: 8px;
  white-space: nowrap;
`;

const ProcessingIndicator = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.status.warning};
`;

// The list's filters live in the page's address (useAddressFilters), so useViews keeps and names them
const ADDRESS_FILTERS = { q: '', category: '', type: '', status: '', review: '' };

function DocumentList({ user, onUpload, onViewVersions, onViewDetail, onEditAuthored }) {
  const { t } = useTranslation('docs');
  const { showNotification } = useNotifications();
  const canManage = hasPermission(user, 'MANAGE_DOCUMENTS');

  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pagination, setPagination] = useState({ page: 1, limit: 50, total: 0, pages: 0 });

  // Filters, in the address. The words searched for are typed here and go into the address
  // after a pause; a saved view that names other words puts them in the box.
  const { filters, setFilter } = useAddressFilters(ADDRESS_FILTERS);
  const { q: searchDebounced, category, type: contentType, status, review: reviewStatus } = filters;
  const setCategory = value => setFilter('category', value);
  const setContentType = value => setFilter('type', value);
  const setStatus = value => setFilter('status', value);
  const setReviewStatus = value => setFilter('review', value);
  const [search, setSearch] = useState(searchDebounced);
  useEffect(() => { setSearch(searchDebounced); }, [searchDebounced]);

  // Modals
  const [viewingDoc, setViewingDoc] = useState(null);
  const [viewingAuthored, setViewingAuthored] = useState(null);
  const [linkAssetsDoc, setLinkAssetsDoc] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState({ open: false, doc: null });

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => { if (search !== searchDebounced) setFilter('q', search); }, 300);
    return () => clearTimeout(timer);
  }, [search, searchDebounced, setFilter]);

  const fetchDocuments = useCallback(async (page = 1) => {
    setLoading(true);
    try {
      const params = { page, limit: 50 };
      if (searchDebounced) params.q = searchDebounced;
      if (category) params.category = category;
      if (contentType) params.contentType = contentType;
      if (status) params.status = status;
      if (reviewStatus) params.reviewStatus = reviewStatus;

      const response = await api.documents.listAll(params);
      const data = unwrapResponse(response);
      setDocuments(data.documents || []);
      setPagination(data.pagination || { page: 1, limit: 50, total: 0, pages: 0 });
    } catch (error) {
      console.error('Failed to fetch documents:', error);
      setDocuments([]);
    } finally {
      setLoading(false);
    }
  }, [searchDebounced, category, contentType, status, reviewStatus]);

  useEffect(() => {
    fetchDocuments(1);
  }, [fetchDocuments]);

  const handlePageChange = useCallback((newPage) => {
    fetchDocuments(newPage);
  }, [fetchDocuments]);

  const handleDelete = useCallback(async () => {
    const doc = confirmDialog.doc;
    if (!doc) return;
    try {
      await api.documents.delete(doc._id);
      showNotification({ type: 'success', message: `"${doc.title}" deleted` });
      setConfirmDialog({ open: false, doc: null });
      fetchDocuments(pagination.page);
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'docs:documentList.failedToDeleteDocument') });
    }
  }, [confirmDialog.doc, showNotification, fetchDocuments, pagination.page]);

  const handleReprocess = useCallback(async (doc) => {
    try {
      await api.documents.reprocess(doc._id);
      showNotification({ type: 'info', message: `Reprocessing "${doc.title}"...` });
      setTimeout(() => fetchDocuments(pagination.page), 2000);
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'docs:documentList.failedToReprocess') });
    }
  }, [showNotification, fetchDocuments, pagination.page]);

  // Expose refresh for parent to call after upload
  useEffect(() => {
    if (onUpload) {
      onUpload.current = () => fetchDocuments(1);
    }
  }, [onUpload, fetchDocuments]);

  const hasFilters = !!(searchDebounced || category || status || reviewStatus || contentType);
  const activeFilterCount = [searchDebounced, category, contentType, status, reviewStatus].filter(Boolean).length;

  return (
    <Container>
      <CollapsibleFilterBar
        title={t('documentList.filters')}
        activeFilterCount={activeFilterCount}
        defaultOpen={false}
      >
        <FilterBar>
          <FilterGroup>
            <FilterLabel>{t('documentList.search')}</FilterLabel>
            <SearchBox
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('documentList.searchDocuments')}
              maxWidth="300px"
              margin={0}
            />
          </FilterGroup>
          <FilterGroup>
            <FilterLabel>{t('documentList.type')}</FilterLabel>
            <FilterSelect value={contentType} onChange={(e) => setContentType(e.target.value)}>
              {CONTENT_TYPE_OPTIONS.map(opt => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </FilterSelect>
          </FilterGroup>
          <FilterGroup>
            <FilterLabel>{t('documentList.category')}</FilterLabel>
            <FilterSelect value={category} onChange={(e) => setCategory(e.target.value)}>
              {CATEGORY_OPTIONS.map(opt => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </FilterSelect>
          </FilterGroup>
          <FilterGroup>
            <FilterLabel>{t('documentList.status')}</FilterLabel>
            <FilterSelect value={status} onChange={(e) => setStatus(e.target.value)}>
              {STATUS_OPTIONS.map(opt => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </FilterSelect>
          </FilterGroup>
          <FilterGroup>
            <FilterLabel>{t('documentList.review')}</FilterLabel>
            <FilterSelect value={reviewStatus} onChange={(e) => setReviewStatus(e.target.value)}>
              {REVIEW_STATUS_OPTIONS.map(opt => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </FilterSelect>
          </FilterGroup>
        </FilterBar>
      </CollapsibleFilterBar>

      <DocCount>{t('documentList.documentCount', { count: pagination.total })}</DocCount>

      {loading ? (
        <LoadingSpinner message={t('documentList.loadingDocuments')} />
      ) : documents.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={hasFilters ? t('documentList.noDocumentsMatchYourFilters') : t('documentList.noDocumentsUploadedYet')}
          message={hasFilters ? t('documentList.tryAdjustingYourSearchOr') : t('documentList.uploadADocumentOrCreate')}
        />
      ) : (
        <DocList>
          {documents.map(doc => {
            const isAuthored = doc.contentType === 'authored';
            const statusCfg = STATUS_CONFIG[doc.processingStatus] || STATUS_CONFIG.pending;
            const linkedAssets = doc.assets || [];
            const isOrphan = !isAuthored && linkedAssets.length === 0;
            const reviewCfg = doc.reviewStatus ? REVIEW_STATUS_CONFIG[doc.reviewStatus] : null;
            const isFileViewable = !isAuthored && doc.totalPages > 0 && doc.processingStatus === 'completed';

            return (
              <DocItem key={doc._id}>
                <DocIcon>
                  {isAuthored ? <BookOpen size={16} /> : <FileText size={16} />}
                </DocIcon>
                <DocInfo>
                  <DocTitle
                    $clickable={isAuthored || isFileViewable}
                    {...pressable(() => {
                      if (isAuthored) setViewingAuthored(doc);
                      else if (isFileViewable) setViewingDoc(doc);
                    })}
                    title={isAuthored ? t('documentList.clickToViewArticle') : isFileViewable ? t('documentList.clickToViewDocument') : doc.title}
                  >
                    {doc.title}
                  </DocTitle>
                  <DocMeta>
                    <Badge $variant="neutral">{DOCUMENT_CATEGORY_LABELS[doc.category] || doc.category}</Badge>
                    <ClassificationBadge classification={doc.classification} />
                    {isAuthored ? (
                      <Badge $variant="info">{t('documentList.authored')}</Badge>
                    ) : (
                      <Badge $variant={statusCfg.variant}>{statusCfg.label}</Badge>
                    )}
                    {doc.version > 1 && (
                      <MetaBadge>{t('documentList.version', { version: doc.version })}</MetaBadge>
                    )}
                    {reviewCfg && (
                      <MetaBadge $variant={reviewCfg.variant}>
                        {doc.reviewStatus === 'overdue' ? <AlertTriangle size={9} /> : <Clock size={9} />}
                        {reviewCfg.label}
                      </MetaBadge>
                    )}
                    {!isAuthored && doc.chunkCount > 0 && <span>{t('documentList.chunks', { chunkCount: doc.chunkCount })}</span>}
                    {!isAuthored && doc.totalPages > 0 && <span>{t('documentList.pages', { totalPages: doc.totalPages })}</span>}
                    {linkedAssets.length > 0 && (
                      <MetaBadge $variant="primary" title={linkedAssets.map(a => a.name || a).join(', ')}>
                        <Link2 size={9} /> {t('documentList.assetCount', { count: linkedAssets.length })}
                      </MetaBadge>
                    )}
                    {isOrphan && (
                      <MetaBadge $variant="warning">{t('documentList.standalone')}</MetaBadge>
                    )}
                    {isAuthored && !doc.isPublished && (
                      <Badge $variant="warning">{t('documentList.draft')}</Badge>
                    )}
                    {doc.uploadedBy?.name && <span>{t('documentList.by', { name: doc.uploadedBy.name })}</span>}
                    {!isAuthored && doc.processingStatus === 'processing' && (
                      <ProcessingIndicator>
                        <Loader size={10} className="spin" /> {t('documentList.processing')}
                      </ProcessingIndicator>
                    )}
                  </DocMeta>
                </DocInfo>
                <DocActions>
                  {isAuthored && (
                    <IconActionButton onClick={() => setViewingAuthored(doc)} title={t('documentList.viewArticle')}>
                      <Eye size={14} />
                    </IconActionButton>
                  )}
                  {isFileViewable && (
                    <IconActionButton onClick={() => setViewingDoc(doc)} title={t('documentList.viewDocument')}>
                      <Eye size={14} />
                    </IconActionButton>
                  )}
                  {isAuthored && canManage && onEditAuthored && (
                    <IconActionButton onClick={() => onEditAuthored(doc)} title={t('documentList.editArticle')}>
                      <Edit2 size={14} />
                    </IconActionButton>
                  )}
                  {!isAuthored && doc.file?.url && (
                    <IconActionButton as="a" href={doc.file.url} target="_blank" rel="noopener noreferrer" title={t('documentList.downloadFile')}>
                      <ExternalLink size={14} />
                    </IconActionButton>
                  )}
                  {/* Also on a first version: this is where a new revision is uploaded */}
                  {!isAuthored && onViewVersions && (canManage || doc.version > 1) && (
                    <IconActionButton onClick={() => onViewVersions(doc)} title={canManage ? t('documentList.versionsAndRevise') : t('documentList.versionHistory')}>
                      <History size={14} />
                    </IconActionButton>
                  )}
                  {canManage && !isAuthored && (doc.processingStatus === 'failed' || !doc.processingVersion || doc.processingVersion < 2) && doc.processingStatus !== 'processing' && (
                    <IconActionButton onClick={() => handleReprocess(doc)} title={t('documentList.reprocess')}>
                      <RefreshCw size={14} />
                    </IconActionButton>
                  )}
                  {canManage && (
                    <IconActionButton onClick={() => setLinkAssetsDoc(doc)} title={t('documentList.linkToAssets')}>
                      <Link2 size={14} />
                    </IconActionButton>
                  )}
                  {canManage && (
                    <IconActionButton $variant="danger" onClick={() => setConfirmDialog({ open: true, doc })} title={t('documentList.deleteDocumentPermanently')}>
                      <Trash2 size={14} />
                    </IconActionButton>
                  )}
                </DocActions>
              </DocItem>
            );
          })}
        </DocList>
      )}

      <Pagination
        currentPage={pagination.page}
        totalPages={pagination.pages}
        totalItems={pagination.total}
        itemsPerPage={pagination.limit}
        onPageChange={handlePageChange}
        itemName="documents"
      />

      {/* File Document Viewer */}
      {viewingDoc && (
        <PageReferenceViewer
          documentId={viewingDoc._id}
          pageNumber={1}
          sourceTitle={viewingDoc.title}
          totalPages={viewingDoc.totalPages || 0}
          onClose={() => setViewingDoc(null)}
        />
      )}

      {/* Authored Document Viewer */}
      <AuthoredDocumentViewer
        isOpen={!!viewingAuthored}
        onClose={() => setViewingAuthored(null)}
        document={viewingAuthored}
      />

      {/* Delete Confirmation */}
      <ConfirmationModal
        isOpen={confirmDialog.open}
        onClose={() => setConfirmDialog({ open: false, doc: null })}
        onConfirm={handleDelete}
        title={t('documentList.deleteDocument')}
        message={
          (confirmDialog.doc?.assets?.length || 0) > 1
            ? t('documentList.areYouSureYouWant', { title: confirmDialog.doc?.title, count: confirmDialog.doc.assets.length })
            : t('documentList.areYouSureYouWant2', { title: confirmDialog.doc?.title })
        }
        confirmText={t('documentList.delete')}
        confirmVariant="danger"
      />

      {/* Link Assets Modal */}
      <LinkAssetsModal
        isOpen={!!linkAssetsDoc}
        onClose={() => setLinkAssetsDoc(null)}
        document={linkAssetsDoc}
        onSuccess={() => fetchDocuments(pagination.page)}
      />
    </Container>
  );
}

DocumentList.propTypes = {
  user: PropTypes.shape({
    id: PropTypes.string,
    permissions: PropTypes.array
  }).isRequired,
  onUpload: PropTypes.object,
  onViewVersions: PropTypes.func,
  onViewDetail: PropTypes.func,
  onEditAuthored: PropTypes.func
};

export default DocumentList;
