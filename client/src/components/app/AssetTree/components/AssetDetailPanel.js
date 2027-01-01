// client/src/components/app/AssetTree/components/AssetDetailPanel.js
// Modal overlay showing selected asset details

import React from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Edit2, Plus, Move, Trash2, Archive, ArchiveRestore, ExternalLink, Shield, AlertTriangle, MapPin, Tag, Clock, User, Cpu, Link2, X, LogIn, LogOut } from 'lucide-react';
import { AnswerList, Badge, FormSectionHeader, DetailList, DetailRow, DetailLabel, DetailValue, BadgeContainer, ActionButtons, IconActionButton, ModalBackground, useLabelsShown } from '../../common';
import { getIconComponent, PURDUE_LABELS, CRITICALITY_VARIANT } from '../../../../utils/assetConstants';
import { TypeIconBox } from '../shared/AssetTreeShared';
import { useLocalName } from '../../../../hooks';
import { formatDay } from '../../../../i18n/format';
import { isRetired } from '../shared/assetTreeUtils';
import AssetDocumentsSection from './AssetDocumentsSection';
import i18n from '../../../../i18n';

// ==================== STYLED COMPONENTS ====================
const DetailModalContent = styled.div`
  background: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.lg};
  box-shadow: ${({ theme }) => theme.shadows.lg};
  width: 95%;
  max-width: 720px;
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
`;

const Container = styled.div`
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
`;

const Header = styled.div`
  padding: ${({ theme }) => theme.spacing[4]};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border};
  display: flex;
  align-items: flex-start;
  gap: ${({ theme }) => theme.spacing[3]};
  flex-shrink: 0;
`;

const HeaderInfo = styled.div`
  flex: 1;
  min-width: 0;
`;


const AssetName = styled.h2`
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  margin: 0 0 4px 0;
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const AssetMeta = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  flex-wrap: wrap;
`;


const Content = styled.div`
  flex: 1;
  overflow-y: auto;
  padding: ${({ theme }) => theme.spacing[4]};
`;

const Section = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing[5]};
`;


const ParentsInfo = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[4]}`};
  background: ${({ theme }) => theme.colors.primary.light}10;
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  flex-wrap: wrap;
`;

const LinkedEntity = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[2]};
  background: ${({ theme }) => theme.colors.neutral.background.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.primary.text};
`;



// ==================== COMPONENT ====================
function AssetDetailPanel({ asset, assetTypes, onClose, onEdit, onAddChild, onMove, onSetRetired, onMarkOut, onMarkBack, onDelete }) {
  const { t } = useTranslation('assets');
  // Purdue level and security zone are labels: shown while security and records is on
  const labelsShown = useLabelsShown();
  const localName = useLocalName();
  if (!asset) return null;

  const assetType = asset.assetType || {};
  const typeColor = assetType.color || '#6b7280';
  const typeIcon = assetType.icon || 'box';
  const IconComponent = getIconComponent(typeIcon);

  const hasAnswers = asset.answers?.length > 0;
  const hasLocation = asset.location && (asset.location.building || asset.location.floor || asset.location.zone || asset.location.coordinates);
  const hasTags = asset.tags && asset.tags.length > 0;
  const hasLinkedEntities = asset.linkedPLCGateway;
  // Out of its place: where the plant says it is, a note, the date it is due back
  const away = asset.away || {};
  const isOut = Boolean(away.since);

  // All parents — unified array, treated equally
  const allParents = (asset.parents || []).filter(p => typeof p === 'object');
  const hasMultipleParents = allParents.length > 1;

  return (
    <ModalBackground onClick={onClose}>
      <DetailModalContent onClick={(e) => e.stopPropagation()}>
        <Container>
      {/* Header */}
      <Header>
        <TypeIconBox $size={48} $color={typeColor}>
          <IconComponent size={24} />
        </TypeIconBox>
        <HeaderInfo>
          <AssetName>{asset.name}</AssetName>
          <AssetMeta>
            <Badge $color={typeColor}>{assetType.name || t('assetDetailPanel.unknown')}</Badge>
            {isRetired(asset) && <Badge $variant="neutral">{t('assetDetailPanel.retired')}</Badge>}
            {isOut && (
              <Badge $variant="warning">
                {[
                  away.status?.name ? localName(away.status, 'name') : t('assetDetailPanel.out'),
                  away.note,
                  away.dueBack && t('assetDetailPanel.dueBackOn', { date: formatDay(away.dueBack, 'date') })
                ].filter(Boolean).join(' · ')}
              </Badge>
            )}
            {asset.criticality && (
              <Badge $variant={CRITICALITY_VARIANT[asset.criticality] || 'neutral'}>
                <AlertTriangle size={11} />
                {asset.criticality}
              </Badge>
            )}
            {labelsShown && asset.purdueLevel != null && (
              <Badge $variant="info">
                <Shield size={11} />
                L{asset.purdueLevel}
              </Badge>
            )}
          </AssetMeta>
        </HeaderInfo>
        {onClose && (
          <IconActionButton onClick={onClose} title={t('assetDetailPanel.close')} style={{ flexShrink: 0 }}>
            <X size={20} />
          </IconActionButton>
        )}
      </Header>

      {/* Parents Info — shown when asset belongs to multiple parents */}
      {hasMultipleParents && (
        <ParentsInfo>
          <Link2 size={12} />
         {t('assetDetailPanel.assignedTo')} {allParents.map((p, i) => (
            <span key={typeof p === 'object' ? p._id : p}>
              <strong>{typeof p === 'object' ? p.name : p}</strong>
              {i < allParents.length - 1 ? ', ' : ''}
            </span>
          ))}
        </ParentsInfo>
      )}

      {/* Content */}
      <Content>
        {/* General Info */}
        <Section>
          <FormSectionHeader>{t('assetDetailPanel.general')}</FormSectionHeader>
          <DetailList>
            <DetailRow>
              <DetailLabel>{t('assetDetailPanel.key')}</DetailLabel>
              <DetailValue><code>{asset.key}</code></DetailValue>
            </DetailRow>

            {asset.description && (
              <DetailRow>
                <DetailLabel>{t('assetDetailPanel.description')}</DetailLabel>
                <DetailValue>{asset.description}</DetailValue>
              </DetailRow>
            )}

            {asset.path && (
              <DetailRow>
                <DetailLabel>{t('assetDetailPanel.path')}</DetailLabel>
                <DetailValue><code>{asset.path}</code></DetailValue>
              </DetailRow>
            )}

            {labelsShown && asset.purdueLevel != null && (
              <DetailRow>
                <DetailLabel>{t('assetDetailPanel.purdueLevel')}</DetailLabel>
                <DetailValue>{PURDUE_LABELS[asset.purdueLevel] || t('assetDetailPanel.level', { purdueLevel: asset.purdueLevel })}</DetailValue>
              </DetailRow>
            )}

            {labelsShown && asset.securityZone && (
              <DetailRow>
                <DetailLabel>{t('assetDetailPanel.securityZone')}</DetailLabel>
                <DetailValue>{asset.securityZone}</DetailValue>
              </DetailRow>
            )}

            {asset.notes && (
              <DetailRow>
                <DetailLabel>{t('assetDetailPanel.notes')}</DetailLabel>
                <DetailValue>{asset.notes}</DetailValue>
              </DetailRow>
            )}
          </DetailList>
        </Section>

        {/* What it answers to its type's own fields */}
        {hasAnswers && (
          <Section>
            <FormSectionHeader>{t('assetDetailPanel.technicalDetails')}</FormSectionHeader>
            <AnswerList answers={asset.answers} fields={assetType.fields} />
          </Section>
        )}

        {/* Linked Entities */}
        {hasLinkedEntities && (
          <Section>
            <FormSectionHeader>
              <ExternalLink size={14} />
             {t('assetDetailPanel.linkedEntities')}
            </FormSectionHeader>
            {asset.linkedPLCGateway && (
              <LinkedEntity>
                <Cpu size={14} />
                {t('assetDetailPanel.linkedGateway', { name: asset.linkedPLCGateway.name || asset.linkedPLCGateway })}
                {asset.linkedPLCGateway.status?.isConnected !== undefined && (
                  <Badge $variant={asset.linkedPLCGateway.status.isConnected ? 'success' : 'neutral'}>
                    {asset.linkedPLCGateway.status.isConnected ? t('assetDetailPanel.connected') : t('assetDetailPanel.disconnected')}
                  </Badge>
                )}
              </LinkedEntity>
            )}
          </Section>
        )}

        {/* Location */}
        {hasLocation && (
          <Section>
            <FormSectionHeader>
              <MapPin size={14} />
             {t('assetDetailPanel.location')}
            </FormSectionHeader>
            <DetailList>
              {asset.location.building && (
                <DetailRow>
                  <DetailLabel>{t('assetDetailPanel.building')}</DetailLabel>
                  <DetailValue>{asset.location.building}</DetailValue>
                </DetailRow>
              )}
              {asset.location.floor && (
                <DetailRow>
                  <DetailLabel>{t('assetDetailPanel.floor')}</DetailLabel>
                  <DetailValue>{asset.location.floor}</DetailValue>
                </DetailRow>
              )}
              {asset.location.zone && (
                <DetailRow>
                  <DetailLabel>{t('assetDetailPanel.zone')}</DetailLabel>
                  <DetailValue>{asset.location.zone}</DetailValue>
                </DetailRow>
              )}
              {asset.location.coordinates && (
                <DetailRow>
                  <DetailLabel>{t('assetDetailPanel.coordinates')}</DetailLabel>
                  <DetailValue>{asset.location.coordinates}</DetailValue>
                </DetailRow>
              )}
            </DetailList>
          </Section>
        )}

        {/* Tags */}
        {hasTags && (
          <Section>
            <FormSectionHeader>
              <Tag size={14} />
             {t('assetDetailPanel.tags')}
            </FormSectionHeader>
            <BadgeContainer>
              {asset.tags.map((tag, i) => (
                <Badge key={i} $variant="neutral">{tag}</Badge>
              ))}
            </BadgeContainer>
          </Section>
        )}

        {/* Documents */}
        {asset._id && (
          <AssetDocumentsSection
            assetId={asset._id}
            canManage={!!onEdit}
          />
        )}

        {/* Audit Info */}
        <Section>
          <FormSectionHeader>
            <Clock size={14} />
           {t('assetDetailPanel.info')}
          </FormSectionHeader>
          <DetailList>
            {asset.createdBy && (
              <DetailRow>
                <DetailLabel>{t('assetDetailPanel.createdBy')}</DetailLabel>
                <DetailValue>
                  <User size={12} />
                  {asset.createdBy.name || t('assetDetailPanel.unknown')}
                </DetailValue>
              </DetailRow>
            )}
            {asset.createdAt && (
              <DetailRow>
                <DetailLabel>{t('assetDetailPanel.created')}</DetailLabel>
                <DetailValue>{new Date(asset.createdAt).toLocaleDateString(i18n.language)}</DetailValue>
              </DetailRow>
            )}
            {asset.updatedAt && (
              <DetailRow>
                <DetailLabel>{t('assetDetailPanel.lastModified')}</DetailLabel>
                <DetailValue>{new Date(asset.updatedAt).toLocaleDateString(i18n.language)}</DetailValue>
              </DetailRow>
            )}
          </DetailList>
        </Section>
      </Content>

      {/* Actions */}
      {(onEdit || onAddChild || onMove || onSetRetired || onMarkOut || onDelete) && (
        <ActionButtons>
          {onEdit && (
            <IconActionButton onClick={() => onEdit(asset)} title={t('assetDetailPanel.editAsset')}>
              <Edit2 size={15} />
            </IconActionButton>
          )}
          {onAddChild && (
            <IconActionButton onClick={() => onAddChild(asset)} title={t('assetDetailPanel.addChildAsset')}>
              <Plus size={15} />
            </IconActionButton>
          )}
          {onMove && (
            <IconActionButton onClick={() => onMove(asset)} title={t('assetDetailPanel.moveAsset')}>
              <Move size={15} />
            </IconActionButton>
          )}
          {/* Out of its place (a motor out for rewind), and back. A tooling is back by being put in a line. */}
          {onMarkOut && !isRetired(asset) && (
            <IconActionButton onClick={() => onMarkOut(asset)} title={t(isOut ? 'assetDetailPanel.whereIsIt' : 'assetDetailPanel.markOut')} aria-label={t(isOut ? 'assetDetailPanel.whereIsIt' : 'assetDetailPanel.markOut')}>
              <LogOut size={15} />
            </IconActionButton>
          )}
          {onMarkBack && isOut && asset.role !== 'tooling' && (
            <IconActionButton onClick={() => onMarkBack(asset)} title={t('assetDetailPanel.markBack')} aria-label={t('assetDetailPanel.markBack')}>
              <LogIn size={15} />
            </IconActionButton>
          )}
          {onSetRetired && (
            isRetired(asset) ? (
              <IconActionButton onClick={() => onSetRetired(asset, false)} title={t('assetDetailPanel.bringBack')} aria-label={t('assetDetailPanel.bringBack')}>
                <ArchiveRestore size={15} />
              </IconActionButton>
            ) : (
              <IconActionButton onClick={() => onSetRetired(asset, true)} title={t('assetDetailPanel.retire')} aria-label={t('assetDetailPanel.retire')}>
                <Archive size={15} />
              </IconActionButton>
            )
          )}
          {onDelete && (
            <IconActionButton $variant="danger" onClick={() => onDelete(asset)} title={t('assetDetailPanel.deleteAsset')} style={{ marginLeft: 'auto' }}>
              <Trash2 size={15} />
            </IconActionButton>
          )}
        </ActionButtons>
      )}
    </Container>
      </DetailModalContent>
    </ModalBackground>
  );
}

AssetDetailPanel.propTypes = {
  asset: PropTypes.object,
  assetTypes: PropTypes.array,
  onClose: PropTypes.func,
  onEdit: PropTypes.func,
  onAddChild: PropTypes.func,
  onMove: PropTypes.func,
  // (asset, retired): retire it, or bring it back
  onSetRetired: PropTypes.func,
  // Say it is out of its place (and where), and that it is back
  onMarkOut: PropTypes.func,
  onMarkBack: PropTypes.func,
  onDelete: PropTypes.func
};

export default AssetDetailPanel;
