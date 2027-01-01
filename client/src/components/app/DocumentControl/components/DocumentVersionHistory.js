// client/src/components/app/DocumentControl/components/DocumentVersionHistory.js
// Version history panel for a document

import React, { useState, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { History, ExternalLink, Eye, X, Upload } from 'lucide-react';
import { api } from '../../../../utils/apiClient';
import { unwrapResponse } from '../../../../utils/unwrapResponse';
import { useNotifications } from '../../../../hooks/useNotifications';
import { hasPermission } from '../../../../utils/permissions';
import { errorMessage } from '../../../../i18n/errors';
import {
  Badge, Button, LoadingSpinner, EmptyState, IconActionButton,
  ModalBackground, ModalContent, ModalHeader, ModalTitle, CloseButton, ModalFormActions,
  SecondaryText,
  FormGroup,
  InputLabel,
  Select
} from '../../common';
import { formatDate, formatFileSize } from '../documentUtils';
import PageReferenceViewer from '../../AIChat/PageReferenceViewer';
import DocumentUploadModal from './DocumentUploadModal';

const StyledModalContent = styled(ModalContent)`
  max-width: 600px;
  width: 95vw;
`;

const Body = styled.div`
  padding: ${({ theme }) => theme.spacing[4]};
  max-height: 60vh;
  overflow-y: auto;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
  }
`;

const VersionList = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const VersionItem = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[3]};
  padding: ${({ theme }) => theme.spacing[3]};
  background: ${({ theme, $latest }) =>
    $latest ? `${theme.colors.primary.main}06` : theme.colors.neutral.background.main};
  border: 1px solid ${({ theme, $latest }) =>
    $latest ? `${theme.colors.primary.main}30` : 'transparent'};
  border-radius: ${({ theme }) => theme.borderRadius.base};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-wrap: wrap;
  }
`;

const VersionNumber = styled.div`
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  color: ${({ theme }) => theme.colors.primary.text};
  min-width: 40px;
  text-align: center;
`;

const VersionInfo = styled.div`
  flex: 1;
  min-width: 0;
`;

const VersionTitle = styled.div`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const VersionMeta = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-top: 2px;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  flex-wrap: wrap;
`;

const VersionDescription = styled.div`
  margin-top: 4px;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-style: italic;
`;

const VersionActions = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  flex-shrink: 0;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: 100%;
    justify-content: flex-end;
  }
`;

const ReadSection = styled.div`
  margin-top: ${({ theme }) => theme.spacing[4]};
  padding-top: ${({ theme }) => theme.spacing[3]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

function DocumentVersionHistory({ isOpen, onClose, documentId, documentTitle, user, onRefresh }) {
  const { t } = useTranslation('docs');
  const { showNotification } = useNotifications();
  const canManage = hasPermission(user, 'MANAGE_DOCUMENTS');
  const canApprove = hasPermission(user, 'APPROVE_DOCUMENTS');
  // Whose people must read it, and who has read the version in use
  const [roles, setRoles] = useState([]);
  const [readers, setReaders] = useState([]);
  const [busy, setBusy] = useState(false);

  const [versions, setVersions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewingDoc, setViewingDoc] = useState(null);
  const [uploadOpen, setUploadOpen] = useState(false);

  const fetchVersions = useCallback(async () => {
    if (!documentId) return;
    setLoading(true);
    try {
      const response = await api.documents.getVersions(documentId);
      const data = unwrapResponse(response);
      setVersions(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Failed to fetch versions:', error);
      showNotification({ type: 'error', message: t('documentVersionHistory.failedToLoadVersionHistory') });
    } finally {
      setLoading(false);
    }
  }, [documentId, showNotification, t]);

  useEffect(() => {
    if (isOpen) fetchVersions();
  }, [isOpen, fetchVersions]);

  const inUse = versions.find(ver => ver.isLatestVersion) || null;
  useEffect(() => {
    if (!isOpen || !inUse) return;
    api.documents.readers(inUse._id).then(res => setReaders(unwrapResponse(res)?.readers || [])).catch(() => setReaders([]));
  }, [isOpen, inUse]);
  useEffect(() => {
    if (isOpen && canManage) api.documents.roles().then(res => setRoles(unwrapResponse(res)?.roles || [])).catch(() => setRoles([]));
  }, [isOpen, canManage]);

  // One step, then the versions and the readers again
  const act = async (call, message) => {
    setBusy(true);
    try {
      await call();
      showNotification({ type: 'success', message });
      await fetchVersions();
      onRefresh?.();
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'docs:documentVersionHistory.failed') });
    } finally {
      setBusy(false);
    }
  };
  const mustRead = (inUse?.mustRead || []).map(String);
  const iRead = readers.some(one => String(one.person) === String(user?.id));

    const handleUploadSuccess = useCallback(() => {
    fetchVersions();
    onRefresh?.();
  }, [fetchVersions, onRefresh]);

  if (!isOpen) return null;

  return (
    <>
      <ModalBackground onClick={onClose}>
        <StyledModalContent onClick={(e) => e.stopPropagation()}>
          <ModalHeader>
            <ModalTitle>
              <History size={18} /> {t('documentVersionHistory.versionHistory')}
            </ModalTitle>
            <CloseButton onClick={onClose}><X size={18} /></CloseButton>
          </ModalHeader>

          <Body>
            {loading ? (
              <LoadingSpinner message={t('documentVersionHistory.loadingVersions')} />
            ) : versions.length === 0 ? (
              <EmptyState
                icon={History}
                title={t('documentVersionHistory.noVersionHistory')}
                message={t('documentVersionHistory.noVersionHistoryAvailableFor')}
              />
            ) : (
              <VersionList>
                {versions.map(ver => (
                  <VersionItem key={ver._id} $latest={ver.isLatestVersion}>
                    <VersionNumber>{t('documentList.version', { version: ver.version })}</VersionNumber>
                    <VersionInfo>
                      <VersionTitle>
                        {ver.title}
                        {ver.isLatestVersion && (
                          <Badge $variant="success">{t('documentVersionHistory.latest')}</Badge>
                        )}
                        {ver.approval?.waiting && (
                          <Badge $variant="warning" data-waiting>{t('documentVersionHistory.waitingApproval')}</Badge>
                        )}
                      </VersionTitle>
                      <VersionMeta>
                        <span>{formatDate(ver.createdAt, true)}</span>
                        {ver.uploadedBy?.name && <span>{t('documentVersionHistory.by', { name: ver.uploadedBy.name })}</span>}
                        {ver.file?.size && <span>{formatFileSize(ver.file.size)}</span>}
                        {ver.totalPages > 0 && <span>{t('documentVersionHistory.pages', { totalPages: ver.totalPages })}</span>}
                      </VersionMeta>
                      {ver.description && (
                        <VersionDescription>{ver.description}</VersionDescription>
                      )}
                    </VersionInfo>
                    <VersionActions>
                      {ver.approval?.waiting && canApprove && String(ver.uploadedBy?._id || ver.uploadedBy) !== String(user?.id) && (
                        <Button type="button" $size="sm" disabled={busy} onClick={() => act(() => api.documents.approve(ver._id), t('documentVersionHistory.approved'))}>{t('documentVersionHistory.approve')}</Button>
                      )}
                      {ver.totalPages > 0 && ver.processingStatus === 'completed' && (
                        <IconActionButton onClick={() => setViewingDoc(ver)} title={t('documentVersionHistory.viewDocument')}>
                          <Eye size={14} />
                        </IconActionButton>
                      )}
                      {ver.file?.url && (
                        <IconActionButton as="a" href={ver.file.url} target="_blank" rel="noopener noreferrer" title={t('documentVersionHistory.download')}>
                          <ExternalLink size={14} />
                        </IconActionButton>
                      )}
                    </VersionActions>
                  </VersionItem>
                ))}
              </VersionList>
            )}
            {/* Read and understood: the version in use, by each person; a new revision asks again */}
            {inUse && (
              <ReadSection data-testid="document-read">
                {iRead
                  ? <SecondaryText as="p">{t('documentVersionHistory.youRead', { version: inUse.version })}</SecondaryText>
                  : <Button type="button" $size="sm" disabled={busy} onClick={() => act(async () => { await api.documents.read(inUse._id); }, t('documentVersionHistory.thanksRead'))}>{t('documentVersionHistory.readIt')}</Button>}
                <SecondaryText as="p" data-readers>
                  {readers.length ? t('documentVersionHistory.readBy', { names: readers.map(one => one.name).join(', ') }) : t('documentVersionHistory.nobodyRead')}
                </SecondaryText>
                {canManage && roles.length > 0 && (
                  <FormGroup>
                    <InputLabel htmlFor={`must-read-${documentId}`}>{t('documentVersionHistory.mustRead')}</InputLabel>
                    <Select
                      id={`must-read-${documentId}`}
                      multiple
                      value={mustRead}
                      disabled={busy}
                      onChange={e => act(() => api.documents.setMustRead(inUse._id, [...e.target.selectedOptions].map(option => option.value)), t('documentVersionHistory.mustReadSaved'))}
                    >
                      {roles.map(role => <option key={role._id} value={role._id}>{role.name}</option>)}
                    </Select>
                  </FormGroup>
                )}
              </ReadSection>
            )}
          </Body>

          {canManage && (
            <ModalFormActions>
              <Button type="button" $variant="outline" onClick={onClose}>{t('documentVersionHistory.close')}</Button>
              <Button type="button" onClick={() => setUploadOpen(true)}>
                <Upload size={14} /> {t('documentVersionHistory.uploadNewRevision')}
              </Button>
            </ModalFormActions>
          )}
        </StyledModalContent>
      </ModalBackground>

      {viewingDoc && (
        <PageReferenceViewer
          documentId={viewingDoc._id}
          pageNumber={1}
          sourceTitle={`${viewingDoc.title} (v${viewingDoc.version})`}
          totalPages={viewingDoc.totalPages || 0}
          onClose={() => setViewingDoc(null)}
        />
      )}

      {uploadOpen && (
        <DocumentUploadModal
          isOpen={uploadOpen}
          onClose={() => setUploadOpen(false)}
          revisionOf={documentId}
          revisionTitle={documentTitle}
          onSuccess={handleUploadSuccess}
        />
      )}
    </>
  );
}

DocumentVersionHistory.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  documentId: PropTypes.string.isRequired,
  documentTitle: PropTypes.string,
  user: PropTypes.shape({
    id: PropTypes.string,
    permissions: PropTypes.array
  }).isRequired,
  onRefresh: PropTypes.func
};

export default DocumentVersionHistory;
