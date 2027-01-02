// client/src/components/landing/SiteLayout.js
// The public site's shared pieces: its
// fonts, the header (with the phone menu) and footer, sections, headings and leads, the
// buttons, links, chips and check rows, a command box people can copy from, and the demo
// information (GET /api/demo) both public pages use. The public site is the landing page
// (LandingPage.js) and the install guide (InstallPage.js); both show only on the demo site.
// Sizes and colors come from theme.site and theme.colors.site.

// 1. React and React hooks
import React, { useState, useEffect, useCallback } from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import styled, { css } from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useLocation } from 'react-router-dom';
// The public pages' fonts, served from this site: no request to Google, no CSP change
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow/latin-700.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';

// 4. Icons
import { Check, Copy, Menu, X } from 'lucide-react';

// 5. API and utilities
import { siteKind } from '../../utils/site';

// 7. Common components
import { AppLogo, LoadingSpinner } from '../app/common';

// 10. Local constants/config
import { APP_NAME, CONTACT_EMAIL } from '../../constants/app';
import { footerLine, SITE_LINKS } from './content';
import { LightOnly } from '../app/common/Theme/AppThemeProvider';

// ==================== DEMO INFORMATION ====================

// The demo's plant and sign-ins (GET /api/demo), shared with the app's demo bar and tour
export { useDemoInfo } from '../../hooks/useDemoInfo';

/**
 * Shows a public page only on the demo site; a plant's own install goes to sign-in.
 * The server's tag answers at once, and it is the last word: while the plants are loaded
 * afresh at night, or when a request is lost, /api/demo says there is no demo, and the page
 * stays all the same (its role buttons wait). Without the tag (the development server) the
 * page waits for /api/demo.
 */
export function PublicOnly({ demo, children }) {
  const { t } = useTranslation('site');
  const kind = siteKind();
  if (kind === 'install' || (kind !== 'demo' && demo && !demo.enabled)) return <Navigate to="/login" replace />;
  if (kind !== 'demo' && !demo) return <LoadingSpinner message={t('siteLayout.loading')} />;
  // The public pages have their own design and stay light whatever the app's theme
  return <LightOnly>{children}</LightOnly>;
}

PublicOnly.propTypes = {
  demo: PropTypes.shape({ enabled: PropTypes.bool }),
  children: PropTypes.node.isRequired
};

/** Media query for phones: below the md breakpoint */
export const onPhone = ({ theme }) => `@media (max-width: ${theme.site.phoneMax})`;

// ==================== LAYOUT ====================

export const Page = styled.div`
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  background: ${({ theme }) => theme.colors.neutral.white};
  color: ${({ theme }) => theme.colors.site.ink};
  font-family: ${({ theme }) => theme.typography.fontFamily.siteBody};
  /* The design's text sets its own line heights; elsewhere the browser's default */
  line-height: normal;

  *, *::before, *::after {
    box-sizing: border-box;
  }

  main {
    flex: 1;
  }

  a:focus-visible, button:focus-visible, summary:focus-visible {
    outline: 3px solid ${({ theme }) => theme.colors.secondary.main};
    outline-offset: 3px;
  }
`;

export const Container = styled.div`
  width: 100%;
  max-width: ${({ theme, $narrow }) => ($narrow ? theme.site.narrowWidth : theme.site.maxWidth)};
  margin: 0 auto;
  padding: 0 ${({ theme }) => theme.site.gutter};

  ${onPhone} {
    padding: 0 ${({ theme }) => theme.site.gutterPhone};
  }
`;

/** A page section: white, or the light grey surface ($surface) */
export const SiteSection = styled.section`
  background: ${({ theme, $surface }) => ($surface ? theme.colors.site.surface : theme.colors.neutral.white)};

  > ${Container} {
    display: flex;
    flex-direction: column;
    gap: ${({ $gap = '36px' }) => $gap};
    padding-top: ${({ theme }) => theme.site.sectionPadding};
    padding-bottom: ${({ theme }) => theme.site.sectionPadding};

    ${onPhone} {
      padding-top: ${({ theme }) => theme.spacing[10]};
      padding-bottom: ${({ theme }) => theme.spacing[10]};
    }
  }
`;

/** A section's heading and lead */
export const SectionIntro = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[3]};
  max-width: ${({ $wide }) => ($wide ? '760px' : '720px')};
`;

export const Heading = styled.h2`
  margin: 0;
  font-family: ${({ theme }) => theme.typography.fontFamily.siteHeading};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  font-size: ${({ theme }) => theme.site.fontSizes.section};
  line-height: ${({ theme }) => theme.site.lineHeights.heading};
  color: ${({ theme, $onNavy }) => ($onNavy ? theme.colors.neutral.white : theme.colors.primary.main)};
`;

export const Lead = styled.p`
  margin: 0;
  font-size: ${({ theme }) => theme.site.fontSizes.sectionLead};
  line-height: ${({ theme }) => theme.site.lineHeights.body};
  color: ${({ theme, $onNavy }) => ($onNavy ? theme.colors.site.onNavyMuted : theme.colors.site.body)};
`;

/** Small orange capitals: "MAKE IT EASY", "STOP 1" */
export const Label = styled.p`
  margin: 0;
  font-size: ${({ theme }) => theme.site.fontSizes.label};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  letter-spacing: 0.08em;
  color: ${({ theme }) => theme.colors.site.orangeText};
`;

export const Muted = styled.p`
  margin: 0;
  font-size: ${({ theme }) => theme.site.fontSizes.caption};
  line-height: ${({ theme }) => theme.site.lineHeights.body};
  color: ${({ theme }) => theme.colors.site.muted};
`;

// ==================== BUTTONS AND LINKS ====================

const BUTTON_SIZES = {
  header: { height: 'header', padding: '0 18px', font: 'small' },
  hero: { height: 'hero', padding: '0 26px', font: 'sectionLead' },
  band: { height: 'band', padding: '0 26px', font: 'sectionLead' },
  install: { height: 'install', padding: '0 22px', font: 'text' }
};

const BUTTON_VARIANTS = {
  // Orange with navy text: white on #ff6900 fails contrast
  orange: css`
    background: ${({ theme }) => theme.colors.secondary.main};
    color: ${({ theme }) => theme.colors.primary.main};
    &:hover { background: ${({ theme }) => theme.colors.secondary.light}; color: ${({ theme }) => theme.colors.primary.main}; }
  `,
  navy: css`
    background: ${({ theme }) => theme.colors.primary.main};
    color: ${({ theme }) => theme.colors.neutral.white};
    &:hover { background: ${({ theme }) => theme.colors.primary.light}; color: ${({ theme }) => theme.colors.neutral.white}; }
  `,
  // White outline, on the navy band
  outline: css`
    background: transparent;
    border: 2px solid ${({ theme }) => theme.colors.neutral.white};
    color: ${({ theme }) => theme.colors.neutral.white};
    font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
    &:hover { background: rgba(255, 255, 255, 0.1); color: ${({ theme }) => theme.colors.neutral.white}; }
  `,
  // Navy outline, on white
  outlineNavy: css`
    background: ${({ theme }) => theme.colors.neutral.white};
    border: 1px solid ${({ theme }) => theme.colors.site.chipBorder};
    color: ${({ theme }) => theme.colors.primary.main};
    &:hover { border-color: ${({ theme }) => theme.colors.primary.main}; color: ${({ theme }) => theme.colors.primary.main}; }
  `
};

/** The public pages' buttons; use as={Link} or as="a" for links */
export const SiteButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing[2]};
  min-height: ${({ theme, $size = 'hero' }) => theme.site.control[BUTTON_SIZES[$size].height]};
  padding: ${({ $size = 'hero' }) => BUTTON_SIZES[$size].padding};
  border: 0;
  border-radius: ${({ theme }) => theme.site.radius.button};
  font-family: inherit;
  font-size: ${({ theme, $size = 'hero' }) => theme.site.fontSizes[BUTTON_SIZES[$size].font]};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  text-decoration: none;
  white-space: nowrap;
  cursor: pointer;
  transition: background ${({ theme }) => theme.transitions.base}, border-color ${({ theme }) => theme.transitions.base};
  ${({ $variant = 'orange' }) => BUTTON_VARIANTS[$variant]}

  /* On one line, the longest words run off the side of a 320px phone */
  ${onPhone} {
    white-space: normal;
  }

  &:disabled {
    cursor: default;
    color: ${({ theme }) => theme.colors.site.disabled};
  }
`;

/** An underlined text link, often with an arrow; $onNavy for white on navy */
export const TextLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  min-height: ${({ theme }) => theme.site.control.header};
  font-size: ${({ theme }) => theme.site.fontSizes.base};
  font-weight: ${({ theme, $weight = 'semibold' }) => theme.typography.fontWeights[$weight]};
  color: ${({ theme, $onNavy }) => ($onNavy ? theme.colors.neutral.white : theme.colors.primary.main)};
  text-decoration: underline;
  text-underline-offset: 4px;

  &:hover {
    color: ${({ theme, $onNavy }) => ($onNavy ? theme.colors.site.onNavyMuted : theme.colors.site.orangeText)};
  }
`;

/** A role or plant chip; $selected fills it navy */
export const Chip = styled.button`
  display: inline-flex;
  align-items: center;
  min-height: ${({ theme }) => theme.site.control.header};
  padding: 0 14px;
  border-radius: ${({ theme }) => theme.site.radius.pill};
  border: 1px solid ${({ theme, $selected }) => ($selected ? theme.colors.primary.main : theme.colors.site.chipBorder)};
  background: ${({ theme, $selected }) => ($selected ? theme.colors.primary.main : theme.colors.neutral.white)};
  color: ${({ theme, $selected }) => ($selected ? theme.colors.neutral.white : theme.colors.primary.main)};
  font-family: inherit;
  font-size: ${({ theme }) => theme.site.fontSizes.small};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  text-decoration: none;
  cursor: pointer;

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary.main};
    color: ${({ theme, $selected }) => ($selected ? theme.colors.neutral.white : theme.colors.primary.main)};
  }

  &:disabled {
    cursor: default;
    color: ${({ theme }) => theme.colors.site.disabled};
  }
`;

const CheckItems = styled.ul`
  margin: 0;
  padding: ${({ $boxed }) => ($boxed ? '20px 24px' : 0)};
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  gap: ${({ $boxed }) => ($boxed ? '14px 28px' : '20px')};
  border-radius: ${({ theme }) => theme.site.radius.card};
  background: ${({ theme, $boxed }) => ($boxed ? theme.colors.site.surface : 'transparent')};
  font-size: ${({ theme }) => theme.site.fontSizes.small};
  font-weight: ${({ theme, $boxed }) => ($boxed ? theme.typography.fontWeights.medium : theme.typography.fontWeights.regular)};
  color: ${({ theme, $boxed }) => ($boxed ? theme.colors.primary.main : theme.colors.site.muted)};

  li {
    display: flex;
    align-items: center;
    gap: ${({ theme }) => theme.spacing[2]};
  }

  svg {
    flex-shrink: 0;
    color: ${({ theme }) => theme.colors.site.check};
  }
`;

/** A row of green check marks; $boxed puts it on the grey surface */
export function Checks({ items, boxed = false, className }) {
  return (
    <CheckItems $boxed={boxed} className={className}>
      {items.map(item => (
        <li key={item}><Check size={18} strokeWidth={2.6} aria-hidden="true" />{item}</li>
      ))}
    </CheckItems>
  );
}

Checks.propTypes = {
  items: PropTypes.arrayOf(PropTypes.string).isRequired,
  boxed: PropTypes.bool,
  className: PropTypes.string
};

// ==================== HEADER ====================

const Header = styled.header`
  position: relative;
  z-index: ${({ theme }) => theme.zIndex.sticky};
  background: ${({ theme }) => theme.colors.neutral.white};
  border-bottom: 1px solid ${({ theme }) => theme.colors.site.line};
`;

const HeaderInner = styled(Container)`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing[4]};
  padding-top: 14px;
  padding-bottom: 14px;

  ${onPhone} {
    padding-top: ${({ theme }) => theme.spacing[3]};
    padding-bottom: ${({ theme }) => theme.spacing[3]};
  }
`;

const HomeLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  min-height: ${({ theme }) => theme.site.control.header};
  text-decoration: none;
`;

const DesktopNav = styled.nav`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 22px;

  ${onPhone} {
    display: none;
  }
`;

const NavLink = styled(Link)`
  font-size: ${({ theme }) => theme.site.fontSizes.small};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.primary.main};
  text-decoration: none;

  &:hover {
    color: ${({ theme }) => theme.colors.site.orangeText};
  }
`;

const PhoneActions = styled.div`
  display: none;
  align-items: center;
  gap: 6px;

  ${onPhone} {
    display: flex;
  }
`;

const MenuButton = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  width: ${({ theme }) => theme.site.control.header};
  height: ${({ theme }) => theme.site.control.header};
  padding: 0;
  border: 0;
  border-radius: ${({ theme }) => theme.site.radius.button};
  background: transparent;
  color: ${({ theme }) => theme.colors.primary.main};
  cursor: pointer;
`;

const PhoneMenu = styled.nav`
  display: none;
  flex-direction: column;
  padding: ${({ theme }) => theme.spacing[2]} ${({ theme }) => theme.site.gutterPhone} ${({ theme }) => theme.spacing[4]};
  border-top: 1px solid ${({ theme }) => theme.colors.site.line};

  ${onPhone} {
    display: flex;
  }

  a {
    display: flex;
    align-items: center;
    min-height: 48px;
    font-size: ${({ theme }) => theme.site.fontSizes.sectionLead};
    font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
    color: ${({ theme }) => theme.colors.primary.main};
    text-decoration: none;
    border-bottom: 1px solid ${({ theme }) => theme.colors.site.line};
  }
`;

/** Scroll to a section of the landing page when its link is followed from that page */
function useSectionLink() {
  const { pathname } = useLocation();
  return useCallback((to) => {
    const [path, id] = to.split('#');
    if (!id || (path || '/') !== pathname) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(id)?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
  }, [pathname]);
}

export function SiteHeader({ githubUrl }) {
  const { t } = useTranslation('site');
  const [open, setOpen] = useState(false);
  const goTo = useSectionLink();
  const follow = (to) => { setOpen(false); goTo(to); };

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [open]);

  const github = githubUrl && (
    <NavLink as="a" href={githubUrl} target="_blank" rel="noopener noreferrer">{t('siteLayout.github')}</NavLink>
  );

  return (
    <Header>
      <HeaderInner>
        <HomeLink to="/#top" onClick={() => follow('/#top')} aria-label={t('siteLayout.home', { aPP_NAME: APP_NAME })}>
          <AppLogo size="site" />
        </HomeLink>
        <DesktopNav aria-label={t('siteLayout.main')}>
          {SITE_LINKS.map(link => (
            <NavLink key={link.to} to={link.to} onClick={() => follow(link.to)}>{link.label}</NavLink>
          ))}
          {github}
          <SiteButton as={Link} to="/#tour" onClick={() => follow('/#tour')} $size="header">{t('siteLayout.takeTheTour')}</SiteButton>
        </DesktopNav>
        <PhoneActions>
          <SiteButton as={Link} to="/#tour" onClick={() => follow('/#tour')} $size="header">{t('siteLayout.tour')}</SiteButton>
          <MenuButton
            type="button"
            aria-label={open ? t('siteLayout.closeMenu') : t('siteLayout.openMenu')}
            aria-expanded={open}
            aria-controls="site-menu"
            onClick={() => setOpen(value => !value)}
          >
            {open ? <X size={24} aria-hidden="true" /> : <Menu size={24} aria-hidden="true" />}
          </MenuButton>
        </PhoneActions>
      </HeaderInner>
      {open && (
        <PhoneMenu id="site-menu" aria-label={t('siteLayout.main')}>
          {SITE_LINKS.map(link => (
            <Link key={link.to} to={link.to} onClick={() => follow(link.to)}>{link.label}</Link>
          ))}
          {githubUrl && <a href={githubUrl} target="_blank" rel="noopener noreferrer">{t('siteLayout.github')}</a>}
        </PhoneMenu>
      )}
    </Header>
  );
}

SiteHeader.propTypes = {
  githubUrl: PropTypes.string
};

// ==================== FOOTER ====================

const Footer = styled.footer`
  background: ${({ theme }) => theme.colors.neutral.white};
  border-top: 1px solid ${({ theme }) => theme.colors.site.line};
`;

const FooterInner = styled(Container)`
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 20px;
  padding-top: 36px;
  padding-bottom: 36px;
`;

const FooterBrand = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
`;

const FooterLine = styled.p`
  margin: 0;
  font-size: ${({ theme }) => theme.site.fontSizes.small};
  color: ${({ theme }) => theme.colors.site.body};
`;

const Privacy = styled.p`
  margin: 0;
  padding-bottom: 28px;
  max-width: 72ch;
  font-size: ${({ theme }) => theme.site.fontSizes.label};
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.site.body};
`;

const FooterNav = styled.nav`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 20px;
  font-size: ${({ theme }) => theme.site.fontSizes.small};

  a {
    display: inline-flex;
    align-items: center;
    min-height: ${({ theme }) => theme.site.control.header};
    color: ${({ theme }) => theme.colors.primary.main};
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  a:hover {
    color: ${({ theme }) => theme.colors.site.orangeText};
  }

  span {
    color: ${({ theme }) => theme.colors.site.muted};
  }
`;

export function SiteFooter({ githubUrl }) {
  const { t } = useTranslation('site');
  const goTo = useSectionLink();
  return (
    <Footer>
      <FooterInner>
        <FooterBrand>
          <AppLogo size="siteSmall" />
          <FooterLine>{footerLine()}</FooterLine>
        </FooterBrand>
        <FooterNav aria-label={t('siteLayout.footer')}>
          <Link to="/#tour" onClick={() => goTo('/#tour')}>{t('siteLayout.theTour')}</Link>
          <Link to="/install">{t('siteLayout.installGuide')}</Link>
          {githubUrl && <a href={githubUrl} target="_blank" rel="noopener noreferrer">{t('siteLayout.github')}</a>}
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
          {githubUrl
            ? <a href={`${githubUrl.replace(/\/$/, '')}/blob/main/LICENSE`} target="_blank" rel="noopener noreferrer">{t('siteLayout.agpl30')}</a>
            : <span>{t('siteLayout.agpl30')}</span>}
        </FooterNav>
      </FooterInner>
      {/* What the demo keeps about visitors */}
      <Container>
        <Privacy>{t('siteLayout.privacy', { email: CONTACT_EMAIL })}</Privacy>
      </Container>
    </Footer>
  );
}

SiteFooter.propTypes = {
  githubUrl: PropTypes.string
};

// ==================== COMMAND BOX ====================

const CommandBox = styled.div`
  position: relative;
  min-width: 0;
  max-width: 100%;
  border-radius: ${({ theme }) => theme.site.radius.button};
  background: ${({ theme }) => theme.colors.primary.main};
  color: ${({ theme }) => theme.colors.neutral.white};

  pre {
    margin: 0;
    padding: ${({ theme }) => theme.spacing[4]};
    padding-right: ${({ theme }) => theme.spacing[10]};
    overflow-x: auto;
    font-family: ${({ theme }) => theme.typography.fontFamily.mono};
    font-size: ${({ theme }) => theme.site.fontSizes.caption};
    line-height: 1.7;
  }
`;

const CopyButton = styled.button`
  position: absolute;
  top: ${({ theme }) => theme.spacing[1]};
  right: ${({ theme }) => theme.spacing[1]};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: ${({ theme }) => theme.site.control.header};
  height: ${({ theme }) => theme.site.control.header};
  border: 1px solid rgba(255, 255, 255, 0.3);
  border-radius: ${({ theme }) => theme.site.radius.button};
  background: transparent;
  color: inherit;
  cursor: pointer;

  &:hover {
    background: rgba(255, 255, 255, 0.1);
  }
`;

/** Shell commands with a copy button */
export function Command({ children, label }) {
  const { t } = useTranslation('site');
  const [copied, setCopied] = useState(false);
  const copy = useCallback(() => {
    navigator.clipboard?.writeText(children).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => {});
  }, [children]);
  return (
    <CommandBox>
      <pre aria-label={label}><code>{children}</code></pre>
      <CopyButton type="button" onClick={copy} aria-label={copied ? t('siteLayout.copied') : `Copy: ${label}`}>
        {copied ? <Check size={16} /> : <Copy size={16} />}
      </CopyButton>
    </CommandBox>
  );
}

Command.propTypes = {
  children: PropTypes.string.isRequired,
  label: PropTypes.string.isRequired
};

/** The repository to clone: GITHUB_URL from the server, or the public repository */
export const repoUrl = githubUrl => (githubUrl ? `${githubUrl.replace(/\/$/, '')}.git` : 'https://github.com/staysolved/staysolved.git');
