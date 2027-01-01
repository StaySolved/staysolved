// components/Safety/IncidentForm/sections/TypeSpecificDetails.js 

import React, { useState } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { 
  Heart, Flame, Package, Trees, Lock, 
  Users, Shield, AlertTriangle
} from 'lucide-react';
import { 
  BODY_PARTS, 
  INJURY_TYPES, 
  HAZARD_TYPES,
  DAMAGE_EXTENT_OPTIONS
} from '../../../../app/config/safetyConstants';
import { mixins } from '../../../../../styles/app/theme';
import { INCIDENT_TYPES } from '../../../config/safetyConstants';
import { useIncidentTypes } from '../../../../../hooks/useIncidentTypes';
import {
  Accordion,
  AccordionItem,
  AccordionSubSection,
  AccordionSubSectionTitle,
  Input,
  TextArea,
  Select,
  InputLabel,
  ErrorMessage,
  LabelledGroup
} from '../../../common';

// The affected side's values (stored as written)
const SIDES = ['right', 'left', 'both'];

// Using common Accordion components

const CheckboxGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: ${({ theme }) => theme.spacing[2]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    grid-template-columns: 1fr;
  }
`;

const CheckboxLabel = styled.label`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  cursor: pointer;
  padding: ${({ theme }) => theme.spacing[1]};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  transition: background-color ${({ theme }) => theme.transitions.base};
  
  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background.main};
  }
`;

const RadioGrid = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[4]};
  flex-wrap: wrap;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: column;
    gap: ${({ theme }) => theme.spacing[2]};
  }
`;

const InputGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: ${({ theme }) => theme.spacing[4]};

  @media (max-width: ${({ theme }) => theme.breakpoints.md}) {
    grid-template-columns: 1fr;
    gap: ${({ theme }) => theme.spacing[3]};
  }
`;

const FormField = styled(LabelledGroup)`
  margin-bottom: ${({ theme }) => theme.spacing[3]};
`;

const Label = styled(InputLabel)`
  display: block;
  margin-bottom: ${({ theme }) => theme.spacing[1]};
`;

// Using common Input, TextArea, Select, and ErrorMessage components

// Container for all incident type details with proper spacing
const IncidentTypeDetailsContainer = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[4]};
`;

// Wrapper for each incident type's details to ensure consistent spacing
const IncidentTypeSection = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[3]};
`;

// Using common AccordionItem component

function PropertyDamageDetails({ data, errors, onUpdate, disabled }) {
  const { t } = useTranslation('safety');
  const [openSections, setOpenSections] = useState({
    damage: false,
    impact: false
  });

  const toggleSection = (section) => {
    setOpenSections(prev => ({
      ...prev,
      [section]: !prev[section]
    }));
  };

  return (
    <div>
      {/* Damage Information Accordion */}
      <AccordionItem
        title={t('typeSpecificDetails.damageInformation')}
        icon={Package}
        variant="damage"
        isOpen={openSections.damage}
        onToggle={() => toggleSection('damage')}
      >
        <FormField>
          <Label>{t('typeSpecificDetails.equipmentInvolved')}</Label>
          <TextArea
            value={data.equipmentInvolved}
            onChange={(e) => onUpdate('damageDetails', 'equipmentInvolved', e.target.value)}
            placeholder={t('typeSpecificDetails.describeEquipmentOrPropertyThat')}
            disabled={disabled}
            rows={3}
          />
          {errors['damageDetails.equipmentInvolved'] && (
            <ErrorMessage>{errors['damageDetails.equipmentInvolved']}</ErrorMessage>
          )}
        </FormField>
        
        <FormField>
          <Label>{t('typeSpecificDetails.damageExtent')}</Label>
          <Select
            value={data.damageExtent || ''}
            onChange={(e) => onUpdate('damageDetails', 'damageExtent', e.target.value)}
            disabled={disabled}
          >
            <option value="">{t('typeSpecificDetails.selectDamageExtent')}</option>
            {DAMAGE_EXTENT_OPTIONS.map(option => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </Select>
        </FormField>
      </AccordionItem>

      {/* Production Impact Accordion */}
      <AccordionItem
        title={t('typeSpecificDetails.productionImpact')}
        icon={AlertTriangle}
        variant="damage"
        isOpen={openSections.impact}
        onToggle={() => toggleSection('impact')}
      >
        <FormField>
          <Label>{t('typeSpecificDetails.productionImpact')}</Label>
          <TextArea
            value={data.productionImpact}
            onChange={(e) => onUpdate('damageDetails', 'productionImpact', e.target.value)}
            placeholder={t('typeSpecificDetails.describeHowThisAffectedProduction')}
            disabled={disabled}
            rows={3}
          />
        </FormField>
      </AccordionItem>
    </div>
  );
}

PropertyDamageDetails.propTypes = {
  data: PropTypes.shape({
    equipmentInvolved: PropTypes.string,
    damageExtent: PropTypes.string,
    productionImpact: PropTypes.string
  }).isRequired,
  // Messages by field (nested: errors.<details>.<field>)
  errors: PropTypes.object.isRequired,
  onUpdate: PropTypes.func.isRequired,
  disabled: PropTypes.bool
};

function EnvironmentalDetails({ data, errors, onUpdate, disabled }) {
  const { t } = useTranslation('safety');
  const [openSections, setOpenSections] = useState({
    spill: false,
    response: false
  });

  const toggleSection = (section) => {
    setOpenSections(prev => ({
      ...prev,
      [section]: !prev[section]
    }));
  };

  return (
    <div>
      {/* Spill Information Accordion */}
      <AccordionItem
        title={t('typeSpecificDetails.spillInformation')}
        icon={Trees}
        variant="environmental"
        isOpen={openSections.spill}
        onToggle={() => toggleSection('spill')}
      >
        <InputGrid>
          <FormField>
            <Label>{t('typeSpecificDetails.materialInvolved')}</Label>
            <Input
              type="text"
              value={data.materialInvolved}
              onChange={(e) => onUpdate('environmentalDetails', 'materialInvolved', e.target.value)}
              placeholder={t('typeSpecificDetails.typeOfMaterialSpilled')}
              disabled={disabled}
            />
            {errors['environmentalDetails.materialInvolved'] && (
              <ErrorMessage>{errors['environmentalDetails.materialInvolved']}</ErrorMessage>
            )}
          </FormField>
          
          <FormField>
            <Label>{t('typeSpecificDetails.quantityEstimate')}</Label>
            <Input
              type="text"
              value={data.quantityEstimate}
              onChange={(e) => onUpdate('environmentalDetails', 'quantityEstimate', e.target.value)}
              placeholder={t('typeSpecificDetails.estimatedQuantitySpilled')}
              disabled={disabled}
            />
          </FormField>
        </InputGrid>
      </AccordionItem>

      {/* Response Actions Accordion */}
      <AccordionItem
        title={t('typeSpecificDetails.responseActions')}
        icon={Shield}
        variant="environmental"
        isOpen={openSections.response}
        onToggle={() => toggleSection('response')}
      >
        <FormField>
          <Label>{t('typeSpecificDetails.containmentActions')}</Label>
          <TextArea
            value={data.containmentActions}
            onChange={(e) => onUpdate('environmentalDetails', 'containmentActions', e.target.value)}
            placeholder={t('typeSpecificDetails.describeContainmentAndCleanupActions')}
            disabled={disabled}
            rows={3}
          />
        </FormField>
        
        <div>
          <CheckboxLabel>
            <input
              type="checkbox"
              checked={data.spillContained}
              onChange={(e) => onUpdate('environmentalDetails', 'spillContained', e.target.checked)}
              disabled={disabled}
            />
            <span>{t('typeSpecificDetails.spillWasSuccessfullyContained')}</span>
          </CheckboxLabel>
          
          <CheckboxLabel>
            <input
              type="checkbox"
              checked={data.evacuationRequired}
              onChange={(e) => onUpdate('environmentalDetails', 'evacuationRequired', e.target.checked)}
              disabled={disabled}
            />
            <span>{t('typeSpecificDetails.areaEvacuationWasRequired')}</span>
          </CheckboxLabel>
          

        </div>
      </AccordionItem>


    </div>
  );
}

EnvironmentalDetails.propTypes = {
  data: PropTypes.shape({
    materialInvolved: PropTypes.string,
    quantityEstimate: PropTypes.string,
    containmentActions: PropTypes.string,
    spillContained: PropTypes.bool,
    evacuationRequired: PropTypes.bool
  }).isRequired,
  // Messages by field (nested: errors.<details>.<field>)
  errors: PropTypes.object.isRequired,
  onUpdate: PropTypes.func.isRequired,
  disabled: PropTypes.bool
};

function SecurityDetails({ data, errors, onUpdate, disabled }) {
  const { t } = useTranslation('safety');
  const [openSections, setOpenSections] = useState({
    incident: false,
    response: false
  });

  const toggleSection = (section) => {
    setOpenSections(prev => ({
      ...prev,
      [section]: !prev[section]
    }));
  };

  return (
    <div>
      {/* Incident Information Accordion */}
      <AccordionItem
        title={t('typeSpecificDetails.securityIncidentInformation')}
        icon={Lock}
        variant="security"
        isOpen={openSections.incident}
        onToggle={() => toggleSection('incident')}
      >
        <FormField>
          <Label>{t('typeSpecificDetails.incidentType')}</Label>
          <Select
            value={data.incidentType || ''}
            onChange={(e) => onUpdate('securityDetails', 'incidentType', e.target.value)}
            disabled={disabled}
          >
            <option value="">{t('typeSpecificDetails.selectIncidentType')}</option>
            <option value="unauthorized_access">{t('typeSpecificDetails.unauthorizedAccess')}</option>
            <option value="theft">{t('typeSpecificDetails.theft')}</option>
            <option value="vandalism">{t('typeSpecificDetails.vandalism')}</option>
            <option value="workplace_violence">{t('typeSpecificDetails.workplaceViolence')}</option>
            <option value="other">{t('typeSpecificDetails.other')}</option>
          </Select>
          {errors['securityDetails.incidentType'] && (
            <ErrorMessage>{errors['securityDetails.incidentType']}</ErrorMessage>
          )}
        </FormField>
      </AccordionItem>

      {/* Response Information Accordion */}
      <AccordionItem
        title={t('typeSpecificDetails.responseInformation')}
        icon={Shield}
        variant="security"
        isOpen={openSections.response}
        onToggle={() => toggleSection('response')}
      >
        <div>
          <CheckboxLabel>
            <input
              type="checkbox"
              checked={data.evacuationRequired}
              onChange={(e) => onUpdate('securityDetails', 'evacuationRequired', e.target.checked)}
              disabled={disabled}
            />
            <span>{t('typeSpecificDetails.areaEvacuationWasRequired')}</span>
          </CheckboxLabel>
          

        </div>
      </AccordionItem>
    </div>
  );
}

// Sub-components for each incident type
SecurityDetails.propTypes = {
  data: PropTypes.shape({
    incidentType: PropTypes.string,
    evacuationRequired: PropTypes.bool
  }).isRequired,
  // Messages by field (nested: errors.<details>.<field>)
  errors: PropTypes.object.isRequired,
  onUpdate: PropTypes.func.isRequired,
  disabled: PropTypes.bool
};

function InjuryDetails({ data, errors, onUpdate, onToggle, disabled }) {
  const { t } = useTranslation('safety');
  const [openSections, setOpenSections] = useState({
    bodyParts: false,
    injuryTypes: false,
    treatment: false,
    // Body Parts sub-sections
    bodyParts_HEAD_NECK: false,
    bodyParts_TORSO: false,
    bodyParts_ARMS_HANDS: false,
    bodyParts_LEGS_FEET: false,
    bodyParts_OTHER: false,
    // Injury Types sub-sections
    injuryTypes_CUTS_WOUNDS: false,
    injuryTypes_BURNS: false,
    injuryTypes_FRACTURES_BREAKS: false,
    injuryTypes_SOFT_TISSUE: false,
    injuryTypes_OTHER_INJURIES: false
  });

  const toggleSection = (section) => {
    setOpenSections(prev => ({
      ...prev,
      [section]: !prev[section]
    }));
  };

  return (
    <div>
      {/* Body Parts Accordion */}
      <AccordionItem
        title={data.bodyParts.length > 0 ? t('typeSpecificDetails.bodyPartsSelected', { count: data.bodyParts.length }) : t('typeSpecificDetails.bodyPartsRequired')}
        icon={Users}
        variant="injury"
        isOpen={openSections.bodyParts}
        onToggle={() => toggleSection('bodyParts')}
      >
        {Object.entries(BODY_PARTS).map(([group, parts]) => {
          const groupSelections = parts.filter(part => data.bodyParts.includes(part));
          return (
            <AccordionItem
              key={group}
              title={`${group.replace(/_/g, ' ')} ${groupSelections.length > 0 ? `(${groupSelections.length})` : ''}`}
              icon={Users}
              variant="injury"
              isOpen={openSections[`bodyParts_${group}`] || false}
              onToggle={() => toggleSection(`bodyParts_${group}`)}
            >
              <CheckboxGrid>
                {parts.map(part => (
                  <CheckboxLabel key={part}>
                    <input
                      type="checkbox"
                      checked={data.bodyParts.includes(part)}
                      onChange={() => onToggle('injuryDetails', 'bodyParts', part)}
                      disabled={disabled}
                    />
                    <span>{part.replace(/_/g, ' ')}</span>
                  </CheckboxLabel>
                ))}
              </CheckboxGrid>
            </AccordionItem>
          );
        })}
        {errors['injuryDetails.bodyParts'] && (
          <ErrorMessage>{errors['injuryDetails.bodyParts']}</ErrorMessage>
        )}
      </AccordionItem>

      {/* Affected Side */}
      <FormField>
        <Label>{t('typeSpecificDetails.affectedSide')}</Label>
        <RadioGrid>
          {SIDES.map(option => ({ value: option, label: t(`typeSpecificDetails.side.${option}`) })).map(option => (
            <CheckboxLabel key={option.value}>
              <input
                type="radio"
                name="injurySide"
                value={option.value}
                checked={data.injurySide === option.value}
                onChange={(e) => onUpdate('injuryDetails', 'injurySide', e.target.value)}
                disabled={disabled}
              />
              <span>{option.label}</span>
            </CheckboxLabel>
          ))}
        </RadioGrid>
      </FormField>

      {/* Injury Types Accordion */}
      <AccordionItem
        title={data.injuryTypes.length > 0 ? t('typeSpecificDetails.injuryTypesSelected', { count: data.injuryTypes.length }) : t('typeSpecificDetails.injuryTypesRequired')}
        icon={Heart}
        variant="injury"
        isOpen={openSections.injuryTypes}
        onToggle={() => toggleSection('injuryTypes')}
      >
        {Object.entries(INJURY_TYPES).map(([group, types]) => {
          const groupSelections = types.filter(type => data.injuryTypes.includes(type));
          return (
            <AccordionItem
              key={group}
              title={`${group.replace(/_/g, ' ')} ${groupSelections.length > 0 ? `(${groupSelections.length})` : ''}`}
              icon={Heart}
              variant="injury"
              isOpen={openSections[`injuryTypes_${group}`] || false}
              onToggle={() => toggleSection(`injuryTypes_${group}`)}
            >
              <CheckboxGrid>
                {types.map(type => (
                  <CheckboxLabel key={type}>
                    <input
                      type="checkbox"
                      checked={data.injuryTypes.includes(type)}
                      onChange={() => onToggle('injuryDetails', 'injuryTypes', type)}
                      disabled={disabled}
                    />
                    <span>{type.replace(/_/g, ' ')}</span>
                  </CheckboxLabel>
                ))}
              </CheckboxGrid>
            </AccordionItem>
          );
        })}
        {errors['injuryDetails.injuryTypes'] && (
          <ErrorMessage>{errors['injuryDetails.injuryTypes']}</ErrorMessage>
        )}
      </AccordionItem>

      {/* Treatment and Medical Info Accordion */}
      <AccordionItem
        title={t('typeSpecificDetails.treatmentMedicalInformation')}
        icon={Shield}
        variant="injury"
        isOpen={openSections.treatment}
        onToggle={() => toggleSection('treatment')}
      >
        <InputGrid>
          <FormField>
            <Label>{t('typeSpecificDetails.treatmentProvided')}</Label>
            <TextArea
              value={data.treatmentProvided}
              onChange={(e) => onUpdate('injuryDetails', 'treatmentProvided', e.target.value)}
              placeholder={t('typeSpecificDetails.describeAnyTreatmentProvided')}
              disabled={disabled}
            />
          </FormField>
          

        </InputGrid>

        <div>
          <CheckboxLabel>
            <input
              type="checkbox"
              checked={data.medicalTreatment}
              onChange={(e) => onUpdate('injuryDetails', 'medicalTreatment', e.target.checked)}
              disabled={disabled}
            />
            <span>{t('typeSpecificDetails.additionalMedicalTreatmentWasOffered')}</span>
          </CheckboxLabel>
          
          {data.medicalTreatment && (
            <div style={{ marginLeft: '24px', marginTop: '8px' }}>
              <CheckboxLabel>
                <input
                  type="checkbox"
                  checked={data.medicalTreatmentRefused}
                  onChange={(e) => onUpdate('injuryDetails', 'medicalTreatmentRefused', e.target.checked)}
                  disabled={disabled}
                />
                <span>{t('typeSpecificDetails.medicalTreatmentWasRefused')}</span>
              </CheckboxLabel>
            </div>
          )}
          

        </div>
      </AccordionItem>
    </div>
  );
}

InjuryDetails.propTypes = {
  data: PropTypes.shape({
    bodyParts: PropTypes.arrayOf(PropTypes.string).isRequired,
    injurySide: PropTypes.string,
    injuryTypes: PropTypes.arrayOf(PropTypes.string).isRequired,
    treatmentProvided: PropTypes.string,
    medicalTreatment: PropTypes.bool,
    medicalTreatmentRefused: PropTypes.bool
  }).isRequired,
  // Messages by field (nested: errors.<details>.<field>)
  errors: PropTypes.object.isRequired,
  onUpdate: PropTypes.func.isRequired,
  disabled: PropTypes.bool,
  // Adds or takes away one entry of a list (body parts, kinds of injury)
  onToggle: PropTypes.func.isRequired
};

function FireDetails({ data, errors, onUpdate, disabled }) {
  const { t } = useTranslation('safety');
  const [openSections, setOpenSections] = useState({
    fireInfo: false,
    extinguisher: false,
    emergency: false
  });

  const toggleSection = (section) => {
    setOpenSections(prev => ({
      ...prev,
      [section]: !prev[section]
    }));
  };

  return (
    <div>
      {/* Fire Information Accordion */}
      <AccordionItem
        title={t('typeSpecificDetails.fireInformation')}
        icon={Flame}
        variant="fire"
        isOpen={openSections.fireInfo}
        onToggle={() => toggleSection('fireInfo')}
      >
        <FormField>
          <Label>{t('typeSpecificDetails.whatWasBurning')}</Label>
          <Input
            type="text"
            value={data.materialBurning}
            onChange={(e) => onUpdate('fireDetails', 'materialBurning', e.target.value)}
            placeholder={t('typeSpecificDetails.describeWhatWasOnFire')}
            disabled={disabled}
          />
        </FormField>
        
        <FormField>
          <Label>{t('typeSpecificDetails.fireSize')}</Label>
          <Select
            value={data.fireSize}
            onChange={(e) => onUpdate('fireDetails', 'fireSize', e.target.value)}
            disabled={disabled}
          >
            <option value="small">{t('typeSpecificDetails.smallContainedToObjectOf')}</option>
            <option value="medium">{t('typeSpecificDetails.mediumContainedToRoomOf')}</option>
            <option value="large">{t('typeSpecificDetails.largeBeyondRoomOfOrigin')}</option>
          </Select>
        </FormField>
      </AccordionItem>

      {/* Fire Extinguisher Accordion */}
      <AccordionItem
        title={t(data.extinguisherUsed ? 'typeSpecificDetails.extinguisherUsed' : 'typeSpecificDetails.extinguisher')}
        icon={Shield}
        variant="fire"
        isOpen={openSections.extinguisher}
        onToggle={() => toggleSection('extinguisher')}
      >
        <FormField>
          <CheckboxLabel>
            <input
              type="checkbox"
              checked={data.extinguisherUsed}
              onChange={(e) => onUpdate('fireDetails', 'extinguisherUsed', e.target.checked)}
              disabled={disabled}
            />
            <span>{t('typeSpecificDetails.fireExtinguisherWasUsed')}</span>
          </CheckboxLabel>
        </FormField>
        
        {data.extinguisherUsed && (
          <FormField>
            <Label>{t('typeSpecificDetails.extinguisherLocation')}</Label>
            <Input
              type="text"
              value={data.extinguisherLocation}
              onChange={(e) => onUpdate('fireDetails', 'extinguisherLocation', e.target.value)}
              placeholder={t('typeSpecificDetails.whereWasTheExtinguisherLocated')}
              disabled={disabled}
            />
          </FormField>
        )}
      </AccordionItem>

      {/* Emergency Response Accordion */}
      <AccordionItem
        title={t('typeSpecificDetails.emergencyResponse')}
        icon={Package}
        variant="fire"
        isOpen={openSections.emergency}
        onToggle={() => toggleSection('emergency')}
      >
        <div>
          <CheckboxLabel>
            <input
              type="checkbox"
              checked={data.evacuationRequired}
              onChange={(e) => onUpdate('fireDetails', 'evacuationRequired', e.target.checked)}
              disabled={disabled}
            />
            <span>{t('typeSpecificDetails.evacuationWasRequired')}</span>
          </CheckboxLabel>
          
          <CheckboxLabel>
            <input
              type="checkbox"
              checked={data.fireControlled}
              onChange={(e) => onUpdate('fireDetails', 'fireControlled', e.target.checked)}
              disabled={disabled}
            />
            <span>{t('typeSpecificDetails.fireWasControlledWithoutExternal')}</span>
          </CheckboxLabel>
          

        </div>
      </AccordionItem>
    </div>
  );
}

FireDetails.propTypes = {
  data: PropTypes.shape({
    materialBurning: PropTypes.string,
    fireSize: PropTypes.string,
    extinguisherUsed: PropTypes.bool,
    extinguisherLocation: PropTypes.string,
    fireControlled: PropTypes.bool,
    evacuationRequired: PropTypes.bool
  }).isRequired,
  // Messages by field (nested: errors.<details>.<field>)
  errors: PropTypes.object.isRequired,
  onUpdate: PropTypes.func.isRequired,
  disabled: PropTypes.bool
};

function HazardDetails({ data, errors, onUpdate, disabled }) {
  const { t } = useTranslation('safety');
  const [openSections, setOpenSections] = useState({
    hazardType: false
  });

  const toggleSection = (section) => {
    setOpenSections(prev => ({
      ...prev,
      [section]: !prev[section]
    }));
  };

  return (
    <div>
      {/* Hazard Type Selection Accordion */}
      <AccordionItem
        title={data.hazardType ? t('typeSpecificDetails.hazardTypeChosen', { type: HAZARD_TYPES[Object.keys(HAZARD_TYPES).find(category => 
          HAZARD_TYPES[category].some(h => h.value === data.hazardType)
        )]?.find(h => h.value === data.hazardType)?.label || t('typeSpecificDetails.selected') }) : t('typeSpecificDetails.hazardTypeRequired')}
        icon={AlertTriangle}
        variant="hazard"
        isOpen={openSections.hazardType}
        onToggle={() => toggleSection('hazardType')}
      >
        {Object.entries(HAZARD_TYPES).map(([category, hazards]) => (
          <AccordionSubSection key={category}>
            <AccordionSubSectionTitle>{category}</AccordionSubSectionTitle>
            <CheckboxGrid>
              {hazards.map(hazard => (
                <CheckboxLabel key={hazard.value}>
                  <input
                    type="radio"
                    name="hazardType"
                    value={hazard.value}
                    checked={data.hazardType === hazard.value}
                    onChange={(e) => onUpdate('hazardDetails', 'hazardType', e.target.value)}
                    disabled={disabled}
                  />
                  <span>{hazard.label}</span>
                </CheckboxLabel>
              ))}
            </CheckboxGrid>
          </AccordionSubSection>
        ))}
        {errors['hazardDetails.hazardType'] && (
          <ErrorMessage>{errors['hazardDetails.hazardType']}</ErrorMessage>
        )}
      </AccordionItem>
    </div>
  );
}

// Main component
HazardDetails.propTypes = {
  data: PropTypes.shape({
    hazardType: PropTypes.string
  }).isRequired,
  // Messages by field (nested: errors.<details>.<field>)
  errors: PropTypes.object.isRequired,
  onUpdate: PropTypes.func.isRequired,
  disabled: PropTypes.bool
};

export function TypeSpecificDetails({ 
  incidentTypes, 
  injuryDetails,
  fireDetails,
  damageDetails,
  environmentalDetails,
  securityDetails,
  hazardDetails,
  errors, 
  onUpdateNested, 
  onToggleArray, 
  disabled 
}) {
  // What the picked kinds count as decides the questions (a plant's own kind counts as one of the seven)
  const means = useIncidentTypes().meanings(incidentTypes);
  // A near miss alone has no extra questions: no empty box
  if (!means.some(type => INCIDENT_TYPES[type]?.detailsKey)) return null;

  return (
    <Accordion>
      <IncidentTypeDetailsContainer>
        {means.includes('injury') && (
          <IncidentTypeSection>
            <InjuryDetails 
              data={injuryDetails}
              errors={errors}
              onUpdate={onUpdateNested}
              onToggle={onToggleArray}
              disabled={disabled}
            />
          </IncidentTypeSection>
        )}
        
        {means.includes('fire') && (
          <IncidentTypeSection>
            <FireDetails
              data={fireDetails}
              errors={errors}
              onUpdate={onUpdateNested}
              disabled={disabled}
            />
          </IncidentTypeSection>
        )}
        
        {means.includes('property_damage') && (
          <IncidentTypeSection>
            <PropertyDamageDetails
              data={damageDetails}
              errors={errors}
              onUpdate={onUpdateNested}
              disabled={disabled}
            />
          </IncidentTypeSection>
        )}
        
        {means.includes('environmental') && (
          <IncidentTypeSection>
            <EnvironmentalDetails
              data={environmentalDetails}
              errors={errors}
              onUpdate={onUpdateNested}
              disabled={disabled}
            />
          </IncidentTypeSection>
        )}
        
        {means.includes('security') && (
          <IncidentTypeSection>
            <SecurityDetails
              data={securityDetails}
              errors={errors}
              onUpdate={onUpdateNested}
              disabled={disabled}
            />
          </IncidentTypeSection>
        )}
        
        {means.includes('hazard') && (
          <IncidentTypeSection>
            <HazardDetails
              data={hazardDetails}
              errors={errors}
              onUpdate={onUpdateNested}
              disabled={disabled}
            />
          </IncidentTypeSection>
        )}
      </IncidentTypeDetailsContainer>
    </Accordion>
  );
}

TypeSpecificDetails.propTypes = {
  // Keys of the picked kinds of incident
  incidentTypes: PropTypes.arrayOf(PropTypes.string).isRequired,
  // Each kind's own answers (shaped by the sections above)
  injuryDetails: PropTypes.object,
  fireDetails: PropTypes.object,
  damageDetails: PropTypes.object,
  environmentalDetails: PropTypes.object,
  securityDetails: PropTypes.object,
  hazardDetails: PropTypes.object,
  errors: PropTypes.object.isRequired,
  onUpdateNested: PropTypes.func.isRequired,
  onToggleArray: PropTypes.func.isRequired,
  disabled: PropTypes.bool
};
