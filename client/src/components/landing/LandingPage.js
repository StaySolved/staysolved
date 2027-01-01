// client/src/components/landing/LandingPage.js
// The front page at "/" for visitors who aren't signed in, on the demo site only.
// A normal install has no landing page: it goes straight to sign-in (PublicOnly).
// Its sections: the pain, how it works, a
// two-minute tour of a demo plant, what it really takes, questions, and the
// app's own screens from the demo plant (ScreensSection.js). The words are in
// content.js and each plant's numbers in plants.js; the page's title and link previews
// come from the server (server/services/siteService.js).

// 1. React and React hooks
import React, { useState, useEffect } from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';

// 4. Icons
import { ArrowDown, ArrowRight, Mail } from 'lucide-react';

// 9. Local/child components
import {
  Checks,
  Chip,
  Container,
  Heading,
  Label,
  Lead,
  Muted,
  Page,
  PublicOnly,
  SectionIntro,
  SiteButton,
  SiteFooter,
  SiteHeader,
  SiteSection,
  TextLink,
  onPhone,
  useDemoInfo
} from './SiteLayout';
import ScreensSection from './ScreensSection';

// 10. Local constants/config
import { CONTACT_EMAIL } from '../../constants/app';
import { DEMO_PLANTS, plantFor } from './plants';
import { COST, FAQS, faqHeading, FINAL, HERO, HOW, LANDING_FAQ, PROBLEMS, TOUR } from './content';
import { pressable } from '../../utils/pressable';

// How long each of the hero's steps stays outlined
const STEP_MS = 2800;

// ==================== HERO ====================

const HeroInner = styled(Container)`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 56px;
  padding-top: 64px;
  padding-bottom: 80px;

  ${onPhone} {
    gap: 26px;
    padding-top: 26px;
    padding-bottom: ${({ theme }) => theme.spacing[10]};
  }
`;

const HeroText = styled.div`
  flex: 1 1 440px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 26px;

  ${onPhone} {
    gap: 18px;
  }
`;

const Eyebrow = styled.p`
  margin: 0;
  align-self: flex-start;
  padding: 7px 14px;
  border-radius: ${({ theme }) => theme.site.radius.pill};
  background: ${({ theme }) => theme.colors.site.surfaceStrong};
  font-size: ${({ theme }) => theme.site.fontSizes.caption};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  line-height: 1.3;
  color: ${({ theme }) => theme.colors.primary.main};

  ${onPhone} {
    padding: 6px 12px;
    font-size: ${({ theme }) => theme.site.fontSizes.label};
  }
`;

const DesktopOnly = styled.span`
  ${onPhone} {
    display: none;
  }
`;

const PhoneOnly = styled.span`
  display: none;

  ${onPhone} {
    display: inline;
  }
`;

const Headline = styled.h1`
  margin: 0;
  font-family: ${({ theme }) => theme.typography.fontFamily.siteHeading};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  font-size: ${({ theme }) => theme.site.fontSizes.hero};
  line-height: ${({ theme }) => theme.site.lineHeights.hero};
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.primary.main};

  ${onPhone} {
    font-size: ${({ theme }) => theme.site.fontSizes.heroPhone};
  }
`;

const HeroLead = styled.p`
  margin: 0;
  max-width: 34em;
  font-size: ${({ theme }) => theme.site.fontSizes.lead};
  line-height: ${({ theme }) => theme.site.lineHeights.body};
  color: ${({ theme }) => theme.colors.site.body};

  ${onPhone} {
    font-size: ${({ theme }) => theme.site.fontSizes.text};
    line-height: 1.5;
  }
`;

const HeroActions = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 20px;

  ${onPhone} {
    ${SiteButton} {
      flex: 1 1 100%;
      min-height: ${({ theme }) => theme.site.control.band};
    }
  }
`;

const InstallLink = styled(TextLink)`
  ${onPhone} {
    display: none;
  }
`;

const HeroChecks = styled.div`
  ${onPhone} {
    display: none;
  }
`;

const PhoneNote = styled(Muted)`
  display: none;
  text-align: center;

  ${onPhone} {
    display: block;
  }
`;

const HeroVisual = styled.div`
  flex: 1 1 520px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[3]};
  visibility: ${({ $ready }) => ($ready ? 'visible' : 'hidden')};

  ${onPhone} {
    flex-basis: 100%;
  }
`;

const Panel = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[4]};
  padding: 26px;
  border-radius: ${({ theme }) => theme.site.radius.hero};
  background: ${({ theme }) => theme.colors.site.surfaceStrong};

  ${onPhone} {
    padding: ${({ theme }) => theme.spacing[4]};
  }
`;

const StepCard = styled.div`
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: ${({ theme }) => theme.spacing[4]};
  padding: 18px 20px;
  border: 1px solid ${({ theme }) => theme.colors.site.line};
  border-radius: ${({ theme }) => theme.site.radius.card};
  background: ${({ theme }) => theme.colors.neutral.white};
  box-shadow: ${({ theme }) => theme.site.cardShadow};

  /* Phones show only the "Fix it" step, without the outline */
  ${onPhone} {
    display: ${({ $phone }) => ($phone ? 'flex' : 'none')};
    padding: ${({ theme }) => theme.spacing[4]};
  }
`;

const Ring = styled.span`
  position: absolute;
  inset: -3px;
  border: 3px solid ${({ theme }) => theme.colors.secondary.main};
  border-radius: ${({ theme }) => theme.site.radius.panel};
  pointer-events: none;

  ${onPhone} {
    display: none;
  }
`;

const StepNumber = styled.span`
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: ${({ theme }) => theme.colors.primary.main};
  color: ${({ theme }) => theme.colors.neutral.white};
  font-family: ${({ theme }) => theme.typography.fontFamily.siteHeading};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  font-size: ${({ theme }) => theme.site.fontSizes.text};
  line-height: 36px;
  text-align: center;

  ${onPhone} {
    display: none;
  }
`;

const StepBody = styled.div`
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[3]};
`;

const StepHead = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[3]};

  p {
    margin: 0;
    font-size: ${({ theme }) => theme.site.fontSizes.small};
    font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
    color: ${({ theme }) => theme.colors.primary.main};
  }

  span {
    font-weight: ${({ theme }) => theme.typography.fontWeights.regular};
    color: ${({ theme }) => theme.colors.site.muted};
  }

  p + p {
    font-size: ${({ theme }) => theme.site.fontSizes.label};
    color: ${({ theme }) => theme.colors.site.orangeText};
  }
`;

const Tiles = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const Tile = styled.span`
  padding: 10px 14px;
  border-radius: ${({ theme }) => theme.site.radius.button};
  border: 2px solid ${({ theme, $selected }) => ($selected ? theme.colors.secondary.main : theme.colors.site.line)};
  background: ${({ theme, $selected }) => ($selected ? theme.colors.site.orangeTint : theme.colors.site.surface)};
  font-size: ${({ theme }) => theme.site.fontSizes.caption};
  font-weight: ${({ theme, $selected }) => ($selected ? theme.typography.fontWeights.bold : theme.typography.fontWeights.semibold)};
  color: ${({ theme, $selected }) => ($selected ? theme.colors.primary.main : theme.colors.site.body)};
`;

const SeenBefore = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 14px 16px;
  border-radius: ${({ theme }) => theme.site.radius.button};
  background: ${({ theme }) => theme.colors.site.navyTint};

  p {
    margin: 0;
    font-size: ${({ theme }) => theme.site.fontSizes.caption};
    color: ${({ theme }) => theme.colors.site.body};
  }

  p:first-child {
    font-size: ${({ theme }) => theme.site.fontSizes.base};
    font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
    color: ${({ theme }) => theme.colors.primary.main};
  }
`;

const UseFix = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;

  span:first-child {
    padding: 9px 14px;
    border-radius: 8px;
    background: ${({ theme }) => theme.colors.primary.main};
    color: ${({ theme }) => theme.colors.neutral.white};
    font-size: ${({ theme }) => theme.site.fontSizes.caption};
    font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  }

  span + span {
    font-size: ${({ theme }) => theme.site.fontSizes.label};
    color: ${({ theme }) => theme.colors.site.muted};

    ${onPhone} {
      display: none;
    }
  }
`;

const Bars = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const BarRow = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[3]};
  font-size: ${({ theme }) => theme.site.fontSizes.label};

  > span {
    flex: none;
    width: 170px;
    font-weight: ${({ theme, $top }) => ($top ? theme.typography.fontWeights.bold : theme.typography.fontWeights.regular)};
    color: ${({ theme, $top }) => ($top ? theme.colors.primary.main : theme.colors.site.body)};
  }
`;

const BarTrack = styled.div`
  flex: 1 1 auto;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  color: ${({ theme }) => theme.colors.primary.main};
  white-space: nowrap;
`;

const Bar = styled.div`
  width: ${({ $width }) => $width}%;
  height: 14px;
  border-radius: 4px;
  background: ${({ theme, $top }) => ($top ? theme.colors.secondary.main : theme.colors.site.barMuted)};
`;

const StepText = styled.p`
  margin: 0;
  font-size: ${({ theme }) => theme.site.fontSizes.caption};
  color: ${({ theme }) => theme.colors.site.body};
`;

const Source = styled(Muted)`
  padding-left: 6px;
  font-size: ${({ theme }) => theme.site.fontSizes.label};

  ${onPhone} {
    display: none;
  }
`;

/**
 * Which of the hero's steps is outlined: each in turn every 2.8 s. It stays on the first
 * with reduced motion, and pauses while the tab is hidden.
 */
function useStepLoop(count) {
  const [active, setActive] = useState(0);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    let timer = null;
    const start = () => {
      if (!timer && !document.hidden) timer = setInterval(() => setActive(step => (step + 1) % count), STEP_MS);
    };
    const stop = () => { clearInterval(timer); timer = null; };
    const onVisibility = () => (document.hidden ? stop() : start());
    start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => { stop(); document.removeEventListener('visibilitychange', onVisibility); };
  }, [count]);
  return active;
}

/** The three-step picture: report it, fix it, fix it for good, with the plant's own data */
function HeroPicture({ plant, ready }) {
  useTranslation('site'); // its words come from plants.js
  const active = useStepLoop(3);
  const { report, fix, forGood } = plant.hero;
  const [reportStep, fixStep, forGoodStep] = HERO.steps;
  const head = (step, person) => (
    <StepHead>
      <p>{step.title} <span>· {person}</span></p>
      <p>{step.tag}</p>
    </StepHead>
  );
  return (
    <HeroVisual $ready={ready}>
      <Panel role="img" aria-label={plant.hero.label}>
        <StepCard>
          {active === 0 && <Ring aria-hidden="true" />}
          <StepNumber>1</StepNumber>
          <StepBody>
            {head(reportStep, report.person)}
            <Tiles>
              {report.tiles.map((tile, i) => <Tile key={tile} $selected={i === report.selected}>{tile}</Tile>)}
            </Tiles>
          </StepBody>
        </StepCard>
        <StepCard $phone>
          {active === 1 && <Ring aria-hidden="true" />}
          <StepNumber>2</StepNumber>
          <StepBody>
            {head(fixStep, fix.person)}
            <SeenBefore>
              <p>{fix.finding}</p>
              <p>{fix.usual}</p>
            </SeenBefore>
            {fix.held && (
              <UseFix>
                <span>{HERO.useFix}</span>
                <span>{HERO.useFixNote}</span>
              </UseFix>
            )}
          </StepBody>
        </StepCard>
        <StepCard>
          {active === 2 && <Ring aria-hidden="true" />}
          <StepNumber>3</StepNumber>
          <StepBody>
            {head(forGoodStep, forGood.person)}
            <Bars>
              {forGood.bars.map((bar, i) => (
                <BarRow key={bar.label} $top={i === 0}>
                  <span>{bar.label}</span>
                  <BarTrack>
                    <Bar $width={bar.width} $top={i === 0} />
                    {bar.value}
                  </BarTrack>
                </BarRow>
              ))}
            </Bars>
            <StepText>{forGood.caption}</StepText>
          </StepBody>
        </StepCard>
      </Panel>
      <Source>{HERO.source} {plant.name}</Source>
    </HeroVisual>
  );
}

HeroPicture.propTypes = {
  plant: PropTypes.shape({
    name: PropTypes.string.isRequired,
    hero: PropTypes.object.isRequired
  }).isRequired,
  ready: PropTypes.bool
};

// ==================== SOUND FAMILIAR ====================

const CardRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ $gap = '20px' }) => $gap};
`;

const ProblemCard = styled.div`
  flex: 1 1 250px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[4]};
  padding: ${({ theme }) => theme.site.gutter};
  border-radius: ${({ theme }) => theme.site.radius.card};
  background: ${({ theme }) => theme.colors.neutral.white};

  p {
    margin: 0;
    font-size: ${({ theme }) => theme.site.fontSizes.card};
    line-height: ${({ theme }) => theme.site.lineHeights.card};
    font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
    color: ${({ theme }) => theme.colors.primary.main};
  }
`;

const IconTile = styled.span`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: ${({ theme }) => theme.site.radius.tile};
  background: ${({ theme }) => theme.colors.site.orangeTint};
  color: ${({ theme }) => theme.colors.site.orangeText};
`;

const NavyStrip = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.site.gutter};
  padding: 28px 32px;
  border-radius: ${({ theme }) => theme.site.radius.panel};
  background: ${({ theme }) => theme.colors.primary.main};

  p {
    flex: 1 1 520px;
    margin: 0;
    font-size: ${({ theme }) => theme.site.fontSizes.lead};
    line-height: 1.5;
    color: ${({ theme }) => theme.colors.neutral.white};
  }

  ${onPhone} {
    padding: ${({ theme }) => theme.site.gutter};

    p {
      font-size: ${({ theme }) => theme.site.fontSizes.sectionLead};
    }
  }
`;

// ==================== HOW IT WORKS ====================

const HowCard = styled.div`
  flex: 1 1 300px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 28px;
  border: 1px solid ${({ theme }) => theme.colors.site.line};
  border-radius: ${({ theme }) => theme.site.radius.panel};

  h3 {
    margin: 0;
    font-family: ${({ theme }) => theme.typography.fontFamily.siteHeading};
    font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
    font-size: ${({ theme }) => theme.site.fontSizes.step};
    line-height: ${({ theme }) => theme.site.lineHeights.step};
    color: ${({ theme }) => theme.colors.primary.main};
  }

  ${onPhone} {
    padding: ${({ theme }) => theme.site.gutter};
  }
`;

const HowHead = styled.div`
  display: flex;
  align-items: center;
  gap: 14px;
`;

const HowNumber = styled.span`
  flex: none;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: ${({ theme }) => theme.colors.secondary.main};
  color: ${({ theme }) => theme.colors.primary.main};
  font-family: ${({ theme }) => theme.typography.fontFamily.siteHeading};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  font-size: ${({ theme }) => theme.site.fontSizes.lead};
  line-height: 44px;
  text-align: center;
`;

const Who = styled.p`
  margin: 0;
  font-size: ${({ theme }) => theme.site.fontSizes.small};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.site.muted};
`;

const Body = styled.p`
  margin: 0;
  font-size: ${({ theme, $size = 'text' }) => theme.site.fontSizes[$size]};
  line-height: ${({ theme }) => theme.site.lineHeights.body};
  color: ${({ theme }) => theme.colors.site.body};
`;

const Divided = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 20px;
  padding-top: ${({ theme }) => theme.site.gutter};
  border-top: 1px solid ${({ theme }) => theme.colors.site.line};

  ${Body} {
    flex: 1 1 520px;
  }
`;

// ==================== THE TOUR ====================

const Pills = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
`;

const Stops = styled.ol`
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[4]};

  li {
    flex: 1 1 240px;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: ${({ theme }) => theme.spacing[3]};
    padding: 22px;
    border-radius: ${({ theme }) => theme.site.radius.card};
    background: ${({ theme }) => theme.colors.neutral.white};
  }
`;

const StopLabel = styled(Label)`
  letter-spacing: 0.06em;

  span {
    font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
    letter-spacing: 0;
    color: ${({ theme }) => theme.colors.site.muted};
  }
`;

const Finding = styled.p`
  margin: 0;
  font-family: ${({ theme }) => theme.typography.fontFamily.siteHeading};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  font-size: ${({ theme }) => theme.site.fontSizes.finding};
  line-height: ${({ theme }) => theme.site.lineHeights.finding};
  color: ${({ theme }) => theme.colors.primary.main};
`;

const TourActions = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 18px;
`;

const Others = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;

  > span {
    font-size: ${({ theme }) => theme.site.fontSizes.small};
    color: ${({ theme }) => theme.colors.site.muted};
  }
`;

/**
 * The tour section: the plant's four stops, "Start the tour as the plant manager" and a
 * chip for each other role. With more than one live demo plant, pills switch between
 * them; another plant's buttons sign in on its own site (?signin=, see LandingPage).
 */
function TourSection({ demo, onSignIn }) {
  const { t } = useTranslation('site');
  const here = demo?.plant?.key || DEMO_PLANTS[0].key;
  const [selectedKey, setSelectedKey] = useState(null);
  const sites = demo?.sites || {};
  const live = DEMO_PLANTS.filter(p => p.key === here || sites[p.key]);
  const plant = plantFor(selectedKey || here);
  const elsewhere = plant.key !== here && sites[plant.key];
  const ready = Boolean(demo?.enabled);

  const roleLink = (role, tour) => `${sites[plant.key]}/?signin=${role}${tour ? '&tour=1' : ''}`;
  const others = Object.entries(plant.roles).filter(([role]) => role !== 'plant_manager'
    && (elsewhere || demo?.logins?.some(l => l.role === role)));

  return (
    <SiteSection id="tour" $surface>
      <Container>
        <SectionIntro $wide>
          <Heading>{TOUR.heading}</Heading>
          <Lead>{plant.lead}</Lead>
        </SectionIntro>

        {live.length > 1 && (
          <Pills role="group" aria-label={t('landingPage.demoPlants')}>
            {live.map(p => (
              <Chip key={p.key} type="button" $selected={p.key === plant.key} aria-pressed={p.key === plant.key} {...pressable(() => setSelectedKey(p.key))}>
                {p.name}
              </Chip>
            ))}
          </Pills>
        )}

        <Stops>
          {plant.tourStops.map((stop, i) => (
            <li key={stop.label}>
              <StopLabel>{t('landingPage.stop', { value: i + 1 })} <span>· {stop.label}</span></StopLabel>
              <Finding>{stop.finding}</Finding>
            </li>
          ))}
        </Stops>

        <TourActions>
          {elsewhere ? (
            <SiteButton as="a" href={roleLink('plant_manager', true)}>{TOUR.start}<ArrowRight size={20} strokeWidth={2.4} aria-hidden="true" /></SiteButton>
          ) : (
            <SiteButton type="button" disabled={!ready} onClick={() => onSignIn('plant_manager', { tour: true })}>
              {TOUR.start}<ArrowRight size={20} strokeWidth={2.4} aria-hidden="true" />
            </SiteButton>
          )}
          <Others>
            <span>{TOUR.others}</span>
            {others.map(([role, info]) => (elsewhere ? (
              <Chip key={role} as="a" href={roleLink(role)}>{info.short}</Chip>
            ) : (
              <Chip key={role} type="button" disabled={!ready} {...pressable(() => onSignIn(role))}>{info.short}</Chip>
            )))}
          </Others>
          <Muted>{TOUR.note}</Muted>
        </TourActions>
      </Container>
    </SiteSection>
  );
}

TourSection.propTypes = {
  demo: PropTypes.shape({
    enabled: PropTypes.bool,
    plant: PropTypes.shape({ key: PropTypes.string }),
    logins: PropTypes.arrayOf(PropTypes.shape({ role: PropTypes.string })),
    sites: PropTypes.objectOf(PropTypes.string)
  }),
  onSignIn: PropTypes.func.isRequired
};

// ==================== WHAT IT TAKES ====================

const CostCard = styled.div`
  flex: 1 1 250px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[3]};
  padding: ${({ $highlight }) => ($highlight ? '23px' : '24px')};
  border: ${({ $highlight }) => ($highlight ? '2px' : '1px')} solid ${({ theme, $highlight }) => ($highlight ? theme.colors.secondary.main : theme.colors.site.line)};
  border-radius: ${({ theme }) => theme.site.radius.card};

  svg {
    color: ${({ theme, $highlight }) => ($highlight ? theme.colors.site.orangeText : theme.colors.primary.main)};
  }

  h3 {
    margin: 0;
    font-size: ${({ theme }) => theme.site.fontSizes.card};
    font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
    color: ${({ theme }) => theme.colors.primary.main};
  }
`;

const HelpRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 20px;

  p {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0;
    font-size: ${({ theme }) => theme.site.fontSizes.base};
    color: ${({ theme }) => theme.colors.site.body};
  }

  p > svg {
    flex-shrink: 0;
    color: ${({ theme }) => theme.colors.primary.main};
  }

  p a {
    font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
    color: ${({ theme }) => theme.colors.primary.main};
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  p a:hover {
    color: ${({ theme }) => theme.colors.site.orangeText};
  }
`;

// ==================== QUESTIONS ====================

const Faq = styled.div`
  display: flex;
  flex-direction: column;
  padding: 4px ${({ theme }) => theme.site.gutter};
  border-radius: ${({ theme }) => theme.site.radius.card};
  background: ${({ theme }) => theme.colors.neutral.white};

  details {
    padding: 18px 0;
    border-bottom: 1px solid ${({ theme }) => theme.colors.site.line};
  }

  details:last-child {
    border-bottom: 0;
  }

  summary {
    cursor: pointer;
    font-size: ${({ theme }) => theme.site.fontSizes.sectionLead};
    font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
    color: ${({ theme }) => theme.colors.primary.main};
  }

  details p {
    margin: 12px 0 0;
    font-size: ${({ theme }) => theme.site.fontSizes.base};
    line-height: ${({ theme }) => theme.site.lineHeights.answer};
    color: ${({ theme }) => theme.colors.site.body};
  }

  ${onPhone} {
    padding: 4px ${({ theme }) => theme.spacing[4]};
  }
`;

// ==================== FINAL BAND ====================

const Band = styled.section`
  background: ${({ theme }) => theme.colors.primary.main};
`;

const BandInner = styled(Container)`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 18px;
  padding-top: ${({ theme }) => theme.site.bandPadding};
  padding-bottom: ${({ theme }) => theme.site.bandPadding};
  text-align: center;
`;

const BandActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 14px;
  margin-top: ${({ theme }) => theme.spacing[2]};
`;

// ==================== COMPONENT ====================

/** The landing page's questions, in the person's language */
const landingFaqs = () => LANDING_FAQ.map(id => FAQS.find(f => f.id === id)).filter(Boolean);

function LandingPage() {
  // Re-render when the site's words load or the language changes (content.js and plants.js read them)
  useTranslation('site');
  const demo = useDemoInfo();
  const { hash } = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const signInRole = searchParams.get('signin');
  const startTour = searchParams.get('tour') === '1';
  const githubUrl = demo?.githubUrl || '';
  const plant = plantFor(demo?.plant?.key);

  /** Sign in as one of this plant's people, in one click (Login.js signs in on arrival) */
  const signIn = (role, { tour = false } = {}) => {
    const login = demo?.logins?.find(l => l.role === role);
    if (!login) return;
    navigate('/login', { state: { demoLogin: { email: login.email, password: demo.password, ...(tour && { tour: true }) } } });
  };

  /**
   * "Take the 2-minute tour" starts it: signs in as the plant manager with the tour on, one
   * click from anywhere.
   * Until the demo's details arrive, the link scrolls to the tour section as before.
   */
  const startPlantManagerTour = (event) => {
    if (!demo?.logins?.some(l => l.role === 'plant_manager')) return;
    event.preventDefault();
    signIn('plant_manager', { tour: true });
  };

  // Links like /#tour scroll to their section once the page is there
  useEffect(() => {
    if (!hash) return;
    document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash, demo]);

  // Arriving from another demo plant's page (?signin=<role>, &tour=1): sign in here
  useEffect(() => {
    if (!signInRole || !demo?.enabled) return;
    const login = demo.logins.find(l => l.role === signInRole);
    if (login) {
      navigate('/login', {
        replace: true,
        state: { demoLogin: { email: login.email, password: demo.password, ...(startTour && { tour: true }) } }
      });
    }
  }, [signInRole, startTour, demo, navigate]);

  return (
    <PublicOnly demo={demo}>
      <Page>
        <SiteHeader githubUrl={githubUrl} />

        <main>
          <section id="top">
            <HeroInner>
              <HeroText>
                <Eyebrow>
                  <DesktopOnly>{HERO.eyebrow}</DesktopOnly>
                  <PhoneOnly>{HERO.eyebrowPhone}</PhoneOnly>
                </Eyebrow>
                <Headline>{HERO.headline}</Headline>
                <HeroLead>{HERO.lead}</HeroLead>
                <HeroActions>
                  <SiteButton as="a" href="#tour" onClick={startPlantManagerTour}>
                    {HERO.cta}<ArrowRight size={20} strokeWidth={2.4} aria-hidden="true" />
                  </SiteButton>
                  <InstallLink to="/install" $weight="medium">{HERO.install}</InstallLink>
                </HeroActions>
                <HeroChecks><Checks items={HERO.checks} /></HeroChecks>
                <PhoneNote>{HERO.phoneNote}</PhoneNote>
              </HeroText>
              <HeroPicture plant={plant} ready={Boolean(demo)} />
            </HeroInner>
          </section>

          <SiteSection id="problem" $surface>
            <Container>
              <SectionIntro>
                <Heading>{PROBLEMS.heading}</Heading>
                <Lead>{PROBLEMS.lead}</Lead>
              </SectionIntro>
              <CardRow>
                {PROBLEMS.cards.map(({ icon: Icon, text }) => (
                  <ProblemCard key={text}>
                    <IconTile><Icon size={22} aria-hidden="true" /></IconTile>
                    <p>{text}</p>
                  </ProblemCard>
                ))}
              </CardRow>
              <NavyStrip>
                <p>{PROBLEMS.strip}</p>
                <TextLink as="a" href="#how" $onNavy>
                  {PROBLEMS.stripLink}<ArrowDown size={18} strokeWidth={2.4} aria-hidden="true" />
                </TextLink>
              </NavyStrip>
            </Container>
          </SiteSection>

          <SiteSection id="how" $gap="40px">
            <Container>
              <SectionIntro>
                <Heading>{HOW.heading}</Heading>
                <Lead>{HOW.lead}</Lead>
              </SectionIntro>
              <CardRow $gap="24px">
                {HOW.steps.map((step, i) => (
                  <HowCard key={step.title}>
                    <HowHead>
                      <HowNumber>{i + 1}</HowNumber>
                      <Label>{step.label}</Label>
                    </HowHead>
                    <h3>{step.title}</h3>
                    <Who>{step.who}</Who>
                    <Body>{step.text}</Body>
                  </HowCard>
                ))}
              </CardRow>
              <Divided>
                <Body $size="base">{HOW.also}</Body>
                <TextLink as="a" href="#tour">
                  {HOW.next}<ArrowDown size={18} strokeWidth={2.4} aria-hidden="true" />
                </TextLink>
              </Divided>
            </Container>
          </SiteSection>

          <ScreensSection plant={plant} ready={Boolean(demo)} />

          <TourSection demo={demo} onSignIn={signIn} />

          <SiteSection id="cost">
            <Container>
              <SectionIntro $wide>
                <Heading>{COST.heading}</Heading>
                <Lead>{COST.lead}</Lead>
              </SectionIntro>
              <CardRow>
                {COST.cards.map(({ icon: Icon, title, text, highlight }) => (
                  <CostCard key={title} $highlight={highlight}>
                    <Icon size={28} strokeWidth={1.8} aria-hidden="true" />
                    <h3>{title}</h3>
                    <Body $size="base">{text}</Body>
                  </CostCard>
                ))}
              </CardRow>
              <Checks items={COST.checks} boxed />
              <HelpRow>
                <SiteButton as={Link} to="/install" $variant="navy" $size="install">
                  {COST.install}<ArrowRight size={18} strokeWidth={2.4} aria-hidden="true" />
                </SiteButton>
                <p>
                  <Mail size={20} aria-hidden="true" />
                  <span>{COST.helpBefore} <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>{COST.helpAfter}</span>
                </p>
              </HelpRow>
            </Container>
          </SiteSection>

          <SiteSection id="faq" $surface $gap="28px">
            <Container $narrow>
              <Heading>{faqHeading()}</Heading>
              <Faq>
                {landingFaqs().map((item, i) => (
                  <details key={item.id} open={i === 0}>
                    <summary>{item.q}</summary>
                    <p>{item.a}</p>
                  </details>
                ))}
              </Faq>
            </Container>
          </SiteSection>

          <Band>
            <BandInner>
              <Heading $onNavy>{FINAL.heading}</Heading>
              <Lead $onNavy>{FINAL.lead}</Lead>
              <BandActions>
                <SiteButton as="a" href="#tour" $size="band" onClick={startPlantManagerTour}>{FINAL.tour}</SiteButton>
                <SiteButton as={Link} to="/install" $variant="outline" $size="band">{FINAL.install}</SiteButton>
              </BandActions>
            </BandInner>
          </Band>
        </main>

        <SiteFooter githubUrl={githubUrl} />
      </Page>
    </PublicOnly>
  );
}

export default LandingPage;
