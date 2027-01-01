// client/src/components/app/common/Theme/PlantLook.js
// The plant's own look over the app's theme (Plant Settings > Look): its accent colour in
// place of the app's, in whichever theme is drawn, and its default for light or dark on a
// browser nobody has chosen on. Sits inside the plant's settings and the app's theme.

// 1. React and React hooks
import React, { useCallback, useEffect } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { ThemeProvider } from 'styled-components';

// 5. API and utilities
import { withAccent } from '../../../../utils/accent';
import { setPlantDefaultMode } from '../../../../utils/colorMode';

// 6. Custom hooks
import { usePlantSettings } from '../../context/PlantSettingsContext';

function PlantLook({ children }) {
  const { look } = usePlantSettings();
  useEffect(() => { setPlantDefaultMode(look?.mode || 'system'); }, [look?.mode]);
  const themed = useCallback(theme => withAccent(theme, look?.accent), [look?.accent]);
  return <ThemeProvider theme={themed}>{children}</ThemeProvider>;
}

PlantLook.propTypes = {
  children: PropTypes.node.isRequired
};

export default PlantLook;
