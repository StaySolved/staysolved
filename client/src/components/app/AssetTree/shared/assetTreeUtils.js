// client/src/components/app/AssetTree/shared/assetTreeUtils.js
// Shared tree utility functions for the Asset Tree module

/**
 * Check if a node matches a search term by name, key, or asset type name.
 */
const nodeMatchesSearch = (node, lowerTerm) => (
  node.name?.toLowerCase().includes(lowerTerm) ||
  node.key?.toLowerCase().includes(lowerTerm) ||
  node.assetType?.name?.toLowerCase().includes(lowerTerm)
);

/**
 * Filter tree nodes by search term, preserving the nested tree structure.
 * Returns a new tree containing only matching nodes (and their ancestors).
 *
 * @param {Array} nodes - Tree array (each node may have `.children`)
 * @param {string} searchTerm - Search string (case-insensitive)
 * @returns {Array} Filtered tree
 */
export const filterTree = (nodes, searchTerm) => {
  if (!nodes || !searchTerm?.trim()) return nodes || [];
  const term = searchTerm.toLowerCase();

  return nodes.reduce((acc, node) => {
    const matches = nodeMatchesSearch(node, term);
    const filteredChildren = node.children ? filterTree(node.children, searchTerm) : [];

    if (matches || filteredChildren.length > 0) {
      acc.push({ ...node, children: filteredChildren });
    }
    return acc;
  }, []);
};

/**
 * Flatten a tree into an array, adding `_depth` to each node.
 *
 * @param {Array} nodes - Tree array
 * @param {number} [depth=0] - Starting depth
 * @returns {Array} Flat array with `_depth` on each entry
 */
export const flattenTree = (nodes, depth = 0) => {
  const result = [];
  if (!nodes) return result;
  for (const node of nodes) {
    result.push({ ...node, _depth: depth });
    if (node.children?.length > 0) {
      result.push(...flattenTree(node.children, depth + 1));
    }
  }
  return result;
};

/**
 * Filter a tree by search term and return a flattened array with `_depth`.
 * Composition of filterTree + flattenTree.
 *
 * @param {Array} nodes - Tree array
 * @param {string} searchTerm - Search string (case-insensitive)
 * @returns {Array} Flat filtered array
 */
export const filterAndFlattenTree = (nodes, searchTerm) => {
  if (!nodes) return [];
  if (!searchTerm?.trim()) return flattenTree(nodes);
  return flattenTree(filterTree(nodes, searchTerm));
};

/**
 * Collect all descendant IDs from a tree node (to prevent circular moves).
 *
 * @param {Object} node - Tree node with optional `.children`
 * @returns {Set<string>} Set of descendant `_id` values
 */
export const collectDescendantIds = (node) => {
  const ids = new Set();
  const collect = (n) => {
    if (n.children) {
      for (const child of n.children) {
        ids.add(child._id);
        collect(child);
      }
    }
  };
  collect(node);
  return ids;
};

/**
 * Whether a type may sit under a parent's type: the server's rule (services/treeService.js).
 * A type lists what goes under it, and a list with nothing in it allows anything. A plant's
 * own kind of line (or area, station, tooling) goes wherever the list names a type of the
 * same role.
 *
 * @param {string} parentTypeKey
 * @param {string} childTypeKey
 * @param {Array} assetTypes - every type, with key, role and allowedChildTypes
 * @returns {boolean}
 */
export const typeGoesUnder = (parentTypeKey, childTypeKey, assetTypes) => {
  const typeOf = key => (assetTypes || []).find(type => type.key === key);
  const parent = typeOf(parentTypeKey);
  const child = typeOf(childTypeKey);
  if (!parent || !child) return false;
  const allowed = parent.allowedChildTypes || [];
  if (allowed.length === 0 || allowed.includes(child.key)) return true;
  if (!child.role || child.role === 'other') return false;
  return assetTypes.some(type => allowed.includes(type.key) && type.role === child.role);
};

/** A retired node: it stays in the tree and in history, and is offered nowhere */
export const isRetired = node => Boolean(node?.switchedOffAt);

/**
 * Resolve an asset type key from either a populated object or a raw ID string.
 * Handles the polymorphic assetType field that Mongoose returns.
 *
 * @param {Object|string} assetType - Populated type object or ObjectId string
 * @param {Array} assetTypes - Full list of asset types (for ID→key lookup)
 * @returns {string|null} The type key, or null if unresolvable
 */
export const resolveAssetTypeKey = (assetType, assetTypes) => {
  if (!assetType) return null;
  if (typeof assetType === 'object') return assetType.key;
  const type = assetTypes?.find(t => t._id === assetType);
  return type?.key || null;
};

/**
 * Find a node by ID in a tree structure (recursive).
 *
 * @param {Array} nodes - Tree array (each node may have `.children`)
 * @param {string} nodeId - The _id to search for
 * @returns {Object|null} The matched node, or null
 */
export const findNodeInTree = (nodes, nodeId) => {
  if (!nodes) return null;
  for (const node of nodes) {
    if (node._id === nodeId) return node;
    if (node.children) {
      const found = findNodeInTree(node.children, nodeId);
      if (found) return found;
    }
  }
  return null;
};
