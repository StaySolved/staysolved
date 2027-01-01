// client/src/components/app/AssetTree/components/AssetForm.js
// Modal form for creating and editing assets

import React, { useState, useEffect, useMemo } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { api } from '../../../../utils/apiClient';
import { useNotifications } from '../../../../hooks/useNotifications';
import { generateKey } from '../../../../utils/generateKey';
import { PURDUE_LEVEL_OPTIONS } from '../../../../utils/assetConstants';
import { typeGoesUnder } from '../shared/assetTreeUtils';
import { askedFields, valuesOf } from '../../../../utils/fields';
import {
  ModalBackground,
  ModalContent,
  ModalHeader,
  ModalTitle,
  CloseButton,
  Button,
  Input,
  Select,
  TextArea,
  FormGroup,
  InputLabel,
  LoadingSpinner,
  FormRow,
  HelperText,
  ModalFormActions,
  FormSection,
  FormSectionHeader,
  TranslatedNamesFields,
  AnswerInputs,
  useLabelsShown
} from '../../common';
import { errorMessage } from '../../../../i18n/errors';

// ==================== STYLED COMPONENTS ====================
const WideModalContent = styled(ModalContent)`
  max-width: 640px;
  width: 95%;
`;

const FormBody = styled.div`
  padding: ${({ theme }) => theme.spacing[4]};
  overflow-y: auto;
  max-height: 70vh;
`;



const ParentDisplay = styled.div`
  padding: ${({ theme }) => theme.spacing[2]} ${({ theme }) => theme.spacing[3]};
  background: ${({ theme }) => theme.colors.neutral.background.main};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;


const TagInput = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 6px;
  border: 1px solid ${({ theme }) => theme.colors.neutral.border};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  min-height: 40px;
  align-items: center;

  input {
    border: none;
    outline: none;
    flex: 1;
    min-width: 80px;
    font-size: ${({ theme }) => theme.typography.fontSizes.sm};
    background: transparent;
  }
`;

const TagChip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 10px;
  font-size: 12px;
  background: ${({ theme }) => theme.colors.neutral.background.main};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border};

  button {
    border: none;
    background: transparent;
    cursor: pointer;
    padding: 0;
    font-size: 14px;
    line-height: 1;
    color: ${({ theme }) => theme.colors.neutral.text.hint};

    &:hover {
      color: ${({ theme }) => theme.colors.status?.error || '#ef4444'};
    }
  }
`;

// ==================== COMPONENT ====================
function AssetForm({ isOpen, onClose, editingAsset, parentAsset, assetTypes, tree, onSuccess }) {
  const { t } = useTranslation('assets');
  const { showNotification } = useNotifications();
  const isEditing = !!editingAsset;

  // Form state
  const [formData, setFormData] = useState({
    name: '',
    // Names in other languages
    names: {},
    key: '',
    assetType: '',
    description: '',
    purdueLevel: '',
    securityZone: '',
    criticality: '',
    linkedPLCGateway: '',
    notes: '',
    tags: [],
    location: { building: '', floor: '', zone: '', coordinates: '' },
    // What it answers to its type's own fields: { [field key]: value }
    answers: {}
  });
  const [autoKey, setAutoKey] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState({});
  const [tagInput, setTagInput] = useState('');

  // Linked entity options
  const [plcGateways, setPlcGateways] = useState([]);

  // Load linked entity options
  useEffect(() => {
    const fetchOptions = async () => {
      try {
        // Try loading PLC gateways
        try {
          const gwRes = await api.plc.gateways.getForDropdown();
          setPlcGateways(gwRes.data?.data?.gateways || gwRes.data?.gateways || []);
        } catch {
          setPlcGateways([]);
        }
      } catch (err) {
        console.error('Failed to load linked entity options:', err);
      }
    };

    if (isOpen) fetchOptions();
  }, [isOpen]);

  // Initialize form for editing
  useEffect(() => {
    if (isEditing && editingAsset) {
      setFormData({
        name: editingAsset.name || '',
        names: editingAsset.names || {},
        key: editingAsset.key || '',
        assetType: editingAsset.assetType?._id || editingAsset.assetType || '',
        description: editingAsset.description || '',
        purdueLevel: editingAsset.purdueLevel != null ? String(editingAsset.purdueLevel) : '',
        securityZone: editingAsset.securityZone || '',
        criticality: editingAsset.criticality || '',
        linkedPLCGateway: editingAsset.linkedPLCGateway?._id || editingAsset.linkedPLCGateway || '',
        notes: editingAsset.notes || '',
        tags: editingAsset.tags || [],
        location: editingAsset.location || { building: '', floor: '', zone: '', coordinates: '' },
        answers: valuesOf(editingAsset.answers)
      });
      setAutoKey(false);
    } else {
      setFormData(prev => ({
        ...prev,
        name: '',
        names: {},
        key: '',
        description: '',
        purdueLevel: '',
        securityZone: '',
        criticality: '',
            notes: '',
        tags: [],
        answers: {}
      }));
      setAutoKey(true);
    }
  }, [isEditing, editingAsset]);

  // Auto-generate key from name
  useEffect(() => {
    if (autoKey && !isEditing && formData.name) {
      setFormData(prev => ({ ...prev, key: generateKey(prev.name) }));
    }
  }, [formData.name, autoKey, isEditing]);

  // Get the selected asset type details
  const selectedType = useMemo(() => {
    return assetTypes.find(t => t._id === formData.assetType);
  }, [assetTypes, formData.assetType]);

  // Field visibility helpers
  const fv = selectedType?.fieldVisibility || {};
  const showCriticality = fv.criticality !== false;
  // (Purdue level and security zone are labels: shown while security and records is on)
  const labelsShown = useLabelsShown();
  const showPurdueLevel = labelsShown && fv.purdueLevel !== false;
  const showSecurityZone = labelsShown && fv.securityZone !== false;
  const showLocation = fv.location !== false;
  const showClassification = showCriticality || showPurdueLevel || showSecurityZone;

  // Clear hidden field values when asset type changes
  useEffect(() => {
    if (!selectedType || isEditing) return;
    setFormData(prev => {
      const updates = {};
      if (selectedType.fieldVisibility?.criticality === false) updates.criticality = '';
      if (selectedType.fieldVisibility?.purdueLevel === false) updates.purdueLevel = '';
      if (selectedType.fieldVisibility?.securityZone === false) updates.securityZone = '';
      if (selectedType.fieldVisibility?.location === false) {
        updates.location = { building: '', floor: '', zone: '', coordinates: '' };
      }
      return Object.keys(updates).length > 0 ? { ...prev, ...updates } : prev;
    });
  }, [selectedType, isEditing]);

  // Filter allowed types based on parent
  const allowedTypes = useMemo(() => {
    const parentKey = parentAsset?.assetType?.key;
    if (!parentKey) return assetTypes;
    return assetTypes.filter(type => typeGoesUnder(parentKey, type.key, assetTypes));
  }, [assetTypes, parentAsset]);

  // ==================== HANDLERS ====================
  const handleChange = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: null }));
    }
  };

  const handleAnswerChange = (key, value) => {
    setFormData(prev => ({ ...prev, answers: { ...prev.answers, [key]: value } }));
  };

  const handleLocationChange = (field, value) => {
    setFormData(prev => ({
      ...prev,
      location: { ...prev.location, [field]: value }
    }));
  };

  const handleAddTag = (e) => {
    if (e.key === 'Enter' && tagInput.trim()) {
      e.preventDefault();
      const tag = tagInput.trim();
      if (!formData.tags.includes(tag)) {
        handleChange('tags', [...formData.tags, tag]);
      }
      setTagInput('');
    }
  };

  const handleRemoveTag = (tag) => {
    handleChange('tags', formData.tags.filter(t => t !== tag));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    // Validate
    const newErrors = {};
    if (!formData.name.trim()) newErrors.name = t('assetForm.nameIsRequired');
    if (!formData.key.trim()) newErrors.key = t('assetForm.keyIsRequired');
    if (!isEditing && !formData.assetType) newErrors.assetType = t('assetForm.assetTypeIsRequired');

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    try {
      setLoading(true);

      const payload = {
        name: formData.name.trim(),
        names: formData.names,
        key: formData.key.trim(),
        description: formData.description.trim(),
        purdueLevel: formData.purdueLevel !== '' ? parseInt(formData.purdueLevel) : null,
        securityZone: formData.securityZone.trim() || undefined,
        criticality: formData.criticality || null,
        linkedPLCGateway: formData.linkedPLCGateway || null,
        notes: formData.notes.trim() || undefined,
        tags: formData.tags,
        location: formData.location,
        // Only what this type asks today (the type may have been changed while filling the form)
        answers: Object.fromEntries(askedFields(selectedType?.fields).filter(field => field.key in formData.answers).map(field => [field.key, formData.answers[field.key]]))
      };

      if (isEditing) {
        await api.assetTree.update(editingAsset._id, payload);
        showNotification({ type: 'success', message: t('assetForm.updatedSuccessfully', { name: formData.name }) });
      } else {
        payload.assetType = formData.assetType;
        payload.parent = parentAsset?._id || null;
        await api.assetTree.create(payload);
        showNotification({ type: 'success', message: t('assetForm.createdSuccessfully', { name: formData.name }) });
      }

      onSuccess();
    } catch (error) {
      const message = errorMessage(error, 'assets:assetForm.failedToSaveAsset');
      if (message.includes('key') && message.includes('exists')) {
        setErrors({ key: t('assetForm.keyInUse') });
      } else {
        showNotification({ type: 'error', message });
      }
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <ModalBackground onClick={onClose}>
      <WideModalContent onClick={(e) => e.stopPropagation()}>
        <ModalHeader>
          <ModalTitle>{isEditing ? t('assetForm.editAsset') : t('assetForm.addAsset')}</ModalTitle>
          <CloseButton onClick={onClose}>&times;</CloseButton>
        </ModalHeader>

        <form onSubmit={handleSubmit}>
          <FormBody>
            {/* Parent display */}
            {parentAsset && !isEditing && (
              <FormSection>
                <FormGroup>
                  <InputLabel>{t('assetForm.parent')}</InputLabel>
                  <ParentDisplay>{parentAsset.name} ({parentAsset.assetType?.name || parentAsset.key})</ParentDisplay>
                </FormGroup>
              </FormSection>
            )}

            {/* Basic Info */}
            <FormSection>
              <FormSectionHeader>{t('assetForm.basicInformation')}</FormSectionHeader>
              <FormRow columns={2}>
                <FormGroup>
                  <InputLabel>{t('assetForm.name')}</InputLabel>
                  <Input
                    value={formData.name}
                    onChange={(e) => handleChange('name', e.target.value)}
                    placeholder={t('assetForm.eGLine1Main')}
                    maxLength={100}
                  />
                  {errors.name && <HelperText $variant="error">{errors.name}</HelperText>}
                </FormGroup>
              </FormRow>

              <TranslatedNamesFields
                value={formData.names}
                onChange={names => handleChange('names', names)}
                idPrefix="asset"
                disabled={loading}
              />

              {!isEditing && (
                <FormGroup>
                  <InputLabel>{t('assetForm.assetType')}</InputLabel>
                  <Select
                    value={formData.assetType}
                    onChange={(e) => handleChange('assetType', e.target.value)}
                  >
                    <option value="">{t('assetForm.selectAssetType')}</option>
                    {allowedTypes.map(type => (
                      <option key={type._id} value={type._id}>
                        {type.name} ({type.category})
                      </option>
                    ))}
                  </Select>
                  {errors.assetType && <HelperText $variant="error">{errors.assetType}</HelperText>}
                </FormGroup>
              )}

              <FormGroup>
                <InputLabel>{t('assetForm.description')}</InputLabel>
                <TextArea
                  value={formData.description}
                  onChange={(e) => handleChange('description', e.target.value)}
                  placeholder={t('assetForm.briefDescriptionOfThisAsset')}
                  rows={2}
                  maxLength={500}
                />
              </FormGroup>
            </FormSection>

            {/* Classification: only where this type has any of it */}
            {showClassification && (
            <FormSection>
              <FormSectionHeader>{t('assetForm.classification')}</FormSectionHeader>
              <FormRow columns={Math.max(1, (showCriticality ? 1 : 0) + (showPurdueLevel ? 1 : 0))}>
                {showCriticality && (
                  <FormGroup>
                    <InputLabel>{t('assetForm.criticality')}</InputLabel>
                    <Select value={formData.criticality} onChange={(e) => handleChange('criticality', e.target.value)}>
                      <option value="">{t('assetForm.notSet')}</option>
                      <option value="critical">{t('assetForm.critical')}</option>
                      <option value="high">{t('assetForm.high')}</option>
                      <option value="medium">{t('assetForm.medium')}</option>
                      <option value="low">{t('assetForm.low')}</option>
                    </Select>
                  </FormGroup>
                )}
                {showPurdueLevel && (
                  <FormGroup>
                    <InputLabel>{t('assetForm.purdueLevel')}</InputLabel>
                    <Select value={formData.purdueLevel} onChange={(e) => handleChange('purdueLevel', e.target.value)}>
                      <option value="">{selectedType?.defaultPurdueLevel != null ? `Default (L${selectedType.defaultPurdueLevel})` : t('assetForm.notSet')}</option>
                      {PURDUE_LEVEL_OPTIONS.map(o => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </Select>
                  </FormGroup>
                )}
              </FormRow>
              {showSecurityZone && (
                <FormGroup>
                  <InputLabel>{t('assetForm.securityZone')}</InputLabel>
                  <Input
                    value={formData.securityZone}
                    onChange={(e) => handleChange('securityZone', e.target.value)}
                    placeholder={t('assetForm.eGOtZone1')}
                    maxLength={50}
                  />
                </FormGroup>
              )}
            </FormSection>
            )}

            {/* The plant's own fields for this type */}
            {askedFields(selectedType?.fields).length > 0 && (
              <FormSection>
                <FormSectionHeader>{t('assetForm.technicalDetails', { name: selectedType.name })}</FormSectionHeader>
                <AnswerInputs fields={selectedType.fields} values={formData.answers} onChange={handleAnswerChange} />
              </FormSection>
            )}

            {/* Linked Entities */}
            {selectedType?.allowedLinks?.length > 0 && (
              <FormSection>
                <FormSectionHeader>{t('assetForm.linkedEntities')}</FormSectionHeader>
                {selectedType.allowedLinks.filter(link => link.linkType === 'plcGateway').map(link => (
                  <FormGroup key={link.linkType}>
                    <InputLabel htmlFor="asset-plc-gateway">
                      {t('assetForm.linkedPlcGateway')}
                      {link.required && ' *'}
                    </InputLabel>
                    <Select id="asset-plc-gateway" value={formData.linkedPLCGateway} onChange={(e) => handleChange('linkedPLCGateway', e.target.value)}>
                      <option value="">{t('assetForm.none')}</option>
                      {plcGateways.map(g => (
                        <option key={g._id} value={g._id}>{g.name}</option>
                      ))}
                    </Select>
                  </FormGroup>
                ))}
              </FormSection>
            )}

            {/* Location */}
            {showLocation && (
              <FormSection>
                <FormSectionHeader>{t('assetForm.location')}</FormSectionHeader>
                <FormRow columns={2}>
                  <FormGroup>
                    <InputLabel>{t('assetForm.building')}</InputLabel>
                    <Input
                      value={formData.location.building}
                      onChange={(e) => handleLocationChange('building', e.target.value)}
                      placeholder={t('assetForm.eGMainPlant')}
                    />
                  </FormGroup>
                  <FormGroup>
                    <InputLabel>{t('assetForm.floor')}</InputLabel>
                    <Input
                      value={formData.location.floor}
                      onChange={(e) => handleLocationChange('floor', e.target.value)}
                      placeholder={t('assetForm.eGGroundFloor')}
                    />
                  </FormGroup>
                  <FormGroup>
                    <InputLabel>{t('assetForm.zone')}</InputLabel>
                    <Input
                      value={formData.location.zone}
                      onChange={(e) => handleLocationChange('zone', e.target.value)}
                      placeholder={t('assetForm.eGAreaA')}
                    />
                  </FormGroup>
                  <FormGroup>
                    <InputLabel>{t('assetForm.coordinates')}</InputLabel>
                    <Input
                      value={formData.location.coordinates}
                      onChange={(e) => handleLocationChange('coordinates', e.target.value)}
                      placeholder={t('assetForm.eGRow3Bay')}
                    />
                  </FormGroup>
                </FormRow>
              </FormSection>
            )}

            {/* Tags & Notes */}
            <FormSection>
              <FormSectionHeader>{t('assetForm.additional')}</FormSectionHeader>
              <FormGroup>
                <InputLabel>{t('assetForm.tags')}</InputLabel>
                <TagInput>
                  {formData.tags.map(tag => (
                    <TagChip key={tag}>
                      {tag}
                      <button type="button" onClick={() => handleRemoveTag(tag)}>&times;</button>
                    </TagChip>
                  ))}
                  <input
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={handleAddTag}
                    placeholder={formData.tags.length === 0 ? t('assetForm.typeAndPressEnter') : ''}
                  />
                </TagInput>
              </FormGroup>
              <FormGroup>
                <InputLabel>{t('assetForm.notes')}</InputLabel>
                <TextArea
                  value={formData.notes}
                  onChange={(e) => handleChange('notes', e.target.value)}
                  placeholder={t('assetForm.anyAdditionalNotes')}
                  rows={3}
                  maxLength={1000}
                />
              </FormGroup>
            </FormSection>
          </FormBody>

          <ModalFormActions>
            <Button type="button" $variant="secondary" onClick={onClose} disabled={loading}>
              {t('assetForm.cancel')}
            </Button>
            <Button type="submit" $variant="primary" disabled={loading}>
              {loading ? <LoadingSpinner size={16} /> : (isEditing ? t('assetForm.saveChanges') : t('assetForm.createAsset'))}
            </Button>
          </ModalFormActions>
        </form>
      </WideModalContent>
    </ModalBackground>
  );
}

AssetForm.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  editingAsset: PropTypes.object,
  parentAsset: PropTypes.object,
  assetTypes: PropTypes.array.isRequired,
  tree: PropTypes.array,
  onSuccess: PropTypes.func.isRequired
};

export default AssetForm;
