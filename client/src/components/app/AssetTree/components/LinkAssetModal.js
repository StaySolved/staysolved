// client/src/components/app/AssetTree/components/LinkAssetModal.js
// Modal for linking an existing asset under a parent asset node
// Validates allowed child types and prevents circular/duplicate links

import React, { useState, useCallback, useMemo, useEffect } from 'react';
import PropTypes from 'prop-types';
import styled, { useTheme } from 'styled-components';
import { useTranslation } from 'react-i18next';
import { api } from '../../../../utils/apiClient';
import { useNotifications } from '../../../../hooks/useNotifications';
import { getIconComponent } from '../../../../utils/assetConstants';
import { flattenTree, typeGoesUnder, isRetired, resolveAssetTypeKey, findNodeInTree } from '../shared/assetTreeUtils';
import {
  TypeIconBox,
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
import { ExpandIcon } from '../../../shared/TreePrimitives';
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
import { Link2, AlertCircle, Search, ChevronRight } from 'lucide-react';
import { errorMessage } from '../../../../i18n/errors';
import { pressable } from '../../../../utils/pressable';

// ============= STYLED COMPONENTS =============

const TypeGroupHeader = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  background-color: ${({ theme }) => theme.colors.neutral.background.main || theme.colors.neutral.background};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light || theme.colors.neutral.border};
  cursor: pointer;
  user-select: none;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  position: sticky;
  top: 0;
  z-index: 1;

  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background.hover || theme.colors.neutral.background};
  }
`;

const TypeGroupCount = styled.span`
  font-size: 11px;
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  background: ${({ theme }) => theme.colors.neutral.background.light};
  padding: 0 6px;
  border-radius: 10px;
  flex-shrink: 0;
  font-weight: ${({ theme }) => theme.typography.fontWeights.normal};
`;

// ============= COMPONENT =============

function LinkAssetModal({
  isOpen,
  onClose,
  parentAsset,
  tree,
  assetTypes,
  onSuccess
}) {
  const { t } = useTranslation('assets');
  const { showNotification } = useNotifications();
  const theme = useTheme();
  const [selectedAssetId, setSelectedAssetId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [expandedGroups, setExpandedGroups] = useState(new Set());

  // The parent's type, to ask what may sit under it
  const parentTypeKey = useMemo(() => resolveAssetTypeKey(parentAsset?.assetType, assetTypes), [parentAsset, assetTypes]);

  // IDs of assets already linked or direct children of this parent
  const existingChildIds = useMemo(() => {
    if (!parentAsset || !tree) return new Set();
    const parentNode = findNodeInTree(tree, parentAsset._id);
    if (!parentNode?.children) return new Set();
    return new Set(parentNode.children.map(c => c._id));
  }, [parentAsset, tree]);

  // Group assets by type
  const groupedAssets = useMemo(() => {
    const allFlat = flattenTree(tree);
    // A retired node is not offered
    const nonLinked = allFlat.filter(n => !n._isLinked && !isRetired(n));

    // Apply search filter
    const searchLower = search.trim().toLowerCase();
    const filtered = searchLower
      ? nonLinked.filter(n =>
          n.name?.toLowerCase().includes(searchLower) ||
          n.key?.toLowerCase().includes(searchLower) ||
          n.assetType?.name?.toLowerCase().includes(searchLower)
        )
      : nonLinked;

    // Group by asset type key
    const groupMap = new Map();
    for (const node of filtered) {
      const typeObj = typeof node.assetType === 'object' ? node.assetType : null;
      const typeKey = typeObj?.key || '_unknown';
      if (!groupMap.has(typeKey)) {
        groupMap.set(typeKey, {
          typeKey,
          typeName: typeObj?.name || t('linkAssetModal.unknownType'),
          typeIcon: typeObj?.icon || 'box',
          typeColor: typeObj?.color || '#6b7280',
          items: []
        });
      }
      groupMap.get(typeKey).items.push(node);
    }

    // Sort groups alphabetically, items within groups alphabetically
    const groups = Array.from(groupMap.values())
      .sort((a, b) => a.typeName.localeCompare(b.typeName));
    groups.forEach(g => g.items.sort((a, b) => a.name.localeCompare(b.name)));

    return groups;
  }, [tree, search, t]);

  // Flat list of all visible items for lookups
  const allVisibleItems = useMemo(() => {
    return groupedAssets.flatMap(g => g.items);
  }, [groupedAssets]);

  // Auto-expand all groups on search; expand all initially
  useEffect(() => {
    if (groupedAssets.length > 0) {
      setExpandedGroups(new Set(groupedAssets.map(g => g.typeKey)));
    }
  }, [groupedAssets]);

  const toggleGroup = useCallback((typeKey) => {
    setExpandedGroups(prev => {
      const next = new Set(prev);
      if (next.has(typeKey)) {
        next.delete(typeKey);
      } else {
        next.add(typeKey);
      }
      return next;
    });
  }, []);

  // Determine if a node can be linked under this parent
  const getNodeState = useCallback((node) => {
    const isSelf = node._id === parentAsset?._id;
    const isAlreadyChild = existingChildIds.has(node._id);
    const isAncestor = parentAsset?.ancestors?.some(a =>
      (typeof a === 'object' ? a._id : a)?.toString() === node._id
    );

    // Check type compatibility
    const nodeTypeKey = resolveAssetTypeKey(node.assetType, assetTypes);
    const typeAllowed = typeGoesUnder(parentTypeKey, nodeTypeKey, assetTypes);

    let disabledReason = null;
    if (isSelf) disabledReason = 'self';
    else if (isAlreadyChild) disabledReason = 'already';
    else if (isAncestor) disabledReason = 'ancestor';
    else if (!typeAllowed) disabledReason = 'type';

    return {
      isDisabled: !!disabledReason,
      disabledReason
    };
  }, [parentAsset, existingChildIds, parentTypeKey, assetTypes]);

  // Handle link action
  const handleLink = async () => {
    if (!selectedAssetId || !parentAsset) return;

    setLoading(true);
    try {
      await api.assetTree.linkAsset(parentAsset._id, selectedAssetId);

      const selectedNode = allVisibleItems.find(n => n._id === selectedAssetId);
      showNotification({
        type: 'success',
        title: t('linkAssetModal.assetLinked'),
        message: t('linkAssetModal.linkedUnder', { name: selectedNode?.name || t('linkAssetModal.asset'), parent: parentAsset.name })
      });

      onSuccess();
      onClose();
    } catch (err) {
      console.error('Error linking asset:', err);
      showNotification({
        type: 'error',
        title: t('linkAssetModal.linkFailed'),
        message: errorMessage(err, 'assets:linkAssetModal.failedToLinkAsset')
      });
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen || !parentAsset) return null;

  const selectedNode = allVisibleItems.find(n => n._id === selectedAssetId);

  return (
    <ModalBackground onClick={onClose}>
      <NarrowModalContent onClick={(e) => e.stopPropagation()}>
        <ModalHeader>
          <ModalTitle>{t('linkAssetModal.linkAssets')}</ModalTitle>
          <CloseButton onClick={onClose}>&times;</CloseButton>
        </ModalHeader>

        <ModalDescription>
         {t('linkAssetModal.selectAnAssetToLink')} <strong>{parentAsset.name}</strong>.
        </ModalDescription>

        {/* Search */}
        <ModalSearchWrapper>
          <ModalSearchIcon>
            <Search size={16} />
          </ModalSearchIcon>
          <ModalSearchInput
            type="text"
            aria-label={t('linkAssetModal.searchAssetsByNameOr')}
            placeholder={t('linkAssetModal.searchAssetsByNameOr')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </ModalSearchWrapper>

        {/* Grouped Asset List */}
        {groupedAssets.length > 0 ? (
          <ModalNodeList>
            {groupedAssets.map(group => {
              const isGroupExpanded = expandedGroups.has(group.typeKey);
              const GroupIconComp = getIconComponent(group.typeIcon);

              return (
                <React.Fragment key={group.typeKey}>
                  <TypeGroupHeader {...pressable(() => toggleGroup(group.typeKey))}>
                    <ExpandIcon $isExpanded={isGroupExpanded}>
                      <ChevronRight size={14} />
                    </ExpandIcon>
                    <TypeIconBox $color={group.typeColor} $size={22}>
                      <GroupIconComp size={12} />
                    </TypeIconBox>
                    <ModalNodeName>{group.typeName}</ModalNodeName>
                    <TypeGroupCount>{group.items.length}</TypeGroupCount>
                  </TypeGroupHeader>

                  {isGroupExpanded && group.items.map(node => {
                    const { isDisabled, disabledReason } = getNodeState(node);
                    const typeObj = typeof node.assetType === 'object' ? node.assetType : null;
                    const IconComp = getIconComponent(typeObj?.icon);
                    const color = typeObj?.color || theme.colors.neutral.text.secondary;

                    return (
                      <ModalNodeItem
                        key={node._id}
                        $isSelected={selectedAssetId === node._id}
                        $isDisabled={isDisabled}
                        onClick={() => !isDisabled && setSelectedAssetId(node._id)}
                        disabled={isDisabled}
                        type="button"
                        title={
                          disabledReason === 'self' ? t('linkAssetModal.cannotLinkToItself') :
                          disabledReason === 'already' ? t('linkAssetModal.alreadyAChildOfThis') :
                          disabledReason === 'ancestor' ? t('linkAssetModal.cannotLinkAnAncestorUnder') :
                          disabledReason === 'type' ? t('linkAssetModal.typeNotAllowedAsChild', { name: parentAsset.name }) :
                          t('linkAssetModal.link', { name: node.name })
                        }
                      >
                        <ModalNodeIcon $color={color} $isSelected={selectedAssetId === node._id}>
                          <IconComp size={16} />
                        </ModalNodeIcon>
                        <ModalNodeName>{node.name}</ModalNodeName>
                        {disabledReason === 'already' && <ModalNodeBadge>{t('linkAssetModal.alreadyLinked')}</ModalNodeBadge>}
                        {disabledReason === 'type' && <ModalNodeBadge>{t('linkAssetModal.incompatible')}</ModalNodeBadge>}
                        {disabledReason === 'ancestor' && <ModalNodeBadge>{t('linkAssetModal.ancestor')}</ModalNodeBadge>}
                      </ModalNodeItem>
                    );
                  })}
                </React.Fragment>
              );
            })}
          </ModalNodeList>
        ) : (
          <EmptyState message={search ? t('linkAssetModal.noMatchingAssetsFound') : t('linkAssetModal.noAssetsAvailable')} />
        )}

        {/* Selected Info */}
        {selectedNode && (
          <InfoBox $variant="info" style={{ marginTop: '12px' }}>
            <AlertCircle size={16} />
            <InfoBoxContent>
             {t('linkAssetModal.linking')} <strong>{selectedNode.name}</strong>
            </InfoBoxContent>
          </InfoBox>
        )}

        <ModalFormActions>
          <Button
            type="button"
            $variant="ghost"
            onClick={onClose}
            disabled={loading}
          >
           {t('linkAssetModal.cancel')}
          </Button>
          <Button
            type="button"
            $variant="primary"
            onClick={handleLink}
            disabled={loading || !selectedAssetId}
          >
            {loading ? t('linkAssetModal.linking2') : (
              <>
                <Link2 size={16} />
               {t('linkAssetModal.linkSelected')}
              </>
            )}
          </Button>
        </ModalFormActions>
      </NarrowModalContent>
    </ModalBackground>
  );
}

LinkAssetModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  parentAsset: PropTypes.shape({
    _id: PropTypes.string,
    name: PropTypes.string,
    assetType: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
    ancestors: PropTypes.array
  }),
  tree: PropTypes.array,
  assetTypes: PropTypes.array,
  onSuccess: PropTypes.func.isRequired
};

export default LinkAssetModal;
