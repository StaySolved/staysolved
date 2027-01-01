// client/src/components/app/Safety/components/IncidentCausesView.js
// Incident details > Overview: the causes and exposures picked when it was reported.

// 1. React and React hooks
import React from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import { useTheme } from 'styled-components';
import { useTranslation } from 'react-i18next';

// 4. Icons
import { AlertTriangle, Shield } from 'lucide-react';

// 10. Local constants/config
import { DetailCard, DetailTitle, Subheading, Stack, Chips, Chip, Panel } from './detailStyles';

const formatCause = cause => (cause ? cause.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()) : '');

export function IncidentCausesView({ causes }) {
  const { t } = useTranslation('safety');
  const theme = useTheme();
  if (!causes || (!causes.causes?.length && !causes.exposures?.length)) {
    return null;
  }

  return (
    <DetailCard>
      <DetailTitle $iconColor={theme.colors.status.warning}><AlertTriangle size={20} /> {t('incidentCausesView.incidentAnalysis')}</DetailTitle>

      <Stack $gap={5}>
        {causes.causes?.length > 0 && (
          <div>
            <Subheading $plain>{t('incidentCausesView.contributingFactors')}</Subheading>
            <Chips>
              {causes.causes.map(cause => (
                <Chip key={cause} $color={theme.colors.status.warning}>{formatCause(cause)}</Chip>
              ))}
            </Chips>
          </div>
        )}

        {causes.exposures?.length > 0 && (
          <div>
            <Subheading $plain><Shield size={16} /> {t('incidentCausesView.exposures')}</Subheading>
            <Chips>
              {causes.exposures.map(exposure => (
                <Chip key={exposure} $color={theme.colors.status.info}>{formatCause(exposure)}</Chip>
              ))}
            </Chips>
          </div>
        )}
      </Stack>

      <Panel>
        <strong>{t('incidentCausesView.note')}</strong> {t('incidentCausesView.theseAreTheInitialContributing')}
      </Panel>
    </DetailCard>
  );
}

IncidentCausesView.propTypes = {
  causes: PropTypes.shape({
    causes: PropTypes.arrayOf(PropTypes.string),
    exposures: PropTypes.arrayOf(PropTypes.string)
  })
};
