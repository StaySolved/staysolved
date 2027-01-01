// client/src/components/app/Navbar.js
// Navigation structure: Operations, Manage, Setup, Merlin, Help, User Menu

import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { mixins } from '../../styles/app/theme';
import { hasPermission } from '../../utils/permissions';
import { menusFor } from '../../utils/menus';
import { usePlantTerms, usePlantSettings, useLanguage, useColorMode, useMyReports, useNotices, useWaiting } from '../../hooks';
import { COLOR_MODES } from '../../utils/colorMode';
import { Menu, X, ChevronDown, Check } from 'lucide-react';
import { AppLogo, useLanguageLabel } from './common';
import AboutModal from './AboutModal';

// ============= STYLED COMPONENTS =============

const StyledNavbar = styled.nav`
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  padding: ${({ theme }) => theme.spacing[2]} 0;
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  box-shadow: ${({ theme }) => theme.shadows.sm};
  position: sticky;
  top: 0;
  z-index: ${({ theme }) => theme.zIndex.sticky};
`;

const NavContent = styled.div`
  ${mixins.container}
  ${mixins.flexBetween}
  
  @media (max-width: ${({ theme }) => theme.breakpoints.md}) {
    padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  }
`;

const Logo = styled(Link)`
  font-size: ${({ theme }) => theme.typography.fontSizes.xl};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  color: ${({ theme }) => theme.colors.primary.text};
  text-decoration: none;
  flex-shrink: 0;
  
  @media (max-width: ${({ theme }) => theme.breakpoints.md}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  }
`;

// The plant's name next to the logo (Plant Settings), hidden on narrow screens
const PlantLogo = styled.img`
  max-height: 1.75rem;
  max-width: 6rem;
  margin-left: ${({ theme }) => theme.spacing[3]};
`;

const PlantName = styled.span`
  margin-left: ${({ theme }) => theme.spacing[3]};
  padding-left: ${({ theme }) => theme.spacing[3]};
  border-left: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  white-space: nowrap;

  @media (max-width: ${({ theme }) => theme.breakpoints.md}) {
    display: none;
  }
`;

const NavLinks = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[4]};

  @media (max-width: ${({ theme }) => theme.breakpoints.xl}) {
    display: ${({ $isOpen }) => ($isOpen ? 'flex' : 'none')};
    position: fixed;
    top: 60px;
    left: 0;
    right: 0;
    bottom: 0;
    background-color: ${({ theme }) => theme.colors.neutral.background.light};
    flex-direction: column;
    padding: ${({ theme }) => theme.spacing[4]};
    gap: ${({ theme }) => theme.spacing[3]};
    border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
    box-shadow: ${({ theme }) => theme.shadows.md};
    overflow-y: auto;
    max-height: calc(100vh - 60px);
    z-index: ${({ theme }) => theme.zIndex.dropdown};
  }
`;

const NavLink = styled(Link)`
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  text-decoration: none;
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  transition: all ${({ theme }) => theme.transitions.base};
  white-space: nowrap;

  &:hover {
    color: ${({ theme }) => theme.colors.primary.text};
    background-color: ${({ theme }) => theme.colors.neutral.background.main};
  }

  @media (max-width: ${({ theme }) => theme.breakpoints.xl}) {
    width: 100%;
    text-align: center;
    padding: ${({ theme }) => theme.spacing[3]};
    font-size: ${({ theme }) => theme.typography.fontSizes.base};
  }
`;

const DropdownLogoutButton = styled.button`
  display: block;
  width: 100%;
  text-align: left;
  background: none;
  border: none;
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  transition: all ${({ theme }) => theme.transitions.base};
  cursor: pointer;
  font-size: inherit;
  font-family: inherit;

  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background.main};
    color: ${({ theme }) => theme.colors.primary.text};
  }

  @media (max-width: ${({ theme }) => theme.breakpoints.xl}) {
    text-align: center;
    padding: ${({ theme }) => theme.spacing[3]};
  }
`;

// A choice in the user menu, e.g. a language; the chosen one has a check
const DropdownChoice = styled(DropdownLogoutButton)`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing[2]};
  font-weight: ${({ theme, 'aria-pressed': pressed }) => (pressed ? theme.typography.fontWeights.semibold : 'inherit')};

  @media (max-width: ${({ theme }) => theme.breakpoints.xl}) {
    justify-content: center;
  }
`;

const DropdownNote = styled.p`
  margin: 0;
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[3]}`};
  max-width: 260px;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.status.error};
`;

const DropdownDivider = styled.div`
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  margin: ${({ theme }) => `${theme.spacing[1]} 0`};
`;

const MenuButton = styled.button`
  display: none;
  background: none;
  border: none;
  padding: ${({ theme }) => theme.spacing[2]};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  cursor: pointer;

  @media (max-width: ${({ theme }) => theme.breakpoints.xl}) {
    display: block;
  }
`;

// ============= DROPDOWN COMPONENTS =============

const DropdownContainer = styled.div`
  position: relative;
  display: inline-block;

  @media (max-width: ${({ theme }) => theme.breakpoints.xl}) {
    width: 100%;
  }
`;

const DropdownButton = styled.button`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  background: none;
  border: none;
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  cursor: pointer;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  transition: all ${({ theme }) => theme.transitions.base};
  white-space: nowrap;

  &:hover {
    color: ${({ theme }) => theme.colors.primary.text};
    background-color: ${({ theme }) => theme.colors.neutral.background.main};
  }

  svg {
    transition: transform ${({ theme }) => theme.transitions.base};
  }

  &[data-open="true"] svg {
    transform: rotate(180deg);
  }

  @media (max-width: ${({ theme }) => theme.breakpoints.xl}) {
    width: 100%;
    justify-content: center;
    padding: ${({ theme }) => theme.spacing[3]};
    font-size: ${({ theme }) => theme.typography.fontSizes.base};
  }
`;

const DropdownContent = styled.div`
  position: absolute;
  top: 100%;
  ${({ $alignRight }) => $alignRight ? 'right: 0;' : 'left: 50%; transform: translateX(-50%);'}
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  min-width: 220px;
  max-height: 70vh;
  overflow-y: auto;
  box-shadow: ${({ theme }) => theme.shadows.md};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  z-index: ${({ theme }) => theme.zIndex.dropdown};
  padding: ${({ theme }) => theme.spacing[1]};

  @media (max-width: ${({ theme }) => theme.breakpoints.xl}) {
    position: static;
    transform: none;
    box-shadow: none;
    background-color: ${({ theme }) => theme.colors.neutral.background.main};
    width: 100%;
    max-height: none;
    margin-top: ${({ theme }) => theme.spacing[2]};
  }
`;

// Section header within dropdown
const DropdownSection = styled.div`
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.primary.text};
  text-transform: uppercase;
  letter-spacing: 0.05em;
  margin-top: ${({ $first }) => ($first ? '0' : '4px')};
  border-top: ${({ theme, $first }) => ($first ? 'none' : `1px solid ${theme.colors.neutral.border.light}`)};
  padding-top: ${({ $first }) => ($first ? '4px' : '10px')};

  @media (max-width: ${({ theme }) => theme.breakpoints.xl}) {
    text-align: center;
  }
`;

const DropdownLink = styled(Link)`
  display: block;
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  text-decoration: none;
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  transition: all ${({ theme }) => theme.transitions.base};

  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background.main};
    color: ${({ theme }) => theme.colors.primary.text};
  }

  @media (max-width: ${({ theme }) => theme.breakpoints.xl}) {
    text-align: center;
    padding: ${({ theme }) => theme.spacing[3]};
  }
`;

// ============= NAVBAR COMPONENT =============

// The menus that open as a list of sections, in the order the bar shows them
const SECTION_MENUS = ['operations', 'manage', 'setup'];

function Navbar({ user = null, logout }) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const [openDropdown, setOpenDropdown] = useState(null);
  const terms = usePlantTerms();
  // Every page with where the menus list it, as the modules declare them (server/modules/)
  const { pages, menus: menuLayout, isModuleOn, plantName, demoMode, look } = usePlantSettings();
  // How many outcomes of this person's own reports are new to them (the user menu's count)
  const myReports = useMyReports({ enabled: !!user && hasPermission(user, 'VIEW_LINES') });
  const { t } = useTranslation('nav');
  const { language, languages, canChoose, saveFailed, chooseLanguage } = useLanguage();
  const languageLabel = useLanguageLabel();
  const { mode: colorMode, setMode: setColorMode } = useColorMode();

  // How many notices this person has not read (the user menu's count)
  const notices = useNotices({ enabled: !!user });
  // ...and how much is waiting for them
  const waiting = useWaiting({ enabled: !!user });

  // The open lists, by menu, so a click anywhere else closes them
  const dropdownRefs = useRef({});

  // What the menus list for this person: an entry shows while its module is on and the
  // person may open the page it leads to
  const menus = useMemo(
    () => (user ? menusFor({ pages, menus: menuLayout, user, isModuleOn }) : {}),
    [pages, menuLayout, user, isModuleOn]
  );

  // An entry's words. Some name the plant's own words; "My reports" counts what is new.
  const entryLabel = useCallback((entry) => {
    if (entry.page === 'MyReports' && myReports.unseen > 0) return t('menu.myReportsNew', { count: myReports.unseen });
    if (entry.page === 'Notices' && notices.unread > 0) return t('menu.noticesNew', { count: notices.unread });
    if (entry.page === 'Waiting' && waiting.total > 0) return t('menu.waitingForMeCount', { count: waiting.total });
    return t(`menu.${entry.label}`, { line: terms.line, lines: terms.lines, toolings: terms.toolings, products: terms.products });
  }, [t, terms, myReports.unseen, notices.unread, waiting.total]);

  // Prevent body scroll when mobile menu is open
  useEffect(() => {
    if (isMenuOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isMenuOpen]);

  // Handle click outside to close dropdowns
  useEffect(() => {
    const handleClickOutside = (event) => {
      const clickedOutsideAll = Object.values(dropdownRefs.current).every(
        element => !element || !element.contains(event.target)
      );
      if (clickedOutsideAll) {
        setOpenDropdown(null);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Handlers
  const toggleMenu = useCallback(() => {
    setIsMenuOpen(prev => !prev);
    setOpenDropdown(null);
  }, []);

  const toggleDropdown = useCallback((dropdownName) => {
    setOpenDropdown(prev => prev === dropdownName ? null : dropdownName);
  }, []);

  const closeMenuAndDropdowns = useCallback(() => {
    setIsMenuOpen(false);
    setOpenDropdown(null);
  }, []);

  const getLogoLink = () => {
    // On the demo the logo leads back to the site, signed in or not
    if (demoMode) return '/';
    if (!user) return '/login';
    if (hasPermission(user, 'VIEW_DASHBOARD')) return '/dashboard';
    return '/profile';
  };

  // ============= RENDER =============

  return (
    <StyledNavbar>
      <NavContent>
        <Logo to={getLogoLink()}>
          <AppLogo />
          {/* The plant's own logo, where it has one, beside its name */}
          {user && look?.logo && <PlantLogo src={look.logo} alt="" />}
          {user && plantName && <PlantName>{plantName}</PlantName>}
        </Logo>

        <MenuButton onClick={toggleMenu} aria-label={t('menu.toggleMenu')} aria-expanded={isMenuOpen}>
          {isMenuOpen ? <X size={24} /> : <Menu size={24} />}
        </MenuButton>

        <NavLinks $isOpen={isMenuOpen}>
          {user ? (
            <>
              {/* ============= THE MENUS THAT OPEN AS A LIST ============= */}
              {SECTION_MENUS.map(name => menus[name]?.length > 0 && (
                <DropdownContainer key={name} ref={(element) => { dropdownRefs.current[name] = element; }}>
                  <DropdownButton
                    onClick={() => toggleDropdown(name)}
                    data-open={openDropdown === name}
                    aria-expanded={openDropdown === name}
                  >
                    {t(`menu.${name}`)}
                    <ChevronDown size={16} />
                  </DropdownButton>

                  {openDropdown === name && (
                    <DropdownContent>
                      {menus[name].map(({ section, entries }, index) => (
                        <React.Fragment key={section}>
                          <DropdownSection $first={index === 0}>{t(`menu.${section}`)}</DropdownSection>
                          {entries.map(entry => (
                            <DropdownLink key={entry.to} to={entry.to} onClick={closeMenuAndDropdowns}>
                              {entryLabel(entry)}
                            </DropdownLink>
                          ))}
                        </React.Fragment>
                      ))}
                    </DropdownContent>
                  )}
                </DropdownContainer>
              ))}

              {/* ============= LINKS ON THE BAR ITSELF ============= */}
              {(menus.bar || []).map(entry => (
                <NavLink key={entry.to} to={entry.to} onClick={closeMenuAndDropdowns}>
                  {entryLabel(entry)}
                </NavLink>
              ))}

              {/* ============= USER DROPDOWN ============= */}
              <DropdownContainer ref={(element) => { dropdownRefs.current.user = element; }}>
                <DropdownButton
                  onClick={() => toggleDropdown('user')}
                  data-open={openDropdown === 'user'}
                  aria-expanded={openDropdown === 'user'}
                >
                  {user.name ? user.name.split(' ')[0] : t('menu.account')}
                  <ChevronDown size={16} />
                </DropdownButton>

                {openDropdown === 'user' && (
                  <DropdownContent $alignRight>
                    {/* The person's own pages: their reports, their numbers, their training */}
                    {(menus.user || []).map(entry => (
                      <DropdownLink key={entry.to} to={entry.to} onClick={closeMenuAndDropdowns}>
                        {entryLabel(entry)}
                      </DropdownLink>
                    ))}

                    {canChoose && (
                      <>
                        <DropdownSection>{t('common:language.label')}</DropdownSection>
                        {languages.map(option => (
                          <DropdownChoice
                            key={option.code}
                            type="button"
                            lang={option.code}
                            aria-pressed={option.code === language}
                            onClick={() => chooseLanguage(option.code)}
                          >
                            {languageLabel(option)}
                            {option.code === language && <Check size={14} aria-hidden="true" />}
                          </DropdownChoice>
                        ))}
                        {saveFailed && <DropdownNote role="alert">{t('common:language.saveFailed')}</DropdownNote>}
                      </>
                    )}
                    {/* Light or dark, kept in this browser: a shared tablet and a phone at
                        2 a.m. want different things */}
                    <DropdownSection>{t('common:appearance.label')}</DropdownSection>
                    {COLOR_MODES.map(option => (
                      <DropdownChoice
                        key={option}
                        type="button"
                        aria-pressed={option === colorMode}
                        onClick={() => setColorMode(option)}
                      >
                        {t(`common:appearance.${option}`)}
                        {option === colorMode && <Check size={14} aria-hidden="true" />}
                      </DropdownChoice>
                    ))}
                    <DropdownDivider />
                    <DropdownLink to="/profile" onClick={closeMenuAndDropdowns}>
                      {t('menu.profile')}
                    </DropdownLink>
                    <DropdownLogoutButton type="button" onClick={() => { closeMenuAndDropdowns(); setShowAbout(true); }}>
                      {t('about.menu')}
                    </DropdownLogoutButton>
                    <DropdownLogoutButton onClick={() => {
                      closeMenuAndDropdowns();
                      logout();
                    }}>
                      {t('menu.logout')}
                    </DropdownLogoutButton>
                  </DropdownContent>
                )}
              </DropdownContainer>
            </>
          ) : (
            <NavLink to="/login" onClick={closeMenuAndDropdowns}>
              {t('menu.login')}
            </NavLink>
          )}
        </NavLinks>
      </NavContent>
      {showAbout && <AboutModal onClose={() => setShowAbout(false)} />}
    </StyledNavbar>
  );
}

Navbar.propTypes = {
  user: PropTypes.shape({
    name: PropTypes.string.isRequired,
    permissions: PropTypes.array,
    primaryRole: PropTypes.oneOfType([
      PropTypes.string,
      PropTypes.shape({
        id: PropTypes.string,
        name: PropTypes.string,
        key: PropTypes.string
      })
    ]),
    role: PropTypes.string
  }),
  logout: PropTypes.func.isRequired,
};

export default Navbar;
