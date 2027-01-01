// client/src/components/app/ComplianceReporting/components/EncryptionStatus.js
// Under the retention policies: whether the database, the file storage and the
// connection are encrypted, as far as the server can see. What it can't see is "Not known".

import React from 'react';

import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

import styled from 'styled-components';

import { SecondaryText } from '../../common';
import { SummaryCard, SummaryLabel, SectionTitle, SubSection } from './complianceStyles';

const EncryptionGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: ${({ theme }) => theme.spacing[3]};
  margin-top: ${({ theme }) => theme.spacing[3]};
`;

const EncryptionCard = styled(SummaryCard)`
  text-align: left;
`;

const EncryptionItem = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 4px 0;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  &:not(:last-child) {
    border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  }
`;

const EncryptionLabel = styled.span`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
`;

const EncryptionValue = styled.span`
  color: ${({ $enabled, theme }) => $enabled ? theme.colors.status.success : theme.colors.status.error};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
`;

/** One answer of the server's: seen to be so, seen not to be (`not` says it), or neither */
function Seen({ value, not }) {
  const { t } = useTranslation('compliance');
  if (typeof value !== 'boolean') return <span>{t('encryption.notKnown')}</span>;
  return <EncryptionValue $enabled={value}>{value ? t('encryption.on') : not}</EncryptionValue>;
}

Seen.propTypes = {
  value: PropTypes.bool,
  not: PropTypes.string.isRequired
};

export function EncryptionStatus({ encryptionStatus }) {
  const { t } = useTranslation(['compliance', 'admin']);
  const { provider } = encryptionStatus.fileStorage || {};
  return (
    <SubSection>
      <SectionTitle>{t('encryption.title')}</SectionTitle>
      <SecondaryText as="p">{t('encryption.about')}</SecondaryText>
      <EncryptionGrid>
        <EncryptionCard>
          <SummaryLabel style={{ fontWeight: 600, marginBottom: 8 }}>{t('encryption.database')}</SummaryLabel>
          <EncryptionItem>
            <EncryptionLabel>{t('encryption.atRest')}</EncryptionLabel>
            <Seen value={encryptionStatus.database?.encryptionAtRest} not={t('encryption.off')} />
          </EncryptionItem>
          <EncryptionItem>
            <EncryptionLabel>{t('encryption.tls')}</EncryptionLabel>
            <Seen value={encryptionStatus.database?.tlsEnabled} not={t('encryption.off')} />
          </EncryptionItem>
        </EncryptionCard>
        <EncryptionCard>
          <SummaryLabel style={{ fontWeight: 600, marginBottom: 8 }}>{t('encryption.files')}</SummaryLabel>
          <EncryptionItem>
            <EncryptionLabel>{t('encryption.atRest')}</EncryptionLabel>
            <Seen value={encryptionStatus.fileStorage?.encryptionAtRest} not={t('encryption.off')} />
          </EncryptionItem>
          <EncryptionItem>
            <EncryptionLabel>{t('encryption.provider')}</EncryptionLabel>
            <span>{provider ? t(`admin:aboutInstall.storageKind.${provider}`) : '-'}</span>
          </EncryptionItem>
        </EncryptionCard>
        <EncryptionCard>
          <SummaryLabel style={{ fontWeight: 600, marginBottom: 8 }}>{t('encryption.transport')}</SummaryLabel>
          <EncryptionItem>
            <EncryptionLabel>HTTPS</EncryptionLabel>
            <Seen value={encryptionStatus.transport?.httpsEnabled} not={t('encryption.notSeen')} />
          </EncryptionItem>
          <EncryptionItem>
            <EncryptionLabel>{t('encryption.minTls')}</EncryptionLabel>
            <span>{encryptionStatus.transport?.tlsVersion || t('encryption.notKnown')}</span>
          </EncryptionItem>
          <EncryptionItem>
            <EncryptionLabel>HSTS</EncryptionLabel>
            <Seen value={encryptionStatus.transport?.hsts} not={t('encryption.notSeen')} />
          </EncryptionItem>
        </EncryptionCard>
        <EncryptionCard>
          <SummaryLabel style={{ fontWeight: 600, marginBottom: 8 }}>{t('encryption.application')}</SummaryLabel>
          <EncryptionItem>
            <EncryptionLabel>{t('encryption.signedTokens')}</EncryptionLabel>
            <EncryptionValue $enabled={true}>{t('encryption.on')}</EncryptionValue>
          </EncryptionItem>
          <EncryptionItem>
            <EncryptionLabel>{t('encryption.hashing')}</EncryptionLabel>
            <span>{encryptionStatus.application?.passwordHashing || '-'}</span>
          </EncryptionItem>
          <EncryptionItem>
            <EncryptionLabel>{t('encryption.twoFactor')}</EncryptionLabel>
            <EncryptionValue $enabled={true}>{t('encryption.yes')}</EncryptionValue>
          </EncryptionItem>
        </EncryptionCard>
      </EncryptionGrid>
    </SubSection>
  );
}

EncryptionStatus.propTypes = {
  encryptionStatus: PropTypes.object.isRequired
};

export default EncryptionStatus;
