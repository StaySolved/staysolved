// client/src/components/app/Safety/components/IncidentOverview.js
// Incident details > Overview: when and where, who reported it, what happened.

// 1. React and React hooks
import React from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import { useTheme } from 'styled-components';
import { useTranslation } from 'react-i18next';

// 4. Icons
import { FileText, Calendar, Clock, MapPin, User, AlertCircle } from 'lucide-react';

// 10. Local constants/config
import {
  DetailCard, DetailTitle, Subheading, Stack, Columns, InfoItem, InfoLabel, InfoValue,
  InlineField, Divided, Panel
} from './detailStyles';
import i18n from '../../../../i18n';
import { formatDate as formatPlantDate } from '../../../../i18n/format';
import { useIncidentTypes } from '../../../../hooks/useIncidentTypes';

const formatDate = dateString => formatPlantDate(dateString, 'longDate') || i18n.t('safety:shared.invalidDate');

export function IncidentOverview({ incident }) {
  const { t } = useTranslation('safety');
  const kinds = useIncidentTypes();
  const theme = useTheme();
  // (an injury, or a kind of the plant's own that counts as one)
  const showIndividual = kinds.meanings(incident.incidentTypes).includes('injury') && incident.individualName;
  const individualFields = [
    [t('incidentOverview.name'), incident.individualName],
    [t('incidentOverview.department'), incident.department],
    [t('incidentOverview.jobTitle'), incident.jobTitle],
    [t('incidentOverview.supervisor'), incident.supervisor]
  ].filter(([, value]) => value);

  return (
    <DetailCard>
      <DetailTitle><FileText size={20} /> {t('incidentOverview.incidentOverview')}</DetailTitle>

      <Columns>
        <div>
          <Subheading>{t('incidentOverview.whenWhere')}</Subheading>
          <Stack>
            <InfoItem>
              <Calendar size={20} />
              <div>
                <InfoLabel>{t('incidentOverview.dateOccurred')}</InfoLabel>
                <InfoValue>{formatDate(incident.dateOccurred)}</InfoValue>
              </div>
            </InfoItem>
            <InfoItem>
              <Clock size={20} />
              <div>
                <InfoLabel>{t('incidentOverview.time')}</InfoLabel>
                <InfoValue>{incident.timeOccurred || t('incidentOverview.notSpecified')}</InfoValue>
              </div>
            </InfoItem>
            <InfoItem>
              <MapPin size={20} />
              <div>
                <InfoLabel>{t('incidentOverview.location')}</InfoLabel>
                <InfoValue>{incident.areaDescription}</InfoValue>
                {incident.location && <InfoValue $muted>{incident.location}</InfoValue>}
              </div>
            </InfoItem>
          </Stack>
        </div>

        <div>
          <Subheading>{t('incidentOverview.reporterInformation')}</Subheading>
          <InfoItem>
            <User size={20} />
            <div>
              <InfoLabel>{t('incidentOverview.reportedBy')}</InfoLabel>
              <InfoValue>{incident.reporterName || t('incidentOverview.anonymous')}</InfoValue>
              <InfoValue $muted $capitalize>
                {incident.reporterRelationship?.replace(/_/g, ' ') || t('incidentOverview.notSpecified')}
              </InfoValue>
            </div>
          </InfoItem>
        </div>
      </Columns>

      <Divided>
        <Subheading $plain>{t('incidentOverview.incidentDescription')}</Subheading>
        <InfoValue $preWrap>{incident.description}</InfoValue>
      </Divided>

      {incident.immediateActions && (
        <Panel $color={theme.colors.status.info}>
          <Subheading $plain><AlertCircle size={16} /> {t('incidentOverview.immediateActionsTaken')}</Subheading>
          {incident.immediateActions}
        </Panel>
      )}

      {showIndividual && (
        <Panel>
          <Subheading $plain>{t('incidentOverview.affectedIndividual')}</Subheading>
          <Columns $gap={3}>
            {individualFields.map(([label, value]) => (
              <InlineField key={label}><strong>{label}:</strong>{value}</InlineField>
            ))}
          </Columns>
        </Panel>
      )}
    </DetailCard>
  );
}

IncidentOverview.propTypes = {
  incident: PropTypes.object.isRequired
};
