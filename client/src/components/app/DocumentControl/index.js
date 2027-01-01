// client/src/components/app/DocumentControl/index.js
// Main page for the Document Control module

import React, { useState, useRef, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import PropTypes from 'prop-types';
import { Upload, BookOpen } from 'lucide-react';
import { hasPermission } from '../../../utils/permissions';
import { PageContainer, Content, PageTitle, PageHeader, PageHeaderActions, Button, ViewBar } from '../common';
import { useViews } from '../../../hooks';
import DocumentList from './components/DocumentList';
import DocumentUploadModal from './components/DocumentUploadModal';
import DocumentVersionHistory from './components/DocumentVersionHistory';
import AuthoredDocumentForm from './components/AuthoredDocumentForm';

function DocumentControl({ user }) {
  // The list's filters live in the address: it opens the way the person left it, with their views
  const views = useViews('/document-control');
  const { t } = useTranslation('docs');
  const canManage = hasPermission(user, 'MANAGE_DOCUMENTS');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [authoredForm, setAuthoredForm] = useState({ open: false, doc: null });
  const [versionHistory, setVersionHistory] = useState({ open: false, docId: null, docTitle: '' });
  const refreshRef = useRef({ current: null });

  const handleUploadSuccess = useCallback(() => {
    refreshRef.current?.();
  }, []);

  const handleAuthoredSuccess = useCallback(() => {
    refreshRef.current?.();
  }, []);

  const handleEditAuthored = useCallback((doc) => {
    setAuthoredForm({ open: true, doc });
  }, []);

  const handleViewVersions = useCallback((doc) => {
    setVersionHistory({ open: true, docId: doc._id, docTitle: doc.title });
  }, []);

  const handleVersionHistoryRefresh = useCallback(() => {
    refreshRef.current?.();
  }, []);

  return (
    <PageContainer>
      <Content>
        <PageHeader>
          <PageTitle>{t('documentControl.documentControl')}</PageTitle>
          {canManage && (
            <PageHeaderActions>
              <Button $variant="outline" onClick={() => setAuthoredForm({ open: true, doc: null })}>
                <BookOpen size={14} /> {t('documentControl.createArticle')}
              </Button>
              <Button onClick={() => setUploadOpen(true)}>
                <Upload size={14} /> {t('documentControl.uploadDocument')}
              </Button>
            </PageHeaderActions>
          )}
        </PageHeader>
        <ViewBar page="/document-control" views={views} user={user} />

        <DocumentList
          user={user}
          onUpload={refreshRef}
          onViewVersions={handleViewVersions}
          onEditAuthored={handleEditAuthored}
        />

        {/* Upload Modal (standalone — no assetId) */}
        {uploadOpen && (
          <DocumentUploadModal
            isOpen={uploadOpen}
            onClose={() => setUploadOpen(false)}
            onSuccess={handleUploadSuccess}
          />
        )}

        {/* Authored Document Form (create/edit) */}
        <AuthoredDocumentForm
          isOpen={authoredForm.open}
          onClose={() => setAuthoredForm({ open: false, doc: null })}
          document={authoredForm.doc}
          onSuccess={handleAuthoredSuccess}
        />

        {/* Version History Modal */}
        {versionHistory.open && (
          <DocumentVersionHistory
            isOpen={versionHistory.open}
            onClose={() => setVersionHistory({ open: false, docId: null, docTitle: '' })}
            documentId={versionHistory.docId}
            documentTitle={versionHistory.docTitle}
            user={user}
            onRefresh={handleVersionHistoryRefresh}
          />
        )}
      </Content>
    </PageContainer>
  );
}

DocumentControl.propTypes = {
  user: PropTypes.shape({
    id: PropTypes.string,
    permissions: PropTypes.array
  }).isRequired
};

export default DocumentControl;
