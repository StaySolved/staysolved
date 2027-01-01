// client/src/components/app/DocumentControl/components/LinkAssetsModal.js
// Modal for linking/unlinking assets to a document (reverse of LinkDocumentModal)

import React, { useState, useCallback, useEffect, useMemo } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Link2, Check, Loader, Unlink, Layers, ChevronRight } from 'lucide-react';
import { api } from '../../../../utils/apiClient';
import { unwrapResponse } from '../../../../utils/unwrapResponse';
import { useNotifications } from '../../../../hooks/useNotifications';
import { getIconComponent } from '../../../../utils/assetConstants';
import { TypeIconBox } from '../../AssetTree/shared/AssetTreeShared';
import { ExpandIcon } from '../../../shared/TreePrimitives';
import {
  LoadingSpinner, EmptyState,
  ModalBackground, ModalContent, ModalHeader, ModalTitle, CloseButton,
  Button, ModalFormActions, SearchBox, IconActionButton
} from '../../common';
import { errorMessage } from '../../../../i18n/errors';
import { pressable } from '../../../../utils/pressable';

const StyledModalContent = styled(ModalContent)`
  max-width: 560px;
  width: 95vw;
`;

const FormBody = styled.div`
  padding: ${({ theme }) => theme.spacing[4]};
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[3]};
  max-height: 60vh;
  overflow-y: auto;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
  }
`;

const SectionLabel = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  text-transform: uppercase;
  letter-spacing: 0.5px;
  padding-bottom: ${({ theme }) => theme.spacing[1]};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

const ResultsList = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[1]};
  min-height: 80px;
`;

const ResultItem = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[2]} ${({ theme }) => theme.spacing[3]};
  background: ${({ theme, $selected }) =>
    $selected ? `${theme.colors.primary.main}10` : theme.colors.neutral.background.main};
  border: 1px solid ${({ theme, $selected }) =>
    $selected ? theme.colors.primary.main : 'transparent'};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  cursor: ${({ $clickable }) => $clickable !== false ? 'pointer' : 'default'};
  transition: all ${({ theme }) => theme.transitions.base};

  &:hover {
    background: ${({ theme, $selected }) =>
      $selected ? `${theme.colors.primary.main}15` : theme.colors.neutral.background.dark};
  }
`;

const CheckMark = styled.div`
  width: 18px;
  height: 18px;
  border-radius: 3px;
  border: 2px solid ${({ theme, $checked }) =>
    $checked ? theme.colors.primary.main : theme.colors.neutral.border.main};
  background: ${({ theme, $checked }) =>
    $checked ? theme.colors.primary.main : 'transparent'};
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: all ${({ theme }) => theme.transitions.base};
`;

const AssetInfo = styled.div`
  flex: 1;
  min-width: 0;
`;

const AssetName = styled.div`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const AssetMeta = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-top: 2px;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const TypeDot = styled.span`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${({ $color }) => $color || '#888'};
  flex-shrink: 0;
`;

const GroupHeaderRow = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  cursor: pointer;
  user-select: none;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  background-color: ${({ theme }) => theme.colors.neutral.background.main || theme.colors.neutral.background};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light || theme.colors.neutral.border};
  position: sticky;
  top: 0;
  z-index: 1;

  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background.hover || theme.colors.neutral.background};
  }
`;

const GroupCount = styled.span`
  font-size: 11px;
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  background: ${({ theme }) => theme.colors.neutral.background.light};
  padding: 0 6px;
  border-radius: 10px;
  flex-shrink: 0;
  font-weight: ${({ theme }) => theme.typography.fontWeights.normal};
`;

const GroupName = styled.span`
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const ActionsRow = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: column;
    width: 100%;
    button { width: 100%; }
  }
`;

const SelectedCount = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

function LinkAssetsModal({ isOpen, onClose, document: doc, onSuccess }) {
  const { t } = useTranslation('docs');
  const { showNotification } = useNotifications();
  const [allAssets, setAllAssets] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [unlinkedIds, setUnlinkedIds] = useState(new Set());
  const [linking, setLinking] = useState(false);
  const [unlinkingId, setUnlinkingId] = useState(null);
  const [expandedGroups, setExpandedGroups] = useState(new Set());

  // Derive currently-linked IDs from doc.assets minus optimistic unlinks
  const linkedIds = useMemo(() => {
    const ids = new Set((doc?.assets || []).map(a => a._id || a));
    unlinkedIds.forEach(id => ids.delete(id));
    return ids;
  }, [doc, unlinkedIds]);

  // Fetch all assets on open
  useEffect(() => {
    if (!isOpen) return;
    const fetchAssets = async () => {
      setLoading(true);
      try {
        const response = await api.assetTree.getAll({ limit: 500 });
        const data = unwrapResponse(response);
        setAllAssets(Array.isArray(data) ? data : data.assets || []);
      } catch (err) {
        console.error('Failed to fetch assets:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchAssets();
    setSelectedIds(new Set());
    setUnlinkedIds(new Set());
    setSearch('');
  }, [isOpen]);

  // Filter by search
  const filtered = useMemo(() => {
    if (!search.trim()) return allAssets;
    const regex = new RegExp(search.trim(), 'i');
    return allAssets.filter(a => regex.test(a.name) || regex.test(a.assetType?.name || ''));
  }, [allAssets, search]);

  // Partition into linked / available
  const linkedAssets = useMemo(() =>
    filtered.filter(a => linkedIds.has(a._id)),
    [filtered, linkedIds]
  );

  const availableAssets = useMemo(() =>
    filtered.filter(a => !linkedIds.has(a._id)),
    [filtered, linkedIds]
  );

  // Group available by asset type
  const groupedAvailable = useMemo(() => {
    const groupMap = new Map();
    availableAssets.forEach(a => {
      const typeKey = a.assetType?.key || '_unknown';
      if (!groupMap.has(typeKey)) {
        groupMap.set(typeKey, {
          typeKey,
          typeName: a.assetType?.name || 'Other',
          typeIcon: a.assetType?.icon || 'box',
          typeColor: a.assetType?.color || '#6b7280',
          items: []
        });
      }
      groupMap.get(typeKey).items.push(a);
    });
    const groups = Array.from(groupMap.values())
      .sort((a, b) => a.typeName.localeCompare(b.typeName));
    groups.forEach(g => g.items.sort((a, b) => (a.name || '').localeCompare(b.name || '')));
    return groups;
  }, [availableAssets]);

  // Auto-expand all groups when data or search changes
  useEffect(() => {
    if (groupedAvailable.length > 0) {
      setExpandedGroups(new Set(groupedAvailable.map(g => g.typeKey)));
    }
  }, [groupedAvailable]);

  const toggleGroup = useCallback((typeKey) => {
    setExpandedGroups(prev => {
      const next = new Set(prev);
      next.has(typeKey) ? next.delete(typeKey) : next.add(typeKey);
      return next;
    });
  }, []);

  const toggleSelect = (assetId) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.has(assetId) ? next.delete(assetId) : next.add(assetId);
      return next;
    });
  };

  const handleLink = useCallback(async () => {
    if (selectedIds.size === 0) return;
    setLinking(true);
    try {
      await api.documents.linkToAssets(doc._id, [...selectedIds]);
      showNotification({ type: 'success', message: t('linkAssetsModal.linkedToAssetS', { size: selectedIds.size }) });
      onSuccess?.();
      onClose();
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'docs:linkAssetsModal.failedToLinkAssets') });
    } finally {
      setLinking(false);
    }
  }, [selectedIds, doc, showNotification, onSuccess, onClose, t]);

  const handleUnlink = useCallback(async (assetId, assetName) => {
    setUnlinkingId(assetId);
    try {
      await api.documents.unlinkFromAsset(doc._id, assetId);
      setUnlinkedIds(prev => new Set(prev).add(assetId));
      showNotification({ type: 'success', message: t('linkAssetsModal.unlinkedFrom', { assetName }) });
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'docs:linkAssetsModal.failedToUnlink') });
    } finally {
      setUnlinkingId(null);
    }
  }, [doc, showNotification, t]);

  const handleClose = useCallback(() => {
    // If any unlinks happened, refresh parent
    if (unlinkedIds.size > 0) onSuccess?.();
    onClose();
  }, [unlinkedIds, onSuccess, onClose]);

  if (!isOpen || !doc) return null;

  return (
    <ModalBackground onClick={handleClose}>
      <StyledModalContent onClick={(e) => e.stopPropagation()}>
        <ModalHeader>
          <ModalTitle>
            <Link2 size={18} /> {t('linkAssetsModal.linkAssets')}
          </ModalTitle>
          <CloseButton onClick={handleClose} aria-label={t('common:actions.close')}>&times;</CloseButton>
        </ModalHeader>

        <FormBody>
          <SearchBox
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('linkAssetsModal.searchAssetsByNameOr')}
            margin={0}
          />

          {loading ? (
            <LoadingSpinner message={t('linkAssetsModal.loadingAssets')} />
          ) : (
            <>
              {/* Currently linked */}
              {linkedAssets.length > 0 && (
                <>
                  <SectionLabel>{t('linkAssetsModal.linked', { count: linkedAssets.length })}</SectionLabel>
                  <ResultsList>
                    {linkedAssets.map(asset => (
                      <ResultItem key={asset._id} $clickable={false}>
                        <TypeDot $color={asset.assetType?.color} />
                        <AssetInfo>
                          <AssetName>{asset.name}</AssetName>
                          <AssetMeta>{asset.assetType?.name || t('linkAssetsModal.asset')}</AssetMeta>
                        </AssetInfo>
                        <IconActionButton
                          $variant="danger"
                          onClick={() => handleUnlink(asset._id, asset.name)}
                          title={t('linkAssetsModal.unlink')}
                          disabled={unlinkingId === asset._id}
                        >
                          {unlinkingId === asset._id ? <Loader size={14} className="spin" /> : <Unlink size={14} />}
                        </IconActionButton>
                      </ResultItem>
                    ))}
                  </ResultsList>
                </>
              )}

              {/* Available assets to link */}
              {groupedAvailable.length > 0 ? (
                <>
                  <SectionLabel>{t('linkAssetsModal.availableAssets')}</SectionLabel>
                  <ResultsList>
                    {groupedAvailable.map(group => {
                      const isGroupExpanded = expandedGroups.has(group.typeKey);
                      const GroupIcon = getIconComponent(group.typeIcon);

                      return (
                        <React.Fragment key={group.typeKey}>
                          <GroupHeaderRow {...pressable(() => toggleGroup(group.typeKey))}>
                            <ExpandIcon $isExpanded={isGroupExpanded}>
                              <ChevronRight size={14} />
                            </ExpandIcon>
                            <TypeIconBox $color={group.typeColor} $size={22}>
                              <GroupIcon size={12} />
                            </TypeIconBox>
                            <GroupName>{group.typeName}</GroupName>
                            <GroupCount>{group.items.length}</GroupCount>
                          </GroupHeaderRow>
                          {isGroupExpanded && group.items.map(asset => {
                            const isSelected = selectedIds.has(asset._id);
                            return (
                              <ResultItem
                                key={asset._id}
                                $selected={isSelected}
                                {...pressable(() => toggleSelect(asset._id))}
                              >
                                <CheckMark $checked={isSelected}>
                                  {isSelected && <Check size={12} color="white" />}
                                </CheckMark>
                                <TypeDot $color={asset.assetType?.color} />
                                <AssetInfo>
                                  <AssetName>{asset.name}</AssetName>
                                  {/* Where it sits: three lines each have a "Wrapper" */}
                                  {asset.parents?.length > 0 && (
                                    <AssetMeta>{t('linkAssetsModal.inParent', { parent: asset.parents.map(parent => parent.name).join(', ') })}</AssetMeta>
                                  )}
                                </AssetInfo>
                              </ResultItem>
                            );
                          })}
                        </React.Fragment>
                      );
                    })}
                  </ResultsList>
                </>
              ) : !loading && linkedAssets.length === 0 && (
                <EmptyState
                  icon={Layers}
                  title={search ? t('linkAssetsModal.noMatchingAssets') : t('linkAssetsModal.noAssetsAvailable')}
                  message={search ? t('linkAssetsModal.tryADifferentSearchTerm') : t('linkAssetsModal.noAssetsHaveBeenCreated')}
                />
              )}
            </>
          )}
        </FormBody>

        <ModalFormActions>
          <SelectedCount>
            {selectedIds.size > 0 ? t('linkAssetsModal.selected', { size: selectedIds.size }) : ''}
          </SelectedCount>
          <ActionsRow>
            <Button type="button" $variant="secondary" onClick={handleClose}>
              {unlinkedIds.size > 0 ? t('linkAssetsModal.done') : t('linkAssetsModal.cancel')}
            </Button>
            <Button
              type="button"
              onClick={handleLink}
              disabled={selectedIds.size === 0 || linking}
            >
              {linking ? (
                <><Loader size={14} className="spin" /> {t('linkAssetsModal.linking')}</>
              ) : (
                <><Link2 size={14} /> {t('linkAssetsModal.linkSelected')}</>
              )}
            </Button>
          </ActionsRow>
        </ModalFormActions>
      </StyledModalContent>
    </ModalBackground>
  );
}

LinkAssetsModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  document: PropTypes.shape({
    _id: PropTypes.string.isRequired,
    title: PropTypes.string,
    assets: PropTypes.array
  }),
  onSuccess: PropTypes.func
};

export default LinkAssetsModal;
