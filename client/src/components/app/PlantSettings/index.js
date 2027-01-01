// client/src/components/app/PlantSettings/index.js
// Admin page for plant-wide settings: the plant itself (name, timezone, shifts), its crews and calendar,
// the plant's own words for lines, tooling, products and setup sheets, its set-up of the app's forms, which
// modules are on, and the Claude connector's tokens while that module is on. Every screen reads them through usePlantTerms() / usePlantSettings().

// 1. React and React hooks
import React, { useEffect } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 6. Custom hooks
import { usePlantSettings } from '../../../hooks';

// 7. Common components
import { PageContainer, Content, PageTitle } from '../common';

// 9. Local/child components
import PlantDetails from './PlantDetails';
import Crews from './Crews';
import Calendar from './Calendar';
import PlantChoices from './PlantChoices';
import Forms from './Forms';
import Lists from './Lists';
import Rules from './Rules';
import WhoIsTold from './WhoIsTold';
import Channels from './Channels';
import ApiTokens from './ApiTokens';
import DisplayLinks from './DisplayLinks';
import Tablets from './Tablets';
import ConfigFile from './ConfigFile';
import WordingSettings from './WordingSettings';
import Look from './Look';
import ModuleSettings from './ModuleSettings';
import ConnectorSettings from './ConnectorSettings';

function PlantSettings({ user }) {
  const { t } = useTranslation('admin');
  const { refreshPlantSettings } = usePlantSettings();

  // Load the latest settings when the page opens
  useEffect(() => { refreshPlantSettings(); }, [refreshPlantSettings]);

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('plantSettings.plantSettings')}</PageTitle>
        <PlantDetails />
        <Crews />
        <Calendar />
        <WordingSettings />
        <Look />
        <Forms />
        <Lists />
        <Rules />
        <WhoIsTold user={user} />
        <Channels user={user} />
        <ModuleSettings user={user} />
        <ConnectorSettings user={user} />
        <PlantChoices />
        <ApiTokens user={user} />
        <DisplayLinks user={user} />
        <Tablets user={user} />
        <ConfigFile user={user} />
      </Content>
    </PageContainer>
  );
}

PlantSettings.propTypes = {
  user: PropTypes.object
};

export default PlantSettings;
