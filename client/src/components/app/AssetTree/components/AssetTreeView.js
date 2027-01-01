// client/src/components/app/AssetTree/components/AssetTreeView.js
// Recursive tree renderer for the asset hierarchy

import React, { useState, useMemo } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { mixins } from '../../../../styles/app/theme';
import { useTranslation } from 'react-i18next';
import { ChevronRight, Plus, Edit2, Move, Trash2, Search, Link2 } from 'lucide-react';
import { LoadingSpinner, EmptyState, LoadingContainer } from '../../common';
import { useTreeExpansion } from '../../../hooks/useTreeExpansion';
import { ExpandIcon } from '../../../shared/TreePrimitives';
import { getIconComponent } from '../../../../utils/assetConstants';
import { TypeIconBox, SmallIconButton, ModalNodeBadge } from '../shared/AssetTreeShared';
import { filterTree, isRetired } from '../shared/assetTreeUtils';
import { pressable } from '../../../../utils/pressable';

// ==================== STYLED COMPONENTS ====================
const TreeScrollArea = styled.div`
  flex: 1;
  overflow-y: auto;
  padding: ${({ theme }) => theme.spacing[2]} 0;
`;

const SearchBar = styled.div`
  padding: ${({ theme }) => theme.spacing[2]} ${({ theme }) => theme.spacing[3]};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border};
  flex-shrink: 0;
`;

const SearchInput = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[1]} ${({ theme }) => theme.spacing[2]};
  background: ${({ theme }) => theme.colors.neutral.background.main};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border};
  border-radius: ${({ theme }) => theme.borderRadius.base};

  input {
    flex: 1;
    border: none;
    background: transparent;
    font-size: ${({ theme }) => theme.typography.fontSizes.sm};
    color: ${({ theme }) => theme.colors.neutral.text.primary};
    outline: none;

    &::placeholder {
      color: ${({ theme }) => theme.colors.neutral.text.hint};
    }
  }
`;

const NodeRow = styled.div`
  display: flex;
  align-items: center;
  padding: ${({ theme }) => theme.spacing[1]} ${({ theme }) => theme.spacing[3]};
  padding-left: ${({ $depth }) => 12 + $depth * 20}px;
  cursor: pointer;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  transition: all 0.15s ease;
  min-height: 36px;

  ${({ $isSelected, theme }) => $isSelected && `
    background-color: ${theme.colors.primary.light}20;
    color: ${theme.colors.primary.text};
    font-weight: ${theme.typography.fontWeights.medium};
  `}

  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background.hover};
  }

  &:hover .node-actions {
    opacity: 1;
  }
`;


const NodeName = styled.span`
  flex: 1;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme, $retired }) => ($retired ? theme.colors.neutral.text.secondary : theme.colors.neutral.text.primary)};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  margin-left: ${({ theme }) => theme.spacing[2]};
`;

const ChildCount = styled.span`
  font-size: 11px;
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  background: ${({ theme }) => theme.colors.neutral.background.main};
  padding: 0 6px;
  border-radius: 10px;
  flex-shrink: 0;
  margin-left: ${({ theme }) => theme.spacing[1]};
`;

const NodeActions = styled.div`
  display: flex;
  align-items: center;
  gap: 2px;
  ${mixins.revealOnHover};
  flex-shrink: 0;
  margin-left: ${({ theme }) => theme.spacing[1]};
`;

const TypeGroupRow = styled.div`
  display: flex;
  align-items: center;
  padding: ${({ theme }) => theme.spacing[1]} ${({ theme }) => theme.spacing[3]};
  padding-left: ${({ $depth }) => 12 + $depth * 20}px;
  cursor: pointer;
  min-height: 32px;
  user-select: none;
  border-radius: ${({ theme }) => theme.borderRadius.base};

  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background.hover};
  }
`;

const TypeGroupLabel = styled.span`
  flex: 1;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-left: ${({ theme }) => theme.spacing[2]};
`;

// ==================== HELPERS ====================

/**
 * Group an array of child nodes by their asset type key.
 * Returns an array of { typeKey, typeName, typeIcon, typeColor, children }.
 * Types with only 1 child are returned as singleton groups (rendered inline).
 */
const groupChildrenByType = (children) => {
  if (!children || children.length === 0) return [];

  const groupMap = new Map();
  for (const child of children) {
    const typeKey = child.assetType?.key || '_unknown';
    if (!groupMap.has(typeKey)) {
      groupMap.set(typeKey, {
        typeKey,
        typeName: child.assetType?.name || 'Unknown',
        typeIcon: child.assetType?.icon || 'box',
        typeColor: child.assetType?.color || '#6b7280',
        children: []
      });
    }
    groupMap.get(typeKey).children.push(child);
  }

  return Array.from(groupMap.values())
    .sort((a, b) => a.typeName.localeCompare(b.typeName));
};

/**
 * Collect IDs of nodes with children in the first two levels.
 * Used as getInitialExpanded for useTreeExpansion.
 */
const collectFirstTwoLevels = (tree) => {
  const ids = new Set();
  const walk = (nodes, depth) => {
    if (depth > 1) return;
    for (const node of nodes) {
      if (node.children?.length > 0) {
        ids.add(node._virtualId || node._id);
        walk(node.children, depth + 1);
      }
    }
  };
  walk(tree, 0);
  return ids;
};

// ==================== TYPE GROUP HEADER ====================
function TypeGroupHeader({
  group,
  depth,
  expandedNodes,
  onToggleExpand
}) {
  const groupKey = `_typegroup_${group.typeKey}_${depth}`;
  const isExpanded = expandedNodes?.has(groupKey) ?? true;
  const GroupIcon = getIconComponent(group.typeIcon);

  return (
    <>
      <TypeGroupRow
        $depth={depth}
        {...pressable(() => onToggleExpand(groupKey))}
      >
        <ExpandIcon $isExpanded={isExpanded}>
          <ChevronRight size={12} />
        </ExpandIcon>
        <TypeIconBox $color={group.typeColor} $size={20}>
          <GroupIcon size={11} />
        </TypeIconBox>
        <TypeGroupLabel>{group.typeName}</TypeGroupLabel>
        <ChildCount>{group.children.length}</ChildCount>
      </TypeGroupRow>
    </>
  );
}

// A thing in the tree as the tree view draws it: a linked one is shown again under a second
// parent with a _virtualId of its own
const nodeShape = PropTypes.shape({
  _id: PropTypes.string.isRequired,
  _virtualId: PropTypes.string,
  _isLinked: PropTypes.bool,
  name: PropTypes.string,
  assetType: PropTypes.shape({ key: PropTypes.string, name: PropTypes.string, icon: PropTypes.string, color: PropTypes.string }),
  children: PropTypes.arrayOf(PropTypes.object)
});

TypeGroupHeader.propTypes = {
  group: PropTypes.shape({
    typeKey: PropTypes.string.isRequired,
    typeName: PropTypes.string,
    typeIcon: PropTypes.string,
    typeColor: PropTypes.string,
    children: PropTypes.arrayOf(nodeShape).isRequired
  }).isRequired,
  depth: PropTypes.number.isRequired,
  expandedNodes: PropTypes.instanceOf(Set),
  onToggleExpand: PropTypes.func.isRequired
};

// ==================== TREE NODE COMPONENT ====================
function AssetTreeNode({
  node,
  depth,
  expandedNodes,
  onToggleExpand,
  selectedAsset,
  onSelectAsset,
  onAddChild,
  onEditAsset,
  onMoveAsset,
  onDeleteAsset,
  onLinkAsset,
  onUnlinkAsset
}) {
  const { t } = useTranslation('assets');
  const nodeKey = node._virtualId || node._id;
  const isExpanded = expandedNodes?.has(nodeKey) ?? false;
  const hasChildren = node.children && node.children.length > 0;
  const isSelected = selectedAsset?._id === node._id;
  const isLinked = !!node._isLinked;

  const typeColor = node.assetType?.color || '#6b7280';
  const IconComponent = getIconComponent(node.assetType?.icon || 'box');

  // Group children by type — only group types with >1 child
  const childGroups = useMemo(() => {
    if (!hasChildren || !isExpanded) return null;
    const groups = groupChildrenByType(node.children);
    // Only use grouping if there are multiple type groups or any group has >1 item
    const hasMultipleTypes = groups.length > 1;
    const hasLargeGroup = groups.some(g => g.children.length > 1);
    if (!hasMultipleTypes && !hasLargeGroup) return null;
    return groups;
  }, [hasChildren, isExpanded, node.children]);

  const handleChevronClick = (e) => {
    e.stopPropagation();
    onToggleExpand(nodeKey);
  };

  const childProps = {
    expandedNodes,
    onToggleExpand,
    selectedAsset,
    onSelectAsset,
    onAddChild,
    onEditAsset,
    onMoveAsset,
    onDeleteAsset,
    onLinkAsset,
    onUnlinkAsset
  };

  return (
    <>
      <NodeRow
        $depth={depth}
        $isSelected={isSelected}
        {...pressable(() => onSelectAsset(node))}
      >
        <ExpandIcon
          $isExpanded={isExpanded}
          $isEmpty={!hasChildren}
          onClick={handleChevronClick}
        >
          <ChevronRight size={14} />
        </ExpandIcon>

        <TypeIconBox $color={typeColor}>
          <IconComponent size={14} />
        </TypeIconBox>

        <NodeName $retired={isRetired(node)}>{node.name}</NodeName>
        {isRetired(node) && <ModalNodeBadge>{t('assetTreeView.retired')}</ModalNodeBadge>}

        {hasChildren && (
          <ChildCount>{node.children.length}</ChildCount>
        )}

        {(onAddChild || onLinkAsset || onEditAsset || onMoveAsset || onDeleteAsset || onUnlinkAsset) && (
          <NodeActions className="node-actions">
            {onAddChild && (
              <SmallIconButton $size={24} onClick={(e) => { e.stopPropagation(); onAddChild(node); }} title={t('assetTreeView.addChild')}>
                <Plus size={13} />
              </SmallIconButton>
            )}
            {onLinkAsset && (
              <SmallIconButton $size={24} onClick={(e) => { e.stopPropagation(); onLinkAsset(node); }} title={t('assetTreeView.linkExistingAsset')}>
                <Link2 size={13} />
              </SmallIconButton>
            )}
            {onEditAsset && (
              <SmallIconButton $size={24} onClick={(e) => { e.stopPropagation(); onEditAsset(node); }} title={t('assetTreeView.edit')}>
                <Edit2 size={13} />
              </SmallIconButton>
            )}
            {onMoveAsset && (
              <SmallIconButton $size={24} onClick={(e) => { e.stopPropagation(); onMoveAsset(node); }} title={t('assetTreeView.move')}>
                <Move size={13} />
              </SmallIconButton>
            )}
            {isLinked && onUnlinkAsset ? (
              <SmallIconButton $size={24} $danger onClick={(e) => { e.stopPropagation(); onUnlinkAsset(node); }} title={t('assetTreeView.removeFromThisParent')}>
                <Trash2 size={13} />
              </SmallIconButton>
            ) : (
              onDeleteAsset && (
                <SmallIconButton $size={24} $danger onClick={(e) => { e.stopPropagation(); onDeleteAsset(node); }} title={t('assetTreeView.delete')}>
                  <Trash2 size={13} />
                </SmallIconButton>
              )
            )}
          </NodeActions>
        )}
      </NodeRow>

      {/* Render children — grouped by type when applicable */}
      {isExpanded && hasChildren && (childGroups ? (
        childGroups.map(group => {
          const groupKey = `_typegroup_${group.typeKey}_${depth + 1}`;
          const isGroupExpanded = expandedNodes?.has(groupKey) ?? true;

          return (
            <React.Fragment key={group.typeKey}>
              <TypeGroupHeader
                group={group}
                depth={depth + 1}
                expandedNodes={expandedNodes}
                onToggleExpand={onToggleExpand}
              />
              {isGroupExpanded && group.children.map(child => (
                <AssetTreeNode
                  key={child._virtualId || child._id}
                  node={child}
                  depth={depth + 2}
                  {...childProps}
                />
              ))}
            </React.Fragment>
          );
        })
      ) : (
        node.children.map(child => (
          <AssetTreeNode
            key={child._virtualId || child._id}
            node={child}
            depth={depth + 1}
            {...childProps}
          />
        ))
      ))}
    </>
  );
}

AssetTreeNode.propTypes = {
  node: nodeShape.isRequired,
  depth: PropTypes.number.isRequired,
  expandedNodes: PropTypes.instanceOf(Set),
  onToggleExpand: PropTypes.func.isRequired,
  selectedAsset: PropTypes.shape({ _id: PropTypes.string }),
  onSelectAsset: PropTypes.func.isRequired,
  onAddChild: PropTypes.func,
  onEditAsset: PropTypes.func,
  onMoveAsset: PropTypes.func,
  onDeleteAsset: PropTypes.func,
  onLinkAsset: PropTypes.func,
  onUnlinkAsset: PropTypes.func
};

// ==================== MAIN COMPONENT ====================
function AssetTreeView({
  tree,
  loading,
  selectedAsset,
  onSelectAsset,
  onAddChild,
  onEditAsset,
  onMoveAsset,
  onDeleteAsset,
  onLinkAsset,
  onUnlinkAsset
}) {
  const { t } = useTranslation('assets');
  const [searchTerm, setSearchTerm] = useState('');

  const { expandedNodes, handleToggleExpand } = useTreeExpansion(tree, {
    getInitialExpanded: collectFirstTwoLevels
  });

  // Filter tree based on search
  const filteredTree = useMemo(() => {
    if (!searchTerm.trim()) return tree;
    return filterTree(tree, searchTerm);
  }, [tree, searchTerm]);

  if (loading) {
    return (
      <LoadingContainer>
        <LoadingSpinner size={24} />
      </LoadingContainer>
    );
  }

  return (
    <>
      <SearchBar>
        <SearchInput>
          <Search size={14} />
          <input
            type="text"
            aria-label={t('assetTreeView.searchAssets')}
            placeholder={t('assetTreeView.searchAssets')}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </SearchInput>
      </SearchBar>

      <TreeScrollArea>
        {filteredTree.length === 0 ? (
          <EmptyState
            message={searchTerm ? t('assetTreeView.noAssetsMatchYourSearch') : t('assetTreeView.noAssetsYetClickTo')}
          />
        ) : (
          filteredTree.map(node => (
            <AssetTreeNode
              key={node._virtualId || node._id}
              node={node}
              depth={0}
              expandedNodes={expandedNodes}
              onToggleExpand={handleToggleExpand}
              selectedAsset={selectedAsset}
              onSelectAsset={onSelectAsset}
              onAddChild={onAddChild}
              onEditAsset={onEditAsset}
              onMoveAsset={onMoveAsset}
              onDeleteAsset={onDeleteAsset}
              onLinkAsset={onLinkAsset}
              onUnlinkAsset={onUnlinkAsset}
            />
          ))
        )}
      </TreeScrollArea>
    </>
  );
}

AssetTreeView.propTypes = {
  tree: PropTypes.array.isRequired,
  loading: PropTypes.bool,
  selectedAsset: PropTypes.object,
  onSelectAsset: PropTypes.func.isRequired,
  onAddChild: PropTypes.func,
  onEditAsset: PropTypes.func,
  onMoveAsset: PropTypes.func,
  onDeleteAsset: PropTypes.func,
  onLinkAsset: PropTypes.func,
  onUnlinkAsset: PropTypes.func
};

export default AssetTreeView;
