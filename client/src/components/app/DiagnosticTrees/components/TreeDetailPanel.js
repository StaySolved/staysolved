// client/src/components/app/DiagnosticTrees/components/TreeDetailPanel.js
// Right panel — displays the selected tree's metadata and node hierarchy

import React, { useState, useMemo, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled, { css } from 'styled-components';
import { mixins } from '../../../../styles/app/theme';
import { useTranslation } from 'react-i18next';
import {
  Edit2, Trash2, Plus, ChevronRight,
  HelpCircle, CheckCircle, Wrench, AlertTriangle, Info,
  Tag, Cpu, FileText
} from 'lucide-react';
import { usePlantTerms } from '../../../../hooks';
import { Button, LoadingSpinner, IconActionButton } from '../../common';
import i18n from '../../../../i18n';
import { pressable } from '../../../../utils/pressable';

// ==================== STYLED COMPONENTS ====================
const Panel = styled.div`
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  background: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border};
  overflow: hidden;
`;

const Header = styled.div`
  padding: ${({ theme }) => theme.spacing[4]};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border};
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing[3]};
  flex-shrink: 0;
`;

const HeaderInfo = styled.div`
  flex: 1;
  min-width: 0;
`;

const TreeName = styled.h2`
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  margin: 0 0 ${({ theme }) => theme.spacing[1]} 0;
`;

const TreeDescription = styled.p`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin: 0;
`;

const HeaderActions = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[1]};
  flex-shrink: 0;
`;


const MetaSection = styled.div`
  padding: ${({ theme }) => theme.spacing[3]} ${({ theme }) => theme.spacing[4]};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border};
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[3]};
  flex-shrink: 0;
`;

const MetaGroup = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  flex-wrap: wrap;
`;

const MetaLabel = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.tertiary};
  display: flex;
  align-items: center;
  gap: 4px;
`;

const TagBadge = styled.span`
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: ${({ theme }) => theme.borderRadius.full};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  background: ${({ $variant, theme }) => {
    if ($variant === 'keyword') return theme.colors.primary.main + '15';
    if ($variant === 'line') return (theme.colors.status.success || '#22c55e') + '15';
    return theme.colors.neutral.background.main;
  }};
  color: ${({ $variant, theme }) => {
    if ($variant === 'keyword') return theme.colors.primary.text;
    if ($variant === 'line') return theme.colors.status.success || '#22c55e';
    return theme.colors.neutral.text.secondary;
  }};
`;

const NodeTreeContainer = styled.div`
  flex: 1;
  overflow-y: auto;
  padding: ${({ theme }) => theme.spacing[2]} 0;
`;

const NodeRow = styled.div`
  display: flex;
  align-items: center;
  padding: ${({ theme }) => theme.spacing[1]} ${({ theme }) => theme.spacing[3]};
  padding-left: ${({ $depth }) => 16 + $depth * 24}px;
  cursor: pointer;
  border-left: 3px solid transparent;
  transition: all 0.15s ease;
  min-height: 36px;

  &:hover {
    background: ${({ theme }) => theme.colors.neutral.background.hover};
  }

  &:hover .node-actions {
    opacity: 1;
  }
`;

const ExpandChevron = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  flex-shrink: 0;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.neutral.text.tertiary};
  transition: transform 0.15s ease;

  ${({ $isExpanded }) => $isExpanded && css`
    transform: rotate(90deg);
  `}

  ${({ $isEmpty }) => $isEmpty && css`
    opacity: 0;
    pointer-events: none;
  `}
`;

const NODE_TYPE_CONFIG = {
  question: { icon: HelpCircle, color: '#3b82f6', label: 'Q' },
  check: { icon: CheckCircle, color: '#eab308', label: 'CHECK' },
  action: { icon: Wrench, color: '#22c55e', label: 'ACTION' },
  root_cause: { icon: AlertTriangle, color: '#ef4444', get label() { return i18n.t('docs:treeDetailPanel.rootCause'); } },
  info: { icon: Info, color: '#6b7280', label: 'INFO' }
};

const NodeTypeIcon = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background: ${({ $color }) => $color + '20'};
  color: ${({ $color }) => $color};
  margin-right: ${({ theme }) => theme.spacing[2]};
`;

const NodeLabel = styled.span`
  flex: 1;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const NodeMeta = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  margin-left: ${({ theme }) => theme.spacing[2]};
  flex-shrink: 0;
`;

const OptionsBadge = styled.span`
  font-size: 10px;
  padding: 1px 5px;
  border-radius: ${({ theme }) => theme.borderRadius.full};
  background: ${({ theme }) => theme.colors.neutral.background.main};
  color: ${({ theme }) => theme.colors.neutral.text.tertiary};
`;

const NodeActions = styled.div`
  display: flex;
  gap: 2px;
  ${mixins.revealOnHover};
`;


const EmptyState = styled.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: ${({ theme }) => theme.spacing[8]};
  color: ${({ theme }) => theme.colors.neutral.text.tertiary};
  text-align: center;

  svg {
    margin-bottom: ${({ theme }) => theme.spacing[3]};
    opacity: 0.3;
  }
`;

const EmptyTitle = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  margin-bottom: ${({ theme }) => theme.spacing[1]};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const EmptyDescription = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;


const LoadingContainer = styled.div`
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
`;

// ==================== HELPER: Build nested tree from flat nodes ====================
function buildNodeTree(flatNodes) {
  if (!flatNodes || flatNodes.length === 0) return [];

  const nodeMap = {};
  const roots = [];

  flatNodes.forEach(node => {
    nodeMap[node.nodeId] = { ...node, children: [] };
  });

  flatNodes.forEach(node => {
    const current = nodeMap[node.nodeId];
    if (node.parentId && nodeMap[node.parentId]) {
      nodeMap[node.parentId].children.push(current);
    } else {
      roots.push(current);
    }
  });

  const sortChildren = (nodes) => {
    nodes.sort((a, b) => (a.order || 0) - (b.order || 0));
    nodes.forEach(n => { if (n.children.length > 0) sortChildren(n.children); });
  };
  sortChildren(roots);

  return roots;
}

// ==================== NODE COMPONENT ====================
function TreeNode({ node, depth, expandedNodes, onToggleExpand, canManage, onAddChild, onEditNode, onDeleteNode }) {
  const { t } = useTranslation('docs');
  const hasChildren = node.children && node.children.length > 0;
  const isExpanded = expandedNodes.has(node.nodeId);
  const config = NODE_TYPE_CONFIG[node.nodeType] || NODE_TYPE_CONFIG.info;
  const IconComp = config.icon;

  return (
    <>
      <NodeRow $depth={depth} {...pressable(() => hasChildren && onToggleExpand(node.nodeId))}>
        <ExpandChevron $isExpanded={isExpanded} $isEmpty={!hasChildren}
          onClick={(e) => { e.stopPropagation(); onToggleExpand(node.nodeId); }}>
          <ChevronRight size={14} />
        </ExpandChevron>

        <NodeTypeIcon $color={config.color}>
          <IconComp size={13} />
        </NodeTypeIcon>

        <NodeLabel title={node.label}>{node.label}</NodeLabel>

        <NodeMeta>
          {node.options?.length > 0 && (
            <OptionsBadge title={t('treeDetailPanel.optionS', { count: node.options.length })}>
              {t('treeDetailPanel.opt', { count: node.options.length })}
            </OptionsBadge>
          )}
          {hasChildren && (
            <OptionsBadge>{node.children.length}</OptionsBadge>
          )}
        </NodeMeta>

        {canManage && (
          <NodeActions className="node-actions">
            <IconActionButton $size="sm" title={t('treeDetailPanel.addChildNode')} onClick={(e) => { e.stopPropagation(); onAddChild(node.nodeId); }}>
              <Plus size={13} />
            </IconActionButton>
            <IconActionButton $size="sm" title={t('treeDetailPanel.editNode')} onClick={(e) => { e.stopPropagation(); onEditNode(node); }}>
              <Edit2 size={13} />
            </IconActionButton>
            <IconActionButton $size="sm" $variant="danger" title={t('treeDetailPanel.deleteNode')} onClick={(e) => { e.stopPropagation(); onDeleteNode(node); }}>
              <Trash2 size={13} />
            </IconActionButton>
          </NodeActions>
        )}
      </NodeRow>

      {isExpanded && hasChildren && node.children.map(child => (
        <TreeNode
          key={child.nodeId}
          node={child}
          depth={depth + 1}
          expandedNodes={expandedNodes}
          onToggleExpand={onToggleExpand}
          canManage={canManage}
          onAddChild={onAddChild}
          onEditNode={onEditNode}
          onDeleteNode={onDeleteNode}
        />
      ))}
    </>
  );
}

TreeNode.propTypes = {
  node: PropTypes.object.isRequired,
  depth: PropTypes.number.isRequired,
  expandedNodes: PropTypes.instanceOf(Set).isRequired,
  onToggleExpand: PropTypes.func.isRequired,
  canManage: PropTypes.bool,
  onAddChild: PropTypes.func.isRequired,
  onEditNode: PropTypes.func.isRequired,
  onDeleteNode: PropTypes.func.isRequired
};

// ==================== MAIN COMPONENT ====================
function TreeDetailPanel({ tree, loading, canManage, onEditTree, onDeleteTree, onAddNode, onEditNode, onDeleteNode }) {
  const { t } = useTranslation('docs');
  const terms = usePlantTerms();
  const [expandedNodes, setExpandedNodes] = useState(new Set());

  // Build nested tree from flat nodes
  const nestedNodes = useMemo(() => {
    if (!tree?.nodes) return [];
    return buildNodeTree(tree.nodes);
  }, [tree?.nodes]);

  // Auto-expand root nodes when tree changes
  React.useEffect(() => {
    if (nestedNodes.length > 0) {
      const initialExpanded = new Set();
      nestedNodes.forEach(root => {
        initialExpanded.add(root.nodeId);
        // Also expand first level children
        root.children?.forEach(child => initialExpanded.add(child.nodeId));
      });
      setExpandedNodes(initialExpanded);
    } else {
      setExpandedNodes(new Set());
    }
  }, [tree?._id, nestedNodes]); // Reset when tree changes

  const handleToggleExpand = useCallback((nodeId) => {
    setExpandedNodes(prev => {
      const next = new Set(prev);
      if (next.has(nodeId)) {
        next.delete(nodeId);
      } else {
        next.add(nodeId);
      }
      return next;
    });
  }, []);

  // No tree selected
  if (!tree && !loading) {
    return (
      <Panel>
        <EmptyState>
          <FileText size={48} />
          <EmptyTitle>{t('treeDetailPanel.noTreeSelected')}</EmptyTitle>
          <EmptyDescription>{t('treeDetailPanel.selectADiagnosticTreeFrom')}</EmptyDescription>
        </EmptyState>
      </Panel>
    );
  }

  // Loading
  if (loading) {
    return (
      <Panel>
        <LoadingContainer>
          <LoadingSpinner />
        </LoadingContainer>
      </Panel>
    );
  }

  return (
    <Panel>
      {/* Header */}
      <Header>
        <HeaderInfo>
          <TreeName>{tree.name}</TreeName>
          {tree.description && <TreeDescription>{tree.description}</TreeDescription>}
        </HeaderInfo>
        {canManage && (
          <HeaderActions>
            <IconActionButton title={t('treeDetailPanel.editTree')} onClick={onEditTree}>
              <Edit2 size={16} />
            </IconActionButton>
            <IconActionButton $variant="danger" title={t('treeDetailPanel.deleteTree')} onClick={onDeleteTree}>
              <Trash2 size={16} />
            </IconActionButton>
          </HeaderActions>
        )}
      </Header>

      {/* Meta (keywords + lines) */}
      <MetaSection>
        <MetaGroup>
          <MetaLabel><Tag size={12} /> {t('treeDetailPanel.keywords')}</MetaLabel>
          {tree.triggerKeywords?.length > 0 ? (
            tree.triggerKeywords.map((kw, i) => (
              <TagBadge key={i} $variant="keyword">{kw}</TagBadge>
            ))
          ) : (
            <TagBadge>{t('treeDetailPanel.none')}</TagBadge>
          )}
        </MetaGroup>
        <MetaGroup>
          <MetaLabel><Cpu size={12} /> {terms.lines}:</MetaLabel>
          {tree.linkedLines?.length > 0 ? (
            tree.linkedLines.map((m, i) => (
              <TagBadge key={i} $variant="line">
                {m.name || m.lineNumber || t('treeDetailPanel.unknown')}
              </TagBadge>
            ))
          ) : (
            <TagBadge>{t('treeDetailPanel.all', { lines: terms.lower.lines })}</TagBadge>
          )}
        </MetaGroup>
      </MetaSection>

      {/* Node tree */}
      <NodeTreeContainer>
        {nestedNodes.length === 0 ? (
          <EmptyState>
            <EmptyTitle>{t('treeDetailPanel.noNodesYet')}</EmptyTitle>
            <EmptyDescription>{t('treeDetailPanel.addARootNodeTo')}</EmptyDescription>
            {canManage && (
              <Button $variant="dashed" onClick={() => onAddNode(null)} style={{ margin: 'auto' }}>
                <Plus size={16} />
               {t('treeDetailPanel.addRootNode')}
              </Button>
            )}
          </EmptyState>
        ) : (
          <>
            {nestedNodes.map(node => (
              <TreeNode
                key={node.nodeId}
                node={node}
                depth={0}
                expandedNodes={expandedNodes}
                onToggleExpand={handleToggleExpand}
                canManage={canManage}
                onAddChild={onAddNode}
                onEditNode={onEditNode}
                onDeleteNode={onDeleteNode}
              />
            ))}
            {canManage && (
              <IconActionButton onClick={() => onAddNode(null)} title={t('treeDetailPanel.addRootNode2')}>
                <Plus size={16} />
              </IconActionButton>
            )}
          </>
        )}
      </NodeTreeContainer>
    </Panel>
  );
}

TreeDetailPanel.propTypes = {
  tree: PropTypes.object,
  loading: PropTypes.bool,
  canManage: PropTypes.bool,
  onEditTree: PropTypes.func.isRequired,
  onDeleteTree: PropTypes.func.isRequired,
  onAddNode: PropTypes.func.isRequired,
  onEditNode: PropTypes.func.isRequired,
  onDeleteNode: PropTypes.func.isRequired
};

export default TreeDetailPanel;
