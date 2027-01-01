// client/src/components/app/AssetTree/components/MoveAssetModal.js
// Modal for reparenting an asset node within the asset tree
// Validates allowed child types and prevents circular references

import React, { useState, useCallback, useMemo } from 'react';
import PropTypes from 'prop-types';
import styled, { useTheme } from 'styled-components';
import { useTranslation } from 'react-i18next';
import { api } from '../../../../utils/apiClient';
import { useNotifications } from '../../../../hooks/useNotifications';
import { getIconComponent } from '../../../../utils/assetConstants';
import { filterAndFlattenTree, collectDescendantIds, typeGoesUnder, isRetired, resolveAssetTypeKey, findNodeInTree } from '../shared/assetTreeUtils';
import {
  NarrowModalContent,
  ModalDescription,
  ModalSearchWrapper,
  ModalSearchInput,
  ModalSearchIcon,
  ModalNodeList,
  ModalNodeItem,
  ModalNodeIcon,
  ModalNodeName,
  ModalNodeBadge,
  ModalFormActions
} from '../shared/AssetTreeShared';
import {
  Button,
  ModalBackground,
  ModalHeader,
  ModalTitle,
  CloseButton,
  EmptyState,
  InfoBox,
  InfoBoxContent
} from '../../common';
import { MoveRight, X, AlertCircle, AlertTriangle, ChevronRight, Search, Home } from 'lucide-react';
import { errorMessage } from '../../../../i18n/errors';

// ============= STYLED COMPONENTS =============

const CurrentLocation = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  background-color: ${({ theme }) => theme.colors.neutral.background.main || theme.colors.neutral.background};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  margin-bottom: ${({ theme }) => theme.spacing[3]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const CurrentLocationLabel = styled.span`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const RootOption = styled(ModalNodeItem)`
  padding-left: ${({ theme }) => theme.spacing[3]};
  font-style: italic;
  color: ${({ theme, $isSelected }) =>
    $isSelected ? theme.colors.primary.text : theme.colors.neutral.text.secondary};
`;

const WarningBox = styled(InfoBox)`
  margin-top: ${({ theme }) => theme.spacing[3]};
`;

// ============= COMPONENT =============

function MoveAssetModal({
  isOpen,
  onClose,
  asset,
  tree,
  assetTypes,
  onSuccess
}) {
  const { t } = useTranslation('assets');
  const { showNotification } = useNotifications();
  const theme = useTheme();
  const [selectedTargetId, setSelectedTargetId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');

  // Current primary parent ID (first element of parents array)
  const currentParentId = asset?.parents?.[0]?._id || asset?.parents?.[0] || null;

  // Get the asset's type key
  const assetTypeKey = useMemo(() => resolveAssetTypeKey(asset?.assetType, assetTypes), [asset, assetTypes]);

  // Descendant IDs of the asset being moved (to prevent circular refs)
  const descendantIds = useMemo(() => {
    if (!asset || !tree) return new Set();
    const assetNode = findNodeInTree(tree, asset._id);
    return assetNode ? collectDescendantIds(assetNode) : new Set();
  }, [asset, tree]);

  // Flatten tree for display. A retired node is not a place to put anything.
  const flatNodes = useMemo(() => {
    return filterAndFlattenTree(tree, search.trim()).filter(node => !isRetired(node));
  }, [tree, search]);

  // Check if a target node can accept the asset being moved
  const canAcceptChild = useCallback((targetNode) => {
    if (!assetTypeKey || !targetNode?.assetType) return false;
    const targetTypeKey = resolveAssetTypeKey(targetNode.assetType, assetTypes);
    if (!targetTypeKey) return false;
    return typeGoesUnder(targetTypeKey, assetTypeKey, assetTypes);
  }, [assetTypeKey, assetTypes]);

  // Determine disabled state for each node
  const getNodeState = useCallback((node) => {
    const isSelf = node._id === asset?._id;
    const isCurrent = node._id === currentParentId;
    const isDescendant = descendantIds.has(node._id);
    const canAccept = canAcceptChild(node);

    let disabledReason = null;
    if (isSelf) disabledReason = 'self';
    else if (isCurrent) disabledReason = 'current';
    else if (isDescendant) disabledReason = 'descendant';
    else if (!canAccept) disabledReason = 'type';

    return {
      isDisabled: !!disabledReason,
      disabledReason,
      isCurrent
    };
  }, [asset, currentParentId, descendantIds, canAcceptChild]);

  // Find selected target node
  const selectedTarget = useMemo(() => {
    if (selectedTargetId === 'root') return { name: t('moveAssetModal.root'), _id: 'root' };
    return flatNodes.find(n => n._id === selectedTargetId) || null;
  }, [selectedTargetId, flatNodes, t]);

  // Handle move action
  const handleMove = async () => {
    if (!selectedTargetId || !asset) return;

    setLoading(true);
    try {
      const newParent = selectedTargetId === 'root' ? null : selectedTargetId;
      await api.assetTree.move(asset._id, { newParent });

      showNotification({
        type: 'success',
        title: t('moveAssetModal.assetMoved'),
        message: t('moveAssetModal.hasBeenMovedSuccessfully', { name: asset.name })
      });

      onSuccess();
      onClose();
    } catch (err) {
      console.error('Error moving asset:', err);
      showNotification({
        type: 'error',
        title: t('moveAssetModal.moveFailed'),
        message: errorMessage(err, 'assets:moveAssetModal.failedToMoveAsset')
      });
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen || !asset) return null;

  // Find current parent name for display
  const currentParentName = currentParentId
    ? (flatNodes.find(n => n._id === currentParentId)?.name || t('common:words.unknown'))
    : t('moveAssetModal.root');

  return (
    <ModalBackground onClick={onClose}>
      <NarrowModalContent onClick={(e) => e.stopPropagation()}>
        <ModalHeader>
          <ModalTitle>{t('moveAssetModal.moveAsset')}</ModalTitle>
          <CloseButton onClick={onClose}>&times;</CloseButton>
        </ModalHeader>

        <ModalDescription>
         {t('moveAssetModal.selectANewParentFor')} <strong>{asset.name}</strong>{t('moveAssetModal.theTargetMustAllow')} <strong>{typeof asset.assetType === 'object' ? asset.assetType.name : t('moveAssetModal.thisType')}</strong> {t('moveAssetModal.asAChildType')}
        </ModalDescription>

        <CurrentLocation>
          <CurrentLocationLabel>{t('moveAssetModal.currentLocation')}</CurrentLocationLabel>
          <ChevronRight size={14} />
          {currentParentName}
        </CurrentLocation>

        {/* Search */}
        <ModalSearchWrapper>
          <ModalSearchIcon>
            <Search size={16} />
          </ModalSearchIcon>
          <ModalSearchInput
            type="text"
            aria-label={t('moveAssetModal.searchAssets')}
            placeholder={t('moveAssetModal.searchAssets')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </ModalSearchWrapper>

        {/* Target List */}
        {flatNodes.length > 0 || !search ? (
          <ModalNodeList>
            {/* Root option (make it a root-level asset) */}
            {!search && (
              <RootOption
                $isSelected={selectedTargetId === 'root'}
                $isDisabled={!currentParentId}
                onClick={() => currentParentId && setSelectedTargetId('root')}
                disabled={!currentParentId}
                type="button"
              >
                <ModalNodeIcon>
                  <Home size={16} />
                </ModalNodeIcon>
                <ModalNodeName>{t('moveAssetModal.rootNoParent')}</ModalNodeName>
                {!currentParentId && <ModalNodeBadge>{t('moveAssetModal.current')}</ModalNodeBadge>}
              </RootOption>
            )}

            {flatNodes.map(node => {
              const { isDisabled, disabledReason, isCurrent } = getNodeState(node);
              const typeObj = typeof node.assetType === 'object' ? node.assetType : null;
              const IconComp = getIconComponent(typeObj?.icon);
              const color = typeObj?.color || theme.colors.neutral.text.secondary;

              return (
                <ModalNodeItem
                  key={node._id}
                  $depth={node._depth || 0}
                  $isSelected={selectedTargetId === node._id}
                  $isDisabled={isDisabled}
                  onClick={() => !isDisabled && setSelectedTargetId(node._id)}
                  disabled={isDisabled}
                  type="button"
                  title={
                    disabledReason === 'self' ? t('moveAssetModal.cannotMoveIntoItself') :
                    disabledReason === 'current' ? t('moveAssetModal.alreadyInThisLocation') :
                    disabledReason === 'descendant' ? t('moveAssetModal.cannotMoveIntoADescendant') :
                    disabledReason === 'type' ? t('moveAssetModal.typeNotAllowed', { type: typeof asset.assetType === 'object' ? asset.assetType.name : '' }) :
                    t('moveAssetModal.moveTo', { name: node.name })
                  }
                >
                  <ModalNodeIcon $color={color} $isSelected={selectedTargetId === node._id}>
                    <IconComp size={16} />
                  </ModalNodeIcon>
                  <ModalNodeName>{node.name}</ModalNodeName>
                  {isCurrent && <ModalNodeBadge>{t('moveAssetModal.current')}</ModalNodeBadge>}
                  {disabledReason === 'descendant' && <ModalNodeBadge>{t('moveAssetModal.child')}</ModalNodeBadge>}
                  {disabledReason === 'type' && <ModalNodeBadge>{t('moveAssetModal.incompatible')}</ModalNodeBadge>}
                </ModalNodeItem>
              );
            })}
          </ModalNodeList>
        ) : (
          <EmptyState message={t('moveAssetModal.noMatchingAssetsFound')} />
        )}

        {/* Selected Target Info */}
        {selectedTarget && (
          <InfoBox $variant="info" style={{ marginTop: '12px' }}>
            <AlertCircle size={16} />
            <InfoBoxContent>
             {t('moveAssetModal.movingTo')} <strong>{selectedTarget.name}</strong>
            </InfoBoxContent>
          </InfoBox>
        )}

        {/* Warning for root move */}
        {selectedTargetId === 'root' && (
          <WarningBox $variant="warning" style={{ marginTop: '8px' }}>
            <AlertTriangle size={16} />
            <InfoBoxContent>
             {t('moveAssetModal.thisWillMakeTheAsset')}
            </InfoBoxContent>
          </WarningBox>
        )}

        <ModalFormActions>
          <Button
            type="button"
            $variant="ghost"
            onClick={onClose}
            disabled={loading}
          >
            <X size={16} />
           {t('moveAssetModal.cancel')}
          </Button>
          <Button
            type="button"
            $variant="primary"
            onClick={handleMove}
            disabled={loading || !selectedTargetId}
          >
            {loading ? t('moveAssetModal.moving') : (
              <>
                <MoveRight size={16} />
               {t('moveAssetModal.moveHere')}
              </>
            )}
          </Button>
        </ModalFormActions>
      </NarrowModalContent>
    </ModalBackground>
  );
}

MoveAssetModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  asset: PropTypes.shape({
    _id: PropTypes.string,
    name: PropTypes.string,
    parent: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
    // Its parents, as ids or records (the first is where it sits)
    parents: PropTypes.arrayOf(PropTypes.oneOfType([PropTypes.string, PropTypes.shape({ _id: PropTypes.string })])),
    assetType: PropTypes.oneOfType([PropTypes.string, PropTypes.object])
  }),
  tree: PropTypes.array,
  assetTypes: PropTypes.array,
  onSuccess: PropTypes.func.isRequired
};

export default MoveAssetModal;
