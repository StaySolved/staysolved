// client/src/components/app/DiagnosticTrees/components/TreeListPanel.js
// Left panel — searchable list of diagnostic trees

import React, { useState, useMemo } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Plus, Search, GitBranch, Tag, Cpu } from 'lucide-react';
import { usePlantTerms } from '../../../../hooks';
import { mixins } from '../../../../styles/app/theme';
import { LoadingSpinner, IconActionButton } from '../../common';
import { pressable } from '../../../../utils/pressable';

// ==================== STYLED COMPONENTS ====================
const Panel = styled.div`
  width: 380px;
  min-width: 320px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  background: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border};
  overflow: hidden;

  @media (max-width: ${({ theme }) => theme.breakpoints.md}) {
    width: 100%;
    min-height: 300px;
    max-height: 50vh;
  }
`;

const PanelHeader = styled.div`
  ${mixins.flexCenter};
  justify-content: space-between;
  padding: ${({ theme }) => theme.spacing[3]} ${({ theme }) => theme.spacing[4]};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border};
  background: ${({ theme }) => theme.colors.neutral.background.main};
  flex-shrink: 0;
`;

const PanelTitle = styled.h3`
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  margin: 0;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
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
  border: 1px solid ${({ theme }) => theme.colors.neutral.border};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background: ${({ theme }) => theme.colors.neutral.background.light};

  &:focus-within {
    border-color: ${({ theme }) => theme.colors.primary.main};
  }

  input {
    flex: 1;
    border: none;
    outline: none;
    font-size: ${({ theme }) => theme.typography.fontSizes.sm};
    background: transparent;
    color: ${({ theme }) => theme.colors.neutral.text.primary};

    &::placeholder {
      color: ${({ theme }) => theme.colors.neutral.text.tertiary};
    }
  }

  svg {
    color: ${({ theme }) => theme.colors.neutral.text.tertiary};
    flex-shrink: 0;
  }
`;

const TreeList = styled.div`
  flex: 1;
  overflow-y: auto;
`;

const TreeItem = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[3]};
  padding: ${({ theme }) => theme.spacing[3]} ${({ theme }) => theme.spacing[4]};
  cursor: pointer;
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  transition: all 0.15s ease;

  ${({ $isSelected, theme }) => $isSelected && `
    background-color: ${theme.colors.primary.light}20;
    color: ${theme.colors.primary.text};
    font-weight: ${theme.typography.fontWeights.medium};
  `}

  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background.hover};
  }

  &:last-child {
    border-bottom: none;
  }
`;

const TreeIcon = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background: ${({ theme }) => theme.colors.primary.main + '15'};
  color: ${({ theme }) => theme.colors.primary.text};
  flex-shrink: 0;
`;

const TreeInfo = styled.div`
  flex: 1;
  min-width: 0;
`;

const TreeName = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const TreeMeta = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-top: 2px;
`;

const MetaItem = styled.span`
  display: flex;
  align-items: center;
  gap: 3px;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.tertiary};

  svg { flex-shrink: 0; }
`;

const EmptyMessage = styled.div`
  padding: ${({ theme }) => theme.spacing[6]};
  text-align: center;
  color: ${({ theme }) => theme.colors.neutral.text.tertiary};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

const LoadingContainer = styled.div`
  display: flex;
  justify-content: center;
  padding: ${({ theme }) => theme.spacing[6]};
`;

// ==================== COMPONENT ====================
function TreeListPanel({ trees, loading, selectedTree, onSelectTree, onCreateTree, canManage }) {
  const { t } = useTranslation('docs');
  const terms = usePlantTerms();
  const [searchTerm, setSearchTerm] = useState('');

  const filteredTrees = useMemo(() => {
    if (!searchTerm.trim()) return trees;
    const term = searchTerm.toLowerCase();
    return trees.filter(tree =>
      tree.name.toLowerCase().includes(term) ||
      tree.description?.toLowerCase().includes(term) ||
      tree.triggerKeywords?.some(k => k.includes(term))
    );
  }, [trees, searchTerm]);

  return (
    <Panel>
      <PanelHeader>
        <PanelTitle>
          <GitBranch size={18} />
         {t('treeListPanel.diagnosticTrees')}
        </PanelTitle>
        {canManage && (
          <IconActionButton onClick={onCreateTree} title={t('treeListPanel.createNewTree')}>
            <Plus size={18} />
          </IconActionButton>
        )}
      </PanelHeader>

      <SearchBar>
        <SearchInput>
          <Search size={14} />
          <input
            type="text"
            aria-label={t('treeListPanel.searchTrees')}
            placeholder={t('treeListPanel.searchTrees')}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </SearchInput>
      </SearchBar>

      <TreeList>
        {loading ? (
          <LoadingContainer>
            <LoadingSpinner />
          </LoadingContainer>
        ) : filteredTrees.length === 0 ? (
          <EmptyMessage>
            {searchTerm ? t('treeListPanel.noTreesMatchYourSearch') : t('treeListPanel.noDiagnosticTreesYet')}
          </EmptyMessage>
        ) : (
          filteredTrees.map(tree => (
            <TreeItem
              key={tree._id}
              $isSelected={selectedTree?._id === tree._id}
              {...pressable(() => onSelectTree(tree))}
            >
              <TreeIcon>
                <GitBranch size={18} />
              </TreeIcon>
              <TreeInfo>
                <TreeName>{tree.name}{tree.draft ? ` ${t('draftFromFixes.draftTag')}` : ''}</TreeName>
                <TreeMeta>
                  <MetaItem title={t('treeListPanel.keywords')}>
                    <Tag size={11} />
                    {tree.triggerKeywords?.length || 0}
                  </MetaItem>
                  <MetaItem title={t('treeListPanel.linked', { lines: terms.lower.lines })}>
                    <Cpu size={11} />
                    {tree.linkedLines?.length || 0}
                  </MetaItem>
                </TreeMeta>
              </TreeInfo>
            </TreeItem>
          ))
        )}
      </TreeList>
    </Panel>
  );
}

TreeListPanel.propTypes = {
  trees: PropTypes.array.isRequired,
  loading: PropTypes.bool.isRequired,
  selectedTree: PropTypes.object,
  onSelectTree: PropTypes.func.isRequired,
  onCreateTree: PropTypes.func.isRequired,
  canManage: PropTypes.bool
};

export default TreeListPanel;
