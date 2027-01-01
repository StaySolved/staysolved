// client/src/components/app/TrainingManagement/OnboardingTemplates.js
// Admin page for managing phased onboarding templates per role.
// Uses OnboardingTemplate backend model for CRUD operations.

import React, { useState, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Plus, Edit2, Trash2, RefreshCw, ChevronDown, ChevronRight, GripVertical, X } from 'lucide-react';
import { api } from '../../../utils/apiClient';
import { useUserPermissions } from '../../../utils/permissions';
import { useDeleteModal } from '../../hooks/useDeleteModal';
import {
  ErrorMessage, SuccessMessage,
  Badge, StatsContainer, StatCardComponent,
  LoadingContainer, CollapsibleFilterBar, FilterBar, FilterGroup,
  FilterLabel, FilterSelect, EmptyState, IconButton, IconActionButton, ConfirmationModal,
  ModalBackground, ModalContent, ModalHeader, ModalTitle, CloseButton,
  Button,
  // Common form components
  FormGroup,
  ModalInputLabel as FormLabel,
  TextInput as FormInput,
  ModalSelect as FormSelect,
  TextArea as FormTextarea,
  ModalFormActions as ModalActions
} from '../common';
import { getCategoryVariant } from './trainingHelpers';
import {
  TableWrapper, StyledTable, StyledTh, StyledTd, ActionBar
} from './TrainingPageComponents';
import i18n from '../../../i18n';
import { errorMessage } from '../../../i18n/errors';
import { pressable } from '../../../utils/pressable';

// ==================== ONBOARDING-SPECIFIC STYLED COMPONENTS ====================

const LargeModalContent = styled(ModalContent)`
  max-width: 700px;
`;

// Phase builder styles
const PhaseCard = styled.div`
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.md};
  margin-bottom: ${({ theme }) => theme.spacing[3]};
  background: ${({ theme }) => theme.colors.neutral.background.light};
`;

const PhaseHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: ${({ theme }) => theme.spacing[3]};
  cursor: pointer;
  &:hover {
    background: ${({ theme }) => theme.colors.neutral.background.dark};
  }
`;

const PhaseTitle = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

const PhaseBody = styled.div`
  padding: 0 ${({ theme }) => theme.spacing[3]} ${({ theme }) => theme.spacing[3]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

const PhaseInputRow = styled.div`
  display: grid;
  grid-template-columns: 2fr 1fr 1fr;
  gap: ${({ theme }) => theme.spacing[3]};
  margin-bottom: ${({ theme }) => theme.spacing[3]};
  padding-top: ${({ theme }) => theme.spacing[3]};
  @media (max-width: ${({ theme }) => theme.breakpoints.md}) {
    grid-template-columns: 1fr;
  }
`;

const TrainingItem = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: ${({ theme }) => theme.spacing[2]};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  margin-bottom: ${({ theme }) => theme.spacing[1]};
  background: ${({ theme }) => theme.colors.neutral.background.light};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

const TrainingItemInfo = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const SmallButton = styled.button`
  padding: ${({ theme }) => theme.spacing[1]} ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  background: ${({ theme }) => theme.colors.neutral.background.light};
  cursor: pointer;
  color: ${({ $danger, theme }) => $danger ? theme.colors.status.error : theme.colors.neutral.text.primary};
  &:hover {
    background: ${({ theme }) => theme.colors.neutral.background.dark};
  }
`;

const ExpandedRow = styled.tr`
  td {
    padding: 0;
  }
`;

const PhasePreview = styled.div`
  padding: ${({ theme }) => theme.spacing[3]} ${({ theme }) => theme.spacing[4]};
  background: ${({ theme }) => theme.colors.neutral.background.main};
`;

const PhasePreviewItem = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[2]} 0;
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  &:last-child { border-bottom: none; }
`;

const PhasePreviewTitle = styled.span`
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  margin-bottom: ${({ theme }) => theme.spacing[1]};
  display: block;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

// ==================== EMPTY PHASE TEMPLATE ====================

const createEmptyPhase = (index) => ({
  name: `Week ${index + 1}`,
  offsetDays: index * 7,
  durationDays: 7,
  trainings: []
});

// ==================== MAIN COMPONENT ====================

function OnboardingTemplates({ user }) {
  const { t } = useTranslation('training');
  // Data state
  const [templates, setTemplates] = useState([]);
  const [roles, setRoles] = useState([]);
  const [trainings, setTrainings] = useState([]);

  // UI state
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [filterRole, setFilterRole] = useState('');
  const [expandedTemplate, setExpandedTemplate] = useState(null);

  // Modal state
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [formRoleId, setFormRoleId] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formPhases, setFormPhases] = useState([createEmptyPhase(0)]);
  const [expandedPhases, setExpandedPhases] = useState(new Set([0]));
  const [isSaving, setIsSaving] = useState(false);
  const deleteModal = useDeleteModal({
    onDelete: (template) => api.training.onboardingTemplates.delete(template._id),
    onSuccess: () => { setSuccess(t('onboardingTemplates.templateDeleted')); fetchTemplates(); },
    onError: (err) => setError(errorMessage(err, 'training:onboardingTemplates.failedToDelete'))
  });

  const { hasPermission } = useUserPermissions(user);
  const canManage = hasPermission('MANAGE_TRAINING');

  // Fetch templates
  const fetchTemplates = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = {};
      if (filterRole) params.roleId = filterRole;
      const response = await api.training.onboardingTemplates.getAll(params);
      setTemplates(response.data?.templates || []);
    } catch (err) {
      setError(errorMessage(err, 'training:onboardingTemplates.failedToLoadTemplates'));
    } finally {
      setIsLoading(false);
    }
  }, [filterRole]);

  // Fetch dropdown data
  const fetchDropdownData = useCallback(async () => {
    try {
      const [rolesRes, trainingsRes] = await Promise.all([
        api.rbac.roles.getAll({ isActive: 'true' }),
        api.training.getForDropdown()
      ]);
      setRoles(rolesRes.data?.roles || []);
      setTrainings(trainingsRes.data?.trainings || []);
    } catch (err) {
      setError(errorMessage(err, 'training:onboardingTemplates.failedToLoadRolesTrainings'));
    }
  }, []);

  useEffect(() => { fetchTemplates(); }, [fetchTemplates]);
  useEffect(() => { fetchDropdownData(); }, [fetchDropdownData]);
  useEffect(() => {
    if (success) {
      const timer = setTimeout(() => setSuccess(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [success]);

  // Form helpers
  const resetForm = () => {
    setEditingTemplate(null);
    setFormRoleId('');
    setFormDescription('');
    setFormPhases([createEmptyPhase(0)]);
    setExpandedPhases(new Set([0]));
  };

  const handleOpenCreate = () => {
    resetForm();
    setShowFormModal(true);
  };

  const handleOpenEdit = (template) => {
    setEditingTemplate(template);
    setFormRoleId(template.role?._id || '');
    setFormDescription(template.description || '');
    setFormPhases(template.phases?.map(p => ({
      name: p.name,
      offsetDays: p.offsetDays,
      durationDays: p.durationDays,
      trainings: p.trainings?.map(t => ({
        training: t.training?._id || t.training,
        isMandatory: t.isMandatory ?? true
      })) || []
    })) || [createEmptyPhase(0)]);
    setExpandedPhases(new Set([0]));
    setShowFormModal(true);
  };

  // Phase management
  const addPhase = () => {
    const newIndex = formPhases.length;
    setFormPhases([...formPhases, createEmptyPhase(newIndex)]);
    setExpandedPhases(prev => new Set([...prev, newIndex]));
  };

  const removePhase = (index) => {
    if (formPhases.length <= 1) return;
    setFormPhases(formPhases.filter((_, i) => i !== index));
  };

  const updatePhase = (index, field, value) => {
    setFormPhases(prev => prev.map((p, i) => i === index ? { ...p, [field]: value } : p));
  };

  const togglePhaseExpanded = (index) => {
    setExpandedPhases(prev => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  // Training management within phases
  const addTrainingToPhase = (phaseIndex, trainingId) => {
    if (!trainingId) return;
    setFormPhases(prev => {
      // Guard: don't add if already used in any phase
      const alreadyUsed = prev.some(p => p.trainings.some(t => t.training === trainingId));
      if (alreadyUsed) return prev;
      return prev.map((p, i) => {
        if (i !== phaseIndex) return p;
        return { ...p, trainings: [...p.trainings, { training: trainingId, isMandatory: true }] };
      });
    });
  };

  const removeTrainingFromPhase = (phaseIndex, trainingIndex) => {
    setFormPhases(prev => prev.map((p, i) => {
      if (i !== phaseIndex) return p;
      return { ...p, trainings: p.trainings.filter((_, ti) => ti !== trainingIndex) };
    }));
  };

  const getTrainingTitle = (trainingId) => {
    const t = trainings.find(tr => tr._id === trainingId);
    return t?.title || t('onboardingTemplates.unknownTraining');
  };

  // Save
  const handleSave = async () => {
    setIsSaving(true);
    setError(null);
    try {
      const payload = {
        roleId: formRoleId,
        description: formDescription,
        phases: formPhases.map((p, idx) => ({
          name: p.name,
          offsetDays: parseInt(p.offsetDays),
          durationDays: parseInt(p.durationDays),
          order: idx,
          trainings: p.trainings.map((t, tidx) => ({
            training: t.training,
            isMandatory: t.isMandatory,
            order: tidx
          }))
        }))
      };

      if (editingTemplate) {
        await api.training.onboardingTemplates.update(editingTemplate._id, payload);
        setSuccess(t('onboardingTemplates.templateUpdated'));
      } else {
        await api.training.onboardingTemplates.create(payload);
        setSuccess(t('onboardingTemplates.templateCreated'));
      }
      setShowFormModal(false);
      fetchTemplates();
    } catch (err) {
      setError(errorMessage(err, 'training:onboardingTemplates.failedToSaveTemplate'));
    } finally {
      setIsSaving(false);
    }
  };

  const isFormValid = formRoleId && formPhases.length > 0 &&
    formPhases.every(p => p.name && p.trainings.length > 0);

  // Stats
  const stats = {
    total: templates.length,
    active: templates.filter(t => !t.deletedAt).length,
    totalTrainings: templates.reduce((sum, t) =>
      sum + (t.phases?.reduce((ps, p) => ps + (p.trainings?.length || 0), 0) || 0), 0
    )
  };

  return (
    <>
      {error && <ErrorMessage>{error}</ErrorMessage>}
          {success && <SuccessMessage>{success}</SuccessMessage>}

          <StatsContainer>
            <StatCardComponent title={t('onboardingTemplates.templates')} value={stats.total} variant="blue" />
            <StatCardComponent title={t('onboardingTemplates.active')} value={stats.active} variant="green" />
            <StatCardComponent title={t('onboardingTemplates.totalTrainings')} value={stats.totalTrainings} variant="purple" />
          </StatsContainer>

          <CollapsibleFilterBar title={t('onboardingTemplates.filter')}>
            <FilterBar>
              <FilterGroup>
                <FilterLabel>{t('onboardingTemplates.role')}</FilterLabel>
                <FilterSelect value={filterRole} onChange={(e) => setFilterRole(e.target.value)}>
                  <option value="">{t('onboardingTemplates.allRoles')}</option>
                  {roles.map(r => (
                    <option key={r._id} value={r._id}>{r.name}</option>
                  ))}
                </FilterSelect>
              </FilterGroup>
            </FilterBar>
          </CollapsibleFilterBar>

          <ActionBar>
            <span style={{ fontWeight: 600 }}>
              {t('onboardingTemplates.templateCount', { count: templates.length })}
            </span>
            <div style={{ display: 'flex', gap: '8px' }}>
              <IconButton onClick={fetchTemplates} title={t('onboardingTemplates.refresh')}>
                <RefreshCw size={16} />
              </IconButton>
              {canManage && (
                <IconActionButton onClick={handleOpenCreate} title={t('onboardingTemplates.newTemplate')}>
                  <Plus size={16} />
                </IconActionButton>
              )}
            </div>
          </ActionBar>

          {isLoading ? (
            <LoadingContainer>{t('onboardingTemplates.loadingTemplates')}</LoadingContainer>
          ) : templates.length === 0 ? (
            <EmptyState
              title={t('onboardingTemplates.noOnboardingTemplates')}
              message={t('onboardingTemplates.createPhasedOnboardingPlansFor')}
            />
          ) : (
            <TableWrapper>
              <StyledTable>
                <thead>
                  <tr>
                    <StyledTh></StyledTh>
                    <StyledTh>{t('onboardingTemplates.role')}</StyledTh>
                    <StyledTh>{t('onboardingTemplates.phases')}</StyledTh>
                    <StyledTh>{t('onboardingTemplates.trainings')}</StyledTh>
                    <StyledTh>{t('onboardingTemplates.status')}</StyledTh>
                    {canManage && <StyledTh>{t('onboardingTemplates.actions')}</StyledTh>}
                  </tr>
                </thead>
                <tbody>
                  {templates.map((template) => {
                    const totalTrainings = template.phases?.reduce(
                      (sum, p) => sum + (p.trainings?.length || 0), 0
                    ) || 0;
                    const isExpanded = expandedTemplate === template._id;

                    return (
                      <React.Fragment key={template._id}>
                        <tr>
                          <StyledTd style={{ width: 30, cursor: 'pointer' }} onClick={() =>
                            setExpandedTemplate(isExpanded ? null : template._id)
                          }>
                            {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                          </StyledTd>
                          <StyledTd style={{ fontWeight: 500 }}>{template.role?.name || t('onboardingTemplates.unknown')}</StyledTd>
                          <StyledTd>{template.phases?.length || 0}</StyledTd>
                          <StyledTd>{totalTrainings}</StyledTd>
                          <StyledTd>
                            <Badge $variant={!template.deletedAt ? 'success' : 'warning'}>
                              {!template.deletedAt ? t('onboardingTemplates.active') : t('onboardingTemplates.inactive')}
                            </Badge>
                          </StyledTd>
                          {canManage && (
                            <StyledTd>
                              <IconButton onClick={() => handleOpenEdit(template)} title={t('onboardingTemplates.edit')}>
                                <Edit2 size={16} />
                              </IconButton>
                              <IconButton onClick={() => deleteModal.openDelete(template)} title={t('onboardingTemplates.delete')}>
                                <Trash2 size={16} />
                              </IconButton>
                            </StyledTd>
                          )}
                        </tr>
                        {isExpanded && (
                          <ExpandedRow>
                            <td colSpan={canManage ? 6 : 5}>
                              <PhasePreview>
                                {template.phases?.map((phase, pi) => (
                                  <div key={pi} style={{ marginBottom: '12px' }}>
                                    <PhasePreviewTitle>
                                      {t('onboardingTemplates.dayDay', { name: phase.name, offsetDays: phase.offsetDays, value: phase.offsetDays + phase.durationDays })}
                                    </PhasePreviewTitle>
                                    {phase.trainings?.map((t, ti) => (
                                      <PhasePreviewItem key={ti}>
                                        <GripVertical size={14} style={{ opacity: 0.3 }} />
                                        <span>{t.training?.title || i18n.t('training:onboardingTemplates.unknown')}</span>
                                        {t.training?.category && (
                                          <Badge $variant={getCategoryVariant(t.training.category)}>
                                            {t.training.category}
                                          </Badge>
                                        )}
                                        {t.isMandatory && (
                                          <Badge $variant="error">{i18n.t('training:onboardingTemplates.required')}</Badge>
                                        )}
                                      </PhasePreviewItem>
                                    ))}
                                  </div>
                                ))}
                              </PhasePreview>
                            </td>
                          </ExpandedRow>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </StyledTable>
            </TableWrapper>
          )}

          {/* Create/Edit Modal */}
          {showFormModal && (
            <ModalBackground onClick={() => setShowFormModal(false)}>
              <LargeModalContent onClick={(e) => e.stopPropagation()}>
                <ModalHeader>
                  <ModalTitle>{editingTemplate ? t('onboardingTemplates.editOnboardingTemplate') : t('onboardingTemplates.newOnboardingTemplate')}</ModalTitle>
                  <CloseButton onClick={() => setShowFormModal(false)}><X size={18} /></CloseButton>
                </ModalHeader>

                <FormGroup>
                  <FormLabel>{t('onboardingTemplates.role2')}</FormLabel>
                  <FormSelect
                    value={formRoleId}
                    onChange={(e) => setFormRoleId(e.target.value)}
                    disabled={!!editingTemplate}
                  >
                    <option value="">{t('onboardingTemplates.selectARole')}</option>
                    {roles
                      .filter(r => {
                        // When creating, exclude roles that already have an active template
                        if (editingTemplate) return true;
                        return !templates.some(t => t.role?._id === r._id && !t.deletedAt);
                      })
                      .map(r => (
                        <option key={r._id} value={r._id}>{r.name}</option>
                      ))
                    }
                  </FormSelect>
                </FormGroup>

                <FormGroup>
                  <FormLabel>{t('onboardingTemplates.description')}</FormLabel>
                  <FormTextarea
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    placeholder={t('onboardingTemplates.briefDescriptionOfThisOnboarding')}
                  />
                </FormGroup>

                <FormLabel style={{ marginBottom: '8px', fontWeight: 600 }}>
                  {t('onboardingTemplates.phases2', { count: formPhases.length })}
                </FormLabel>

                {formPhases.map((phase, pi) => (
                  <PhaseCard key={pi}>
                    <PhaseHeader {...pressable(() => togglePhaseExpanded(pi))}>
                      <PhaseTitle>
                        {expandedPhases.has(pi) ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                        {phase.name || t('onboardingTemplates.phase', { value: pi + 1 })}
                        <Badge $variant="neutral">{t('onboardingTemplates.trainingCount', { count: phase.trainings.length })}</Badge>
                      </PhaseTitle>
                      {formPhases.length > 1 && (
                        <SmallButton $danger onClick={(e) => { e.stopPropagation(); removePhase(pi); }}>
                          {t('onboardingTemplates.remove')}
                        </SmallButton>
                      )}
                    </PhaseHeader>

                    {expandedPhases.has(pi) && (
                      <PhaseBody>
                        <PhaseInputRow>
                          <FormGroup style={{ marginBottom: 0 }}>
                            <FormLabel>{t('onboardingTemplates.phaseName')}</FormLabel>
                            <FormInput
                              value={phase.name}
                              onChange={(e) => updatePhase(pi, 'name', e.target.value)}
                              placeholder={t('onboardingTemplates.eGWeek1Safety')}
                            />
                          </FormGroup>
                          <FormGroup style={{ marginBottom: 0 }}>
                            <FormLabel>{t('onboardingTemplates.startDay')}</FormLabel>
                            <FormInput
                              type="number"
                              min="0"
                              max="365"
                              value={phase.offsetDays}
                              onChange={(e) => updatePhase(pi, 'offsetDays', e.target.value)}
                            />
                          </FormGroup>
                          <FormGroup style={{ marginBottom: 0 }}>
                            <FormLabel>{t('onboardingTemplates.durationDays')}</FormLabel>
                            <FormInput
                              type="number"
                              min="1"
                              max="90"
                              value={phase.durationDays}
                              onChange={(e) => updatePhase(pi, 'durationDays', e.target.value)}
                            />
                          </FormGroup>
                        </PhaseInputRow>

                        <FormLabel style={{ marginTop: '12px' }}>{t('onboardingTemplates.trainings')}</FormLabel>
                        {phase.trainings.map((t, ti) => (
                          <TrainingItem key={ti}>
                            <TrainingItemInfo>
                              <span>{getTrainingTitle(t.training)}</span>
                            </TrainingItemInfo>
                            <SmallButton $danger onClick={() => removeTrainingFromPhase(pi, ti)}>
                              {i18n.t('training:onboardingTemplates.remove')}
                            </SmallButton>
                          </TrainingItem>
                        ))}

                        <FormSelect
                          value=""
                          onChange={(e) => addTrainingToPhase(pi, e.target.value)}
                          style={{ marginTop: '8px' }}
                        >
                          <option value="">{t('onboardingTemplates.addTraining')}</option>
                          {trainings
                            .filter(t => {
                              // Exclude trainings already used in ANY phase
                              return !formPhases.some(p =>
                                p.trainings.some(pt => pt.training === t._id)
                              );
                            })
                            .map(t => (
                              <option key={t._id} value={t._id}>{t.title} ({t.category})</option>
                            ))
                          }
                        </FormSelect>
                      </PhaseBody>
                    )}
                  </PhaseCard>
                ))}

                <Button $variant="dashed" onClick={addPhase} style={{ width: '100%', marginTop: '8px' }}>
                  <Plus size={16} /> {t('onboardingTemplates.addPhase')}
                </Button>

                <ModalActions>
                  <Button $variant="secondary" onClick={() => setShowFormModal(false)}>{t('onboardingTemplates.cancel')}</Button>
                  <Button onClick={handleSave} disabled={isSaving || !isFormValid}>
                    {isSaving ? t('onboardingTemplates.saving') : editingTemplate ? t('onboardingTemplates.update') : t('onboardingTemplates.create')}
                  </Button>
                </ModalActions>
              </LargeModalContent>
            </ModalBackground>
          )}

          {/* Delete Modal */}
          {deleteModal.isOpen && (
            <ConfirmationModal
              isOpen={deleteModal.isOpen}
              onClose={deleteModal.closeDelete}
              onConfirm={deleteModal.confirmDelete}
              title={t('onboardingTemplates.deleteTemplate')}
              message={deleteModal.deleteTarget?.role?.name ? t('onboardingTemplates.deleteFor', { role: deleteModal.deleteTarget.role.name }) : t('onboardingTemplates.deleteForThis')}
              confirmText={t('onboardingTemplates.delete')}
              confirmVariant="danger"
              isLoading={deleteModal.isDeleting}
            />
          )}
    </>
  );
}

OnboardingTemplates.propTypes = {
  user: PropTypes.object
};

export default OnboardingTemplates;
