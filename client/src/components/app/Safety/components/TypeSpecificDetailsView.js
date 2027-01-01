// client/src/components/app/Safety/components/TypeSpecificDetailsView.js
// Incident details > Overview: the details asked for each incident type (injury, fire,
// property damage, environmental, security). Each type is a list of fields below.

// 1. React and React hooks
import React from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import { useTheme } from 'styled-components';
import { useTranslation } from 'react-i18next';

// 4. Icons
import { Heart, Flame, Package, Trees, Lock, AlertTriangle } from 'lucide-react';

// 10. Local constants/config
import { DAMAGE_EXTENT_OPTIONS } from '../../config/safetyConstants';
import {
  DetailCard, DetailTitle, Subheading, Stack, Columns, Panel, Chips, Chip,
  InfoLabel, InfoValue, InlineField
} from './detailStyles';
import i18n from '../../../../i18n';

const titleCase = value => (value ? value.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()) : i18n.t('safety:typeSpecificDetailsView.notSpecified'));
const yesNo = value => (value ? i18n.t('safety:typeSpecificDetailsView.yes') : i18n.t('safety:typeSpecificDetailsView.no'));
const isSet = value => value !== undefined && value !== null && value !== '';

/**
 * Field kinds: 'text' (label above value), 'chips' (a list as chips), 'inline'
 * (label: value on one line, two per row).
 */
const TYPES = [
  {
    type: 'injury', key: 'injuryDetails', get title() { return i18n.t('safety:typeSpecificDetailsView.injuryDetails'); }, icon: Heart, color: theme => theme.colors.status.error,
    fields: d => [
      ['chips', i18n.t('safety:typeSpecificDetailsView.affectedBodyParts'), d.bodyParts?.map(part => `${titleCase(part)}${d.injurySide && d.injurySide !== 'both' ? ` (${d.injurySide})` : ''}`)],
      ['chips', i18n.t('safety:typeSpecificDetailsView.typeOfInjuries'), d.injuryTypes?.map(titleCase)],
      ['text', i18n.t('safety:typeSpecificDetailsView.treatmentProvided'), d.treatmentProvided],
      ['inline', i18n.t('safety:typeSpecificDetailsView.medicalTreatment'), d.medicalTreatment ? (d.medicalTreatmentRefused ? i18n.t('safety:typeSpecificDetailsView.offeredButRefused') : i18n.t('safety:typeSpecificDetailsView.provided')) : undefined]
    ]
  },
  {
    type: 'fire', key: 'fireDetails', get title() { return i18n.t('safety:typeSpecificDetailsView.fireDetails'); }, icon: Flame, color: theme => theme.colors.secondary.main,
    fields: d => [
      ['text', i18n.t('safety:typeSpecificDetailsView.whatWasBurning'), d.materialBurning],
      ['inline', i18n.t('safety:typeSpecificDetailsView.fireSize'), titleCase(d.fireSize)],
      ['inline', i18n.t('safety:typeSpecificDetailsView.fireControlled'), yesNo(d.fireControlled)],
      ['inline', i18n.t('safety:typeSpecificDetailsView.evacuationRequired'), yesNo(d.evacuationRequired)],
      ['inline', i18n.t('safety:typeSpecificDetailsView.fireExtinguisherUsed'), d.extinguisherUsed ? (d.extinguisherLocation || i18n.t('safety:typeSpecificDetailsView.yes')) : undefined]
    ]
  },
  {
    type: 'property_damage', key: 'damageDetails', get title() { return i18n.t('safety:typeSpecificDetailsView.propertyDamageDetails'); }, icon: Package, color: theme => theme.colors.status.warning,
    fields: d => [
      ['text', i18n.t('safety:typeSpecificDetailsView.equipmentInvolved'), d.equipmentInvolved || d.equipmentAffected],
      ['text', i18n.t('safety:typeSpecificDetailsView.damageExtent'), d.damageExtent && (DAMAGE_EXTENT_OPTIONS.find(opt => opt.value === d.damageExtent)?.label || titleCase(d.damageExtent))],
      // Older incidents recorded a cost
      ['text', i18n.t('safety:typeSpecificDetailsView.estimatedCost'), d.estimatedCost],
      ['text', i18n.t('safety:typeSpecificDetailsView.productionImpact'), d.productionImpact]
    ]
  },
  {
    type: 'environmental', key: 'environmentalDetails', get title() { return i18n.t('safety:typeSpecificDetailsView.environmentalDetails'); }, icon: Trees, color: theme => theme.colors.status.success,
    fields: d => [
      ['text', i18n.t('safety:typeSpecificDetailsView.materialInvolved'), d.materialInvolved],
      ['text', i18n.t('safety:typeSpecificDetailsView.quantityEstimate'), d.quantityEstimate],
      ['text', i18n.t('safety:typeSpecificDetailsView.containmentActions'), d.containmentActions],
      ['inline', i18n.t('safety:typeSpecificDetailsView.spillContained'), isSet(d.spillContained) ? yesNo(d.spillContained) : undefined],
      ['inline', i18n.t('safety:typeSpecificDetailsView.evacuationRequired'), isSet(d.evacuationRequired) ? yesNo(d.evacuationRequired) : undefined]
    ]
  },
  {
    type: 'security', key: 'securityDetails', get title() { return i18n.t('safety:typeSpecificDetailsView.securityDetails'); }, icon: Lock, color: theme => theme.colors.primary.textSoft,
    fields: d => [
      ['text', i18n.t('safety:typeSpecificDetailsView.incidentType'), d.incidentType && titleCase(d.incidentType)],
      ['inline', i18n.t('safety:typeSpecificDetailsView.evacuationRequired'), isSet(d.evacuationRequired) ? yesNo(d.evacuationRequired) : undefined]
    ]
  }
];

function TypeDetails({ config, details }) {
  const theme = useTheme();
  const color = config.color(theme);
  const Icon = config.icon;
  const fields = config.fields(details).filter(([kind, , value]) => (kind === 'chips' ? value?.length > 0 : isSet(value)));
  const inline = fields.filter(([kind]) => kind === 'inline');

  return (
    <Panel $flush $accent $color={color}>
      <Subheading $plain><Icon size={20} color={color} /> {config.title}</Subheading>
      <Stack>
        {fields.filter(([kind]) => kind !== 'inline').map(([kind, label, value]) => (
          <div key={label}>
            <InfoLabel>{label}:</InfoLabel>
            {kind === 'chips' ? (
              <Chips>{value.map(item => <Chip key={item} $color={color}>{item}</Chip>)}</Chips>
            ) : (
              <InfoValue>{value}</InfoValue>
            )}
          </div>
        ))}
        {inline.length > 0 && (
          <Columns $gap={3}>
            {inline.map(([, label, value]) => <InlineField key={label}><strong>{label}:</strong>{value}</InlineField>)}
          </Columns>
        )}
      </Stack>
    </Panel>
  );
}

TypeDetails.propTypes = {
  config: PropTypes.object.isRequired,
  details: PropTypes.object.isRequired
};

export function TypeSpecificDetailsView({ incident }) {
  const { t } = useTranslation('safety');
  const theme = useTheme();
  const shown = TYPES.filter(config => incident.incidentTypes?.includes(config.type)
    && incident[config.key] && Object.keys(incident[config.key]).length > 0);
  if (shown.length === 0) return null;

  return (
    <DetailCard>
      <DetailTitle $iconColor={theme.colors.status.warning}><AlertTriangle size={20} /> {t('typeSpecificDetailsView.typeSpecificDetails')}</DetailTitle>
      <Stack $gap={4}>
        {shown.map(config => <TypeDetails key={config.type} config={config} details={incident[config.key]} />)}
      </Stack>
    </DetailCard>
  );
}

TypeSpecificDetailsView.propTypes = {
  incident: PropTypes.object.isRequired
};
