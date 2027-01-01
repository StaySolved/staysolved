// client/src/components/app/DiagnosticTrees/index.js
// Main page for Diagnostic Decision Trees — two-panel layout

import React, { useState, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { hasPermission } from '../../../utils/permissions';
import { api } from '../../../utils/apiClient';
import { useNotifications } from '../../../hooks/useNotifications';
import { unwrapResponse } from '../../../utils/unwrapResponse';
import { mixins } from '../../../styles/app/theme';
import {
  PageContainer,
  Content,
  PageTitle,
  ConfirmationModal,
  MessageBanner,
  Button
} from '../common';

import TreeListPanel from './components/TreeListPanel';
import TreeDetailPanel from './components/TreeDetailPanel';
import TreeForm from './components/TreeForm';
import NodeForm from './components/NodeForm';
import DraftFromFixes from './components/DraftFromFixes';

// ==================== STYLED COMPONENTS ====================
const TreePageLayout = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[4]};
  min-height: 0;
  flex: 1;
  overflow: hidden;

  @media (max-width: ${({ theme }) => theme.breakpoints.md}) {
    flex-direction: column;
    overflow: auto;
  }
`;

const TreeDashboardContainer = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[4]};
  width: 100%;
  flex: 1;
  overflow: hidden;
  min-height: 0;
`;

// ==================== MAIN COMPONENT ====================
function DiagnosticTreeManagement({ user }) {
  const { t } = useTranslation('docs');
  const { showNotification } = useNotifications();

  // Data state
  const [trees, setTrees] = useState([]);
  const [loading, setLoading] = useState(true);

  // Selection state
  const [selectedTree, setSelectedTree] = useState(null);
  const [selectedTreeFull, setSelectedTreeFull] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Modal state
  const [treeFormOpen, setTreeFormOpen] = useState(false);
  const [editingTree, setEditingTree] = useState(null);
  const [nodeFormOpen, setNodeFormOpen] = useState(false);
  const [editingNode, setEditingNode] = useState(null);
  const [parentNodeId, setParentNodeId] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState({ open: false, type: null, target: null });

  const canManage = hasPermission(user, 'MANAGE_DIAGNOSTIC_TREES');

  // ==================== DATA FETCHING ====================
  const fetchTrees = useCallback(async () => {
    try {
      setLoading(true);
      const response = await api.diagnosticTrees.getAll();
      const data = unwrapResponse(response);
      setTrees(data.trees || []);
    } catch (error) {
      console.error('Failed to fetch diagnostic trees:', error);
      setTrees([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchTreeDetail = useCallback(async (treeId) => {
    try {
      setDetailLoading(true);
      const response = await api.diagnosticTrees.getById(treeId);
      const data = unwrapResponse(response);
      setSelectedTreeFull(data.tree || null);
    } catch (error) {
      console.error('Failed to fetch tree detail:', error);
      setSelectedTreeFull(null);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTrees();
  }, [fetchTrees]);

  // Fetch full detail when tree is selected
  useEffect(() => {
    if (selectedTree?._id) {
      fetchTreeDetail(selectedTree._id);
    } else {
      setSelectedTreeFull(null);
    }
  }, [selectedTree, fetchTreeDetail]);

  // ==================== TREE HANDLERS ====================
  // A draft from past fixes is listed and opened; "ready" lets it be offered on an issue
  const handleDrafted = useCallback(async (tree) => {
    await fetchTrees();
    if (tree) setSelectedTree(tree);
  }, [fetchTrees]);

  const handleMarkReady = useCallback(async () => {
    try {
      await api.diagnosticTrees.update(selectedTreeFull._id, { draft: false });
      showNotification({ type: 'success', message: t('draftFromFixes.ready') });
      await fetchTrees();
      await fetchTreeDetail(selectedTreeFull._id);
    } catch (error) {
      showNotification({ type: 'error', message: t('draftFromFixes.failed') });
    }
  }, [selectedTreeFull, fetchTrees, fetchTreeDetail, showNotification, t]);

  const handleSelectTree = useCallback((tree) => {
    setSelectedTree(tree);
  }, []);

  const handleCreateTree = useCallback(() => {
    setEditingTree(null);
    setTreeFormOpen(true);
  }, []);

  const handleEditTree = useCallback(() => {
    if (selectedTreeFull) {
      setEditingTree(selectedTreeFull);
      setTreeFormOpen(true);
    }
  }, [selectedTreeFull]);

  const handleDeleteTree = useCallback(() => {
    if (selectedTreeFull) {
      setConfirmDialog({ open: true, type: 'tree', target: selectedTreeFull });
    }
  }, [selectedTreeFull]);

  const handleTreeFormSuccess = useCallback(async () => {
    setTreeFormOpen(false);
    setEditingTree(null);
    await fetchTrees();
    if (selectedTree?._id) {
      fetchTreeDetail(selectedTree._id);
    }
  }, [fetchTrees, fetchTreeDetail, selectedTree]);

  // ==================== NODE HANDLERS ====================
  const handleAddNode = useCallback((nodeParentId = null) => {
    setEditingNode(null);
    setParentNodeId(nodeParentId);
    setNodeFormOpen(true);
  }, []);

  const handleEditNode = useCallback((node) => {
    setEditingNode(node);
    setParentNodeId(null);
    setNodeFormOpen(true);
  }, []);

  const handleDeleteNode = useCallback((node) => {
    setConfirmDialog({ open: true, type: 'node', target: node });
  }, []);

  const handleNodeFormSuccess = useCallback(async () => {
    setNodeFormOpen(false);
    setEditingNode(null);
    setParentNodeId(null);
    if (selectedTree?._id) {
      await fetchTreeDetail(selectedTree._id);
    }
    // Also refresh the tree list to update node counts
    await fetchTrees();
  }, [fetchTreeDetail, fetchTrees, selectedTree]);

  // ==================== CONFIRM HANDLERS ====================
  const handleConfirmAction = useCallback(async () => {
    const { type, target } = confirmDialog;

    try {
      if (type === 'tree') {
        await api.diagnosticTrees.delete(target._id);
        showNotification({ type: 'success', message: `"${target.name}" deleted` });
        if (selectedTree?._id === target._id) {
          setSelectedTree(null);
          setSelectedTreeFull(null);
        }
        await fetchTrees();
      } else if (type === 'node' && selectedTree?._id) {
        await api.diagnosticTrees.deleteNode(selectedTree._id, target.nodeId);
        showNotification({ type: 'success', message: t('diagnosticTrees.nodeDeleted') });
        await fetchTreeDetail(selectedTree._id);
        await fetchTrees();
      }
    } catch (error) {
      console.error('Delete failed:', error);
      showNotification({ type: 'error', message: t('diagnosticTrees.deleteFailed') });
    } finally {
      setConfirmDialog({ open: false, type: null, target: null });
    }
  }, [confirmDialog, selectedTree, fetchTrees, fetchTreeDetail, showNotification, t]);

  // ==================== RENDER ====================
  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('diagnosticTrees.diagnosticTrees')}</PageTitle>
        {canManage && <DraftFromFixes onDrafted={handleDrafted} />}
        {canManage && selectedTreeFull?.draft && (
          <MessageBanner $variant="info" role="status" data-testid="draft-banner">
            {t('draftFromFixes.isDraft', { count: selectedTreeFull.draftedFrom?.fixes || 0 })}{' '}
            <Button type="button" $size="sm" onClick={handleMarkReady}>{t('draftFromFixes.markReady')}</Button>
          </MessageBanner>
        )}
        <TreeDashboardContainer>
          <TreePageLayout>
            <TreeListPanel
              trees={trees}
              loading={loading}
              selectedTree={selectedTree}
              onSelectTree={handleSelectTree}
              onCreateTree={handleCreateTree}
              canManage={canManage}
            />
            <TreeDetailPanel
              tree={selectedTreeFull}
              loading={detailLoading}
              canManage={canManage}
              onEditTree={handleEditTree}
              onDeleteTree={handleDeleteTree}
              onAddNode={handleAddNode}
              onEditNode={handleEditNode}
              onDeleteNode={handleDeleteNode}
            />
          </TreePageLayout>
        </TreeDashboardContainer>

        {/* Tree Create/Edit Modal */}
        {treeFormOpen && (
          <TreeForm
            tree={editingTree}
            onSuccess={handleTreeFormSuccess}
            onClose={() => { setTreeFormOpen(false); setEditingTree(null); }}
          />
        )}

        {/* Node Create/Edit Modal */}
        {nodeFormOpen && selectedTreeFull && (
          <NodeForm
            treeId={selectedTreeFull._id}
            node={editingNode}
            parentNodeId={parentNodeId}
            existingNodes={selectedTreeFull.nodes || []}
            onSuccess={handleNodeFormSuccess}
            onClose={() => { setNodeFormOpen(false); setEditingNode(null); setParentNodeId(null); }}
          />
        )}

        {/* Confirmation Dialog */}
        <ConfirmationModal
          isOpen={confirmDialog.open}
          onClose={() => setConfirmDialog({ open: false, type: null, target: null })}
          onConfirm={handleConfirmAction}
          title={confirmDialog.type === 'tree' ? t('diagnosticTrees.deleteDiagnosticTree') : t('diagnosticTrees.deleteNode')}
          message={
            confirmDialog.type === 'tree'
              ? t('diagnosticTrees.areYouSureYouWant', { name: confirmDialog.target?.name })
              : t('diagnosticTrees.areYouSureYouWant2')
          }
          variant="danger"
          confirmText={t('common:actions.delete')}
        />
      </Content>
    </PageContainer>
  );
}

DiagnosticTreeManagement.propTypes = {
  user: PropTypes.object.isRequired
};

export default DiagnosticTreeManagement;
