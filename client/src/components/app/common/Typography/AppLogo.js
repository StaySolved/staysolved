// client/src/components/app/common/Typography/AppLogo.js
// Text logo: APP_NAME followed by a full stop in the accent color ("StaySolved" + ".").
// The stop is part of the drawing only, never of the name: it is hidden from screen readers,
// so the logo reads as APP_NAME. A name an install sets for itself (REACT_APP_NAME) is drawn
// the same way; one with a full stop of its own ("Acme.io") has that stop coloured instead.
// Used by Navbar, Login and the public pages; wrap it in a Link or <a> where it should navigate.
// The public pages use the site sizes, in their Barlow heading font.

// 1. React and core libraries
import React from 'react';
import PropTypes from 'prop-types';

// 2. Third-party libraries
import styled from 'styled-components';

// 10. Local constants/config
import { APP_NAME } from '../../../../constants/app';

const LOGO_SIZES = {
  md: { base: '2xl', mobile: 'xl' },   // Navbar
  lg: { base: '4xl', mobile: '3xl' }   // Login card
};
// The public pages' header and footer: sizes from theme.site.fontSizes
const SITE_SIZES = {
  site: { base: 'wordmark', mobile: 'wordmarkPhone' },
  siteSmall: { base: 'footerMark', mobile: 'footerMark' }
};

const isSite = size => Boolean(SITE_SIZES[size]);
const fontSize = (theme, size, which) => (isSite(size)
  ? theme.site.fontSizes[SITE_SIZES[size][which]]
  : theme.typography.fontSizes[LOGO_SIZES[size][which]]);

const LogoText = styled.span`
  display: inline-block;
  font-family: ${({ theme, $size }) => (isSite($size) ? theme.typography.fontFamily.siteHeading : theme.typography.fontFamily.display)};
  font-size: ${({ theme, $size }) => fontSize(theme, $size, 'base')};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  color: ${({ theme }) => theme.colors.primary.text};
  letter-spacing: ${({ $size }) => (isSite($size) ? 0 : '-0.02em')};
  line-height: 1;
  white-space: nowrap;

  @media (max-width: ${({ theme, $size }) => (isSite($size) ? theme.site.phoneMax : theme.breakpoints.sm)}) {
    font-size: ${({ theme, $size }) => fontSize(theme, $size, 'mobile')};
  }
`;

// The app's own mark keeps the app's own colour, whatever accent a plant picked (utils/accent.js
// keeps it at colors.brand when it puts the plant's colour in its place)
const Accent = styled.span`
  color: ${({ theme }) => (theme.colors.brand || theme.colors.secondary).main};
`;

export const AppLogo = ({ size = 'md' }) => {
  const dot = APP_NAME.lastIndexOf('.');
  const ownStop = dot >= 0;
  return (
    <LogoText $size={size}>
      {ownStop ? APP_NAME.slice(0, dot) : APP_NAME}
      <Accent aria-hidden={ownStop ? undefined : 'true'}>.</Accent>
      {ownStop && APP_NAME.slice(dot + 1)}
    </LogoText>
  );
};

AppLogo.propTypes = {
  size: PropTypes.oneOf(['md', 'lg', 'site', 'siteSmall'])
};

export default AppLogo;
