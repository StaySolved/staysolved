// client/src/components/hooks/useTreeExpansion.js
// Shared tree expansion state management hook
// Extracted from ParameterTreeEditor, ParameterTreeView, and SubscriptionTreeView

import { useState, useCallback, useEffect } from 'react';

/**
 * Recursively collects IDs of all nodes that have children or parameters.
 * Used for auto-expanding the tree on initial load.
 */
const collectExpandableIds = (nodes) => {
  const ids = new Set();
  for (const node of nodes) {
    const hasContent = (node.children?.length > 0) || (node.parameters?.length > 0);
    if (hasContent) {
      ids.add(node._id);
      if (node.children?.length > 0) {
        for (const id of collectExpandableIds(node.children)) {
          ids.add(id);
        }
      }
    }
  }
  return ids;
};

/**
 * Hook that manages tree node expansion state.
 *
 * @param {Array} tree - The tree data array
 * @param {Object} options
 * @param {boolean} options.autoExpandAll - If true, auto-expand all nodes with content on initial load
 * @param {string|null} options.selectedId - If set, auto-expand ancestors of this node
 * @param {function} options.getInitialExpanded - Custom function to compute initial expanded set from tree
 * @returns {{ expandedNodes: Set, handleToggleExpand: function, expandNode: function, collapseNode: function, isExpanded: function }}
 */
export function useTreeExpansion(tree, {
  autoExpandAll = false,
  selectedId = null,
  getInitialExpanded = null
} = {}) {
  const [expandedNodes, setExpandedNodes] = useState(() => {
    // If a custom initializer is provided, use it
    if (getInitialExpanded && tree && tree.length > 0) {
      return getInitialExpanded(tree);
    }
    return new Set();
  });
  const [hasInitialExpand, setHasInitialExpand] = useState(
    // If getInitialExpanded was provided and tree had data, we already did initial expand
    !!(getInitialExpanded && tree && tree.length > 0)
  );

  // Auto-expand all nodes with content on initial load
  useEffect(() => {
    if (!autoExpandAll || hasInitialExpand || !tree || tree.length === 0) return;

    const initialExpanded = collectExpandableIds(tree);
    if (initialExpanded.size > 0) {
      setExpandedNodes(initialExpanded);
      setHasInitialExpand(true);
    }
  }, [tree, autoExpandAll, hasInitialExpand]);

  // Auto-expand ancestors of a selected node
  useEffect(() => {
    if (!selectedId || !tree) return;

    const findAndExpand = (nodes, target, path = []) => {
      for (const node of nodes) {
        if (node._id === target) {
          path.forEach(id => setExpandedNodes(prev => new Set(prev).add(id)));
          return true;
        }
        // Check inside parameters array
        if (node.parameters?.some(p => p._id === target)) {
          [...path, node._id].forEach(id => setExpandedNodes(prev => new Set(prev).add(id)));
          return true;
        }
        if (node.children?.length > 0) {
          if (findAndExpand(node.children, target, [...path, node._id])) {
            return true;
          }
        }
      }
      return false;
    };

    findAndExpand(tree, selectedId);
  }, [selectedId, tree]);

  // Toggle a single node's expansion state
  const handleToggleExpand = useCallback((nodeId) => {
    setExpandedNodes(prev => {
      const newSet = new Set(prev);
      if (newSet.has(nodeId)) {
        newSet.delete(nodeId);
      } else {
        newSet.add(nodeId);
      }
      return newSet;
    });
  }, []);

  // Expand a single node
  const expandNode = useCallback((nodeId) => {
    setExpandedNodes(prev => new Set(prev).add(nodeId));
  }, []);

  // Collapse a single node
  const collapseNode = useCallback((nodeId) => {
    setExpandedNodes(prev => {
      const newSet = new Set(prev);
      newSet.delete(nodeId);
      return newSet;
    });
  }, []);

  // Check if a node is expanded
  const isExpanded = useCallback((nodeId) => expandedNodes.has(nodeId), [expandedNodes]);

  return {
    expandedNodes,
    handleToggleExpand,
    expandNode,
    collapseNode,
    isExpanded
  };
}
