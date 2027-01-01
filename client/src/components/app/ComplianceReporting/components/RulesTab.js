// client/src/components/app/ComplianceReporting/components/RulesTab.js
// The rules whose words this module uses: for each, what the app does and
// what the plant must still do itself. It says nowhere that the app makes a plant meet one.
// What it says of the app is checked against the code (the audit log's model refuses to be
// changed or deleted, retention runs as a dry run until the server is told otherwise, ...).

// 1. React and React hooks
import React from 'react';

// 3. Third-party libraries
import { useTranslation } from 'react-i18next';

// 7. Common components
import { MessageBanner, SecondaryText } from '../../common';
import { SectionTitle, SubSection } from './complianceStyles';

// The rules the module's words come from, in the order shown
const RULES = ['part11', 'tisax', 'iatf'];

export function RulesTab() {
  const { t } = useTranslation('compliance');
  const list = key => t(key, { returnObjects: true });
  return (
    <div data-testid="rules-named">
      <MessageBanner $variant="info">{t('rules.intro')}</MessageBanner>
      {RULES.map(rule => (
        <SubSection key={rule} data-rule={rule}>
          <SectionTitle>{t(`rules.${rule}.name`)}</SectionTitle>
          <SecondaryText as="p">{t(`rules.${rule}.what`)}</SecondaryText>
          <strong>{t('rules.appDoes')}</strong>
          <ul>{list(`rules.${rule}.app`).map(line => <li key={line}>{line}</li>)}</ul>
          <strong>{t('rules.plantDoes')}</strong>
          <ul>{list(`rules.${rule}.plant`).map(line => <li key={line}>{line}</li>)}</ul>
        </SubSection>
      ))}
    </div>
  );
}

export default RulesTab;
