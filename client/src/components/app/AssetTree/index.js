// client/src/components/app/AssetTree/index.js
// Main page for the Asset Tree system — Tree view + Asset Type management

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { GitBranch, Settings, RefreshCw, Plus, FileUp } from 'lucide-react';
import { hasPermission } from '../../../utils/permissions';
import { api } from '../../../utils/apiClient';
import { useNotifications } from '../../../hooks/useNotifications';
import { unwrapResponse } from '../../../utils/unwrapResponse';
import { mixins } from '../../../styles/app/theme';
import { SmallIconButton } from './shared/AssetTreeShared';
import {
  PageContainer,
  Content,
  PageTitle,
  TabContainer,
  TabList,
  Tab,
  TabContent,
  DashboardContainer,
  MainContent,
  DashboardSection,
  ConfirmationModal,
  useConfirm
} from '../common';

import AssetTreeView from './components/AssetTreeView';
import AssetDetailPanel from './components/AssetDetailPanel';
import AssetForm from './components/AssetForm';
import AssetTypeManager from './components/AssetTypeManager';
import MoveAssetModal from './components/MoveAssetModal';
import LinkAssetModal from './components/LinkAssetModal';
import TreeFromFile from './components/TreeFromFile';
import { AwayWindow } from '../AssetManagement/shared';
import i18n from '../../../i18n';
import { errorMessage } from '../../../i18n/errors';

// ==================== STYLED COMPONENTS ====================
const FullTreePanel = styled.div`
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  background: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border};
  overflow: hidden;
`;

const TreeHeader = styled.div`
  ${mixins.flexCenter};
  justify-content: space-between;
  padding: ${({ theme }) => theme.spacing[3]} ${({ theme }) => theme.spacing[4]};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border};
  background: ${({ theme }) => theme.colors.neutral.background.main};
  flex-shrink: 0;
`;

const TreeTitle = styled.h3`
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  margin: 0;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const TreeActions = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
`;

const TreeDashboardContainer = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[4]};
  width: 100%;
  flex: 1;
  overflow: hidden;
  min-height: 0;

  > ${TabContent} {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
`;

// MainContent, DashboardSection imported from common


// ==================== TAB CONFIG ====================
const TAB_CONFIG = [
  {
    id: 'tree',
    get label() { return i18n.t('assets:assetTree.assetTree'); },
    icon: GitBranch,
    permissions: ['VIEW_ASSET_TREE']
  },
  {
    id: 'types',
    get label() { return i18n.t('assets:assetTree.assetTypes'); },
    icon: Settings,
    permissions: ['MANAGE_ASSET_TYPES']
  }
];

// ==================== MAIN COMPONENT ====================
function AssetTree({ user }) {
  const { t } = useTranslation('assets');
  const { showNotification } = useNotifications();

  // Tab state
  const [activeTab, setActiveTab] = useState('tree');

  // Data state
  const [tree, setTree] = useState([]);
  const [assetTypes, setAssetTypes] = useState([]);
  const [loading, setLoading] = useState(true);

  // Selection state
  const [selectedAsset, setSelectedAsset] = useState(null);
  const [selectedAssetFull, setSelectedAssetFull] = useState(null);

  // Modal state
  const [assetFormOpen, setAssetFormOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState(null);
  const [parentForNewAsset, setParentForNewAsset] = useState(null);
  const [moveModalOpen, setMoveModalOpen] = useState(false);
  const [movingAsset, setMovingAsset] = useState(null);
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkParentAsset, setLinkParentAsset] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState({ open: false, asset: null });
  const [unlinkDialog, setUnlinkDialog] = useState({ open: false, node: null });
  const [fileOpen, setFileOpen] = useState(false);
  // The asset being marked as out of its place, and the plant's words for where
  const [goingOut, setGoingOut] = useState(null);
  const [awayStatuses, setAwayStatuses] = useState([]);
  const confirm = useConfirm();

  // Available tabs based on permissions
  const availableTabs = useMemo(() => {
    return TAB_CONFIG.filter(tab =>
      tab.permissions.some(p => hasPermission(user, p))
    );
  }, [user]);

  // ==================== DATA FETCHING ====================
  const fetchTree = useCallback(async () => {
    try {
      setLoading(true);
      const response = await api.assetTree.getTree();
      const data = unwrapResponse(response);
      setTree(data.tree || []);
    } catch (error) {
      console.error('Failed to fetch asset tree:', error);
      setTree([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchAssetTypes = useCallback(async () => {
    try {
      const response = await api.assetTypes.getAll();
      const data = unwrapResponse(response);
      setAssetTypes(data.assetTypes || []);
    } catch (error) {
      console.error('Failed to fetch asset types:', error);
      setAssetTypes([]);
    }
  }, []);

  const fetchAssetDetails = useCallback(async (assetId) => {
    try {
      const response = await api.assetTree.getById(assetId);
      const data = unwrapResponse(response);
      setSelectedAssetFull(data);
    } catch (error) {
      console.error('Failed to fetch asset details:', error);
      setSelectedAssetFull(null);
    }
  }, []);

  useEffect(() => {
    fetchTree();
    fetchAssetTypes();
  }, [fetchTree, fetchAssetTypes]);

  // Fetch full details when an asset is selected
  useEffect(() => {
    if (selectedAsset?._id) {
      fetchAssetDetails(selectedAsset._id);
    } else {
      setSelectedAssetFull(null);
    }
  }, [selectedAsset, fetchAssetDetails]);

  // ==================== HANDLERS ====================
  const handleSelectAsset = useCallback((asset) => {
    setSelectedAsset(asset);
  }, []);

  const handleAddRootAsset = useCallback(() => {
    setEditingAsset(null);
    setParentForNewAsset(null);
    setAssetFormOpen(true);
  }, []);

  const handleAddChild = useCallback((parentAsset) => {
    setEditingAsset(null);
    setParentForNewAsset(parentAsset);
    setAssetFormOpen(true);
  }, []);

  const handleEditAsset = useCallback((asset) => {
    setEditingAsset(asset);
    setParentForNewAsset(null);
    setAssetFormOpen(true);
  }, []);

  const handleMoveAsset = useCallback((asset) => {
    setMovingAsset(asset);
    setMoveModalOpen(true);
  }, []);

  const handleLinkAsset = useCallback((parentAsset) => {
    setLinkParentAsset(parentAsset);
    setLinkModalOpen(true);
  }, []);

  const handleUnlinkAsset = useCallback((node) => {
    setUnlinkDialog({ open: true, node });
  }, []);

  const confirmUnlinkAsset = useCallback(async () => {
    const node = unlinkDialog.node;
    if (!node || !node._virtualId) return;

    try {
      // Extract parentId from _virtualId format: "${parentId}_${assetId}"
      const separatorIdx = node._virtualId.indexOf('_');
      const parentId = separatorIdx > 0 ? node._virtualId.substring(0, separatorIdx) : null;
      if (!parentId) {
        showNotification({ type: 'error', message: t('assetTree.invalidLinkedNode') });
        return;
      }
      await api.assetTree.unlinkAsset(parentId, node._id);
      showNotification({ type: 'success', message: t('assetTree.unlinkedSuccessfully', { name: node.name }) });
      setUnlinkDialog({ open: false, node: null });
      await fetchTree();
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'assets:assetTree.failedToUnlinkAsset') });
    }
  }, [unlinkDialog.node, showNotification, fetchTree, t]);

  const handleDeleteAsset = useCallback((asset) => {
    setConfirmDialog({ open: true, asset });
  }, []);

  const confirmDeleteAsset = useCallback(async () => {
    const asset = confirmDialog.asset;
    if (!asset) return;

    try {
      await api.assetTree.delete(asset._id);
      showNotification({ type: 'success', message: t('assetTree.deletedSuccessfully', { name: asset.name }) });
      setConfirmDialog({ open: false, asset: null });

      if (selectedAsset?._id === asset._id) {
        setSelectedAsset(null);
        setSelectedAssetFull(null);
      }

      await fetchTree();
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'assets:assetTree.failedToDeleteAsset') });
    }
  }, [confirmDialog.asset, selectedAsset, showNotification, fetchTree, t]);

  const handleFormSuccess = useCallback(async () => {
    setAssetFormOpen(false);
    setEditingAsset(null);
    setParentForNewAsset(null);
    await fetchTree();

    // Refresh selected asset details if it was being edited
    if (selectedAsset?._id) {
      fetchAssetDetails(selectedAsset._id);
    }
  }, [fetchTree, selectedAsset, fetchAssetDetails]);

  const handleMoveSuccess = useCallback(async () => {
    setMoveModalOpen(false);
    setMovingAsset(null);
    await fetchTree();

    if (selectedAsset?._id) {
      fetchAssetDetails(selectedAsset._id);
    }
  }, [fetchTree, selectedAsset, fetchAssetDetails]);

  const handleLinkSuccess = useCallback(async () => {
    setLinkModalOpen(false);
    setLinkParentAsset(null);
    await fetchTree();
  }, [fetchTree]);

  // Retire a node, or bring it back. A retired node stays in the tree and in every record
  // that names it, and leaves the board and the lists people pick from; what is under it
  // goes and comes back with it.
  const handleSetRetired = useCallback(async (asset, retired) => {
    if (retired && !(await confirm({
      title: t('assetTree.retireTitle'),
      message: t('assetTree.retireMessage'),
      itemName: asset.name,
      variant: 'warning',
      confirmText: t('assetTree.retire')
    }))) return;
    try {
      await (retired ? api.assetTree.retire(asset._id) : api.assetTree.bringBack(asset._id));
      showNotification({ type: 'success', message: t(retired ? 'assetTree.retiredDone' : 'assetTree.broughtBack', { name: asset.name }) });
      await fetchTree();
      if (selectedAsset?._id) fetchAssetDetails(selectedAsset._id);
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, retired ? 'assets:assetTree.retireFailed' : 'assets:assetTree.bringBackFailed') });
    }
  }, [confirm, showNotification, fetchTree, fetchAssetDetails, selectedAsset, t]);

  // A thing that leaves its place (a motor out for rewind, a tooling out of its line): where
  // it is, a note and the date it is due back; and back again
  const handleMarkOut = useCallback((asset) => {
    api.toolings.awayStatuses.getAll().then(({ data }) => setAwayStatuses(data?.statuses || [])).catch(() => setAwayStatuses([]));
    setGoingOut(asset);
  }, []);

  const saveOut = useCallback(async (where) => {
    try {
      await api.assetTree.markOut(goingOut._id, where);
      showNotification({ type: 'success', message: t('assetTree.markedOut', { name: goingOut.name }) });
      setGoingOut(null);
      await fetchTree();
      if (selectedAsset?._id) fetchAssetDetails(selectedAsset._id);
      return true;
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'assets:assetTree.markOutFailed') });
      return false;
    }
  }, [goingOut, showNotification, fetchTree, fetchAssetDetails, selectedAsset, t]);

  const handleMarkBack = useCallback(async (asset) => {
    try {
      await api.assetTree.markBack(asset._id);
      showNotification({ type: 'success', message: t('assetTree.markedBack', { name: asset.name }) });
      if (selectedAsset?._id) fetchAssetDetails(selectedAsset._id);
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'assets:assetTree.markOutFailed') });
    }
  }, [showNotification, fetchAssetDetails, selectedAsset, t]);

  const handleRefresh = useCallback(async () => {
    await Promise.all([fetchTree(), fetchAssetTypes()]);
    showNotification({ type: 'info', message: t('assetTree.assetTreeRefreshed') });
  }, [fetchTree, fetchAssetTypes, showNotification, t]);

  const handleTypesChanged = useCallback(() => {
    fetchAssetTypes();
  }, [fetchAssetTypes]);

  // ==================== RENDER ====================
  const canManage = hasPermission(user, 'MANAGE_ASSET_TREE');

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('assetTree.assetTree')}</PageTitle>

        {/* Tab Navigation */}
        {availableTabs.length > 1 && (
          <TabContainer>
            <TabList>
              {availableTabs.map(tab => {
                const IconComponent = tab.icon;
                return (
                  <Tab
                    key={tab.id}
                    $active={activeTab === tab.id}
                    onClick={() => setActiveTab(tab.id)}
                  >
                    <IconComponent size={18} />
                    {tab.label}
                  </Tab>
                );
              })}
            </TabList>
          </TabContainer>
        )}

        {/* Tree Tab — full-width tree, detail opens as modal overlay */}
        {activeTab === 'tree' && (
          <TreeDashboardContainer>
            <TabContent>
              <FullTreePanel>
                <TreeHeader>
                  <TreeTitle>
                    <GitBranch size={18} />
                   {t('assetTree.assets')}
                  </TreeTitle>
                  <TreeActions>
                    <SmallIconButton $size={32} onClick={handleRefresh} title={t('assetTree.refresh')}>
                      <RefreshCw size={16} />
                    </SmallIconButton>
                    {canManage && (
                      <SmallIconButton $size={32} onClick={() => setFileOpen(true)} title={t('assetTree.fromFile')} aria-label={t('assetTree.fromFile')}>
                        <FileUp size={16} />
                      </SmallIconButton>
                    )}
                    {canManage && (
                      <SmallIconButton $size={32} onClick={handleAddRootAsset} title={t('assetTree.addRootAsset')}>
                        <Plus size={16} />
                      </SmallIconButton>
                    )}
                  </TreeActions>
                </TreeHeader>
                <AssetTreeView
                  tree={tree}
                  loading={loading}
                  selectedAsset={selectedAsset}
                  onSelectAsset={handleSelectAsset}
                  onAddChild={canManage ? handleAddChild : null}
                  onEditAsset={canManage ? handleEditAsset : null}
                  onMoveAsset={canManage ? handleMoveAsset : null}
                  onDeleteAsset={canManage ? handleDeleteAsset : null}
                  onLinkAsset={canManage ? handleLinkAsset : null}
                  onUnlinkAsset={canManage ? handleUnlinkAsset : null}
                />
              </FullTreePanel>
            </TabContent>
          </TreeDashboardContainer>
        )}

        {/* Asset Detail Modal — opens when an asset is selected */}
        {selectedAssetFull && (
          <AssetDetailPanel
            asset={selectedAssetFull}
            assetTypes={assetTypes}
            onClose={() => {
              setSelectedAsset(null);
              setSelectedAssetFull(null);
            }}
            onEdit={canManage ? handleEditAsset : null}
            onAddChild={canManage ? handleAddChild : null}
            onMove={canManage ? handleMoveAsset : null}
            onSetRetired={canManage ? handleSetRetired : null}
            onMarkOut={canManage ? handleMarkOut : null}
            onMarkBack={canManage ? handleMarkBack : null}
            onDelete={canManage ? handleDeleteAsset : null}
          />
        )}

        {/* Types Tab — scrolls naturally like ProblemManagement/ResolutionManagement */}
        {activeTab === 'types' && hasPermission(user, 'MANAGE_ASSET_TYPES') && (
          <DashboardContainer>
            <MainContent>
              <DashboardSection>
                <AssetTypeManager
                  user={user}
                  assetTypes={assetTypes}
                  onTypesChanged={handleTypesChanged}
                />
              </DashboardSection>
            </MainContent>
          </DashboardContainer>
        )}

        {/* The tree from a spreadsheet */}
        <TreeFromFile isOpen={fileOpen} onClose={() => setFileOpen(false)} assetTypes={assetTypes} onDone={fetchTree} />

        {/* Where a thing is while it is out of its place */}
        {goingOut && (
          <AwayWindow
            title={t('assetTree.outTitle', { name: goingOut.name })}
            statuses={awayStatuses}
            away={goingOut.away}
            saveLabel={t('assetTree.saveOut')}
            onSave={saveOut}
            onClose={() => setGoingOut(null)}
          />
        )}

        {/* Asset Create/Edit Modal */}
        {assetFormOpen && (
          <AssetForm
            isOpen={assetFormOpen}
            onClose={() => {
              setAssetFormOpen(false);
              setEditingAsset(null);
              setParentForNewAsset(null);
            }}
            editingAsset={editingAsset}
            parentAsset={parentForNewAsset}
            assetTypes={assetTypes}
            tree={tree}
            onSuccess={handleFormSuccess}
          />
        )}

        {/* Move Asset Modal */}
        {moveModalOpen && movingAsset && (
          <MoveAssetModal
            isOpen={moveModalOpen}
            onClose={() => {
              setMoveModalOpen(false);
              setMovingAsset(null);
            }}
            asset={movingAsset}
            tree={tree}
            assetTypes={assetTypes}
            onSuccess={handleMoveSuccess}
          />
        )}

        {/* Link Asset Modal */}
        {linkModalOpen && linkParentAsset && (
          <LinkAssetModal
            isOpen={linkModalOpen}
            onClose={() => {
              setLinkModalOpen(false);
              setLinkParentAsset(null);
            }}
            parentAsset={linkParentAsset}
            tree={tree}
            assetTypes={assetTypes}
            onSuccess={handleLinkSuccess}
          />
        )}

        {/* Remove from Parent Confirmation */}
        <ConfirmationModal
          isOpen={unlinkDialog.open}
          onClose={() => setUnlinkDialog({ open: false, node: null })}
          onConfirm={confirmUnlinkAsset}
          title={t('assetTree.removeFromParent')}
          message={t('assetTree.removeFromThisParentThe', { name: unlinkDialog.node?.name })}
          confirmText={t('assetTree.remove')}
          confirmVariant="danger"
        />

        {/* Delete Confirmation */}
        <ConfirmationModal
          isOpen={confirmDialog.open}
          onClose={() => setConfirmDialog({ open: false, asset: null })}
          onConfirm={confirmDeleteAsset}
          title={t('assetTree.deleteAsset')}
          message={t('assetTree.areYouSureYouWant', { name: confirmDialog.asset?.name })}
          confirmText={t('assetTree.delete')}
          confirmVariant="danger"
        />
      </Content>
    </PageContainer>
  );
}

AssetTree.propTypes = {
  user: PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
    permissions: PropTypes.array
  }).isRequired
};

export default AssetTree;
