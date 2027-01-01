// client/src/components/app/Safety/components/WitnessesView.js
// Incident details > Overview: the people who saw it.

// 1. React and React hooks
import React from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import { useTheme } from 'styled-components';
import { useTranslation } from 'react-i18next';

// 4. Icons
import { Users, Eye, EyeOff } from 'lucide-react';

// 7. Common components
import { FlexBetween } from '../../common';

// 10. Local constants/config
import { DetailCard, DetailTitle, TitleNote, Stack, Panel, InfoLabel, InfoValue, Chip } from './detailStyles';

export function WitnessesView({ witnesses }) {
  const { t } = useTranslation('safety');
  const theme = useTheme();
  const validWitnesses = (witnesses || []).filter(w => w.name && w.name.trim() !== '');
  if (validWitnesses.length === 0) return null;

  return (
    <DetailCard>
      <DetailTitle>
        <Users size={20} /> {t('witnessesView.witnesses')} <TitleNote>({validWitnesses.length})</TitleNote>
      </DetailTitle>

      <Stack>
        {validWitnesses.map((witness, index) => (
          <Panel key={witness._id || index} $flush>
            <FlexBetween>
              <Stack $gap={2}>
                <InfoLabel>{witness.name}</InfoLabel>
                <div>
                  {witness.witnessedDirectly ? (
                    <Chip $small $color={theme.colors.status.success}><Eye size={12} /> {t('witnessesView.directWitness')}</Chip>
                  ) : (
                    <Chip $small><EyeOff size={12} /> {t('witnessesView.indirectWitness')}</Chip>
                  )}
                </div>
              </Stack>
              <InfoValue $muted>{t('witnessesView.witness', { value: index + 1 })}</InfoValue>
            </FlexBetween>
          </Panel>
        ))}
      </Stack>

      <Panel $color={theme.colors.status.info}>
        <strong>{t('witnessesView.important')}</strong> {t('witnessesView.witnessStatementsShouldBeCollected')}
      </Panel>
    </DetailCard>
  );
}

WitnessesView.propTypes = {
  witnesses: PropTypes.arrayOf(PropTypes.shape({
    name: PropTypes.string,
    witnessedDirectly: PropTypes.bool
  }))
};
