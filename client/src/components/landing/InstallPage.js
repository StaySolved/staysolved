// client/src/components/landing/InstallPage.js
// The install guide at /install on the demo site, in the public pages' design: what you need, the four steps to run
// StaySolved with Docker, how to make it reachable, and how to keep it running. The full
// guide is the README in the repository; this page gets people started and links there.

// 1. React and React hooks
import React from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

// 4. Icons
import { ArrowRight, Cpu, Github, Globe, HardDrive, Monitor, ShieldCheck, Sparkles } from 'lucide-react';

// 9. Local/child components
import {
  Command,
  Container,
  Heading,
  Lead,
  Muted,
  Page,
  PublicOnly,
  SiteButton,
  SiteFooter,
  SiteHeader,
  SiteSection,
  repoUrl,
  useDemoInfo
} from './SiteLayout';

// 10. Local constants/config
import { APP_NAME } from '../../constants/app';

// ==================== STYLED COMPONENTS ====================

const Needs = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: ${({ theme }) => theme.spacing[3]};

  @media (min-width: ${({ theme }) => theme.breakpoints.md}) {
    grid-template-columns: repeat(3, 1fr);
  }

  li {
    display: flex;
    gap: ${({ theme }) => theme.spacing[3]};
    padding: 20px;
    border-radius: ${({ theme }) => theme.site.radius.card};
    background: ${({ theme }) => theme.colors.site.surface};
    font-size: ${({ theme }) => theme.site.fontSizes.small};
    line-height: ${({ theme }) => theme.site.lineHeights.body};
    color: ${({ theme }) => theme.colors.site.body};
  }

  strong {
    color: ${({ theme }) => theme.colors.primary.main};
  }

  svg {
    flex-shrink: 0;
    color: ${({ theme }) => theme.colors.site.orangeText};
  }
`;

const Steps = styled.ol`
  list-style: none;
  margin: 0;
  padding: 0;
  counter-reset: step;
  display: grid;
  gap: ${({ theme }) => theme.spacing[6]};

  > li {
    counter-increment: step;
    position: relative;
    min-width: 0;
    padding-left: 60px;
  }

  > li > * + * {
    margin-top: ${({ theme }) => theme.spacing[3]};
  }

  > li::before {
    content: counter(step);
    position: absolute;
    left: 0;
    top: 0;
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
  }

  h3 {
    margin: 10px 0 0;
    font-size: ${({ theme }) => theme.site.fontSizes.card};
    font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
    color: ${({ theme }) => theme.colors.primary.main};
  }

  p {
    margin: 0;
    font-size: ${({ theme }) => theme.site.fontSizes.base};
    line-height: ${({ theme }) => theme.site.lineHeights.body};
    color: ${({ theme }) => theme.colors.site.body};
  }

  strong {
    color: ${({ theme }) => theme.colors.primary.main};
  }
`;

const Topic = styled.div`
  h3 {
    display: flex;
    align-items: center;
    gap: ${({ theme }) => theme.spacing[2]};
    margin: 0 0 ${({ theme }) => theme.spacing[2]};
    font-size: ${({ theme }) => theme.site.fontSizes.card};
    font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
    color: ${({ theme }) => theme.colors.primary.main};
  }

  h3 svg {
    color: ${({ theme }) => theme.colors.site.orangeText};
  }

  p, li {
    font-size: ${({ theme }) => theme.site.fontSizes.base};
    line-height: ${({ theme }) => theme.site.lineHeights.body};
    color: ${({ theme }) => theme.colors.site.body};
  }

  p, ul {
    margin: 0 0 ${({ theme }) => theme.spacing[3]};
  }

  ul {
    list-style: disc;
    padding-left: ${({ theme }) => theme.spacing[5]};
  }

  > div + p {
    margin-top: ${({ theme }) => theme.spacing[3]};
  }

  /* Inline code in sentences; the command boxes style their own */
  p code, li code {
    padding: 1px 4px;
    border-radius: ${({ theme }) => theme.borderRadius.base};
    background: ${({ theme }) => theme.colors.site.surface};
    font-family: ${({ theme }) => theme.typography.fontFamily.mono};
    font-size: 0.9em;
    overflow-wrap: anywhere;
  }
`;

const Actions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
`;

// ==================== CONTENT ====================

function Step({ title, children }) {
  return (
    <li>
      <h3>{title}</h3>
      {children}
    </li>
  );
}

Step.propTypes = {
  title: PropTypes.string.isRequired,
  children: PropTypes.node.isRequired
};

// ==================== COMPONENT ====================

function InstallPage() {
  const { t } = useTranslation('site');
  const demo = useDemoInfo();
  const githubUrl = demo?.githubUrl || '';

  return (
    <PublicOnly demo={demo}>
      <Page>
        <SiteHeader githubUrl={githubUrl} />

        <main>
          <SiteSection>
            <Container $narrow>
              <Heading as="h1">{t('installPage.runOnYourOwnServer', { aPP_NAME: APP_NAME })}</Heading>
              <Lead>
                {t('installPage.oneDockerCommandStartsThe')}
              </Lead>
              <Needs aria-label={t('installPage.whatYouNeed')}>
                <li><Cpu size={22} aria-hidden="true" /><span><strong>{t('installPage.aComputerWithDocker')}</strong> {t('installPage.linuxWindowsOrMacosWith')}</span></li>
                <li><HardDrive size={22} aria-hidden="true" /><span><strong>{t('installPage.n2CpuCores2Gb')}</strong> {t('installPage.and10GbOfDisk')}</span></li>
                <li><Sparkles size={22} aria-hidden="true" /><span><strong>{t('installPage.about10Minutes')}</strong> {t('installPage.noOtherServicesNeeded')}</span></li>
              </Needs>
            </Container>
          </SiteSection>

          <SiteSection $surface>
            <Container $narrow>
              <Heading>{t('installPage.installInFourSteps')}</Heading>
              <Steps>
                <Step title={t('installPage.getTheCode')}>
                  <Command label={t('installPage.downloadTheCode')}>{t('installPage.cloneCommands', { githubUrl: repoUrl(githubUrl) })}</Command>
                </Step>
                <Step title={t('installPage.setYourSecret')}>
                  <p>
                    {t('installPage.copyTheSettingsFileThen')} <strong>{t('installPage.jwtSecret')}</strong> {t('installPage.inItToALong')}
                  </p>
                  <Command label={t('installPage.createTheSettingsFile')}>{t('installPage.cpServerEnvExampleServer')}</Command>
                </Step>
                <Step title={t('installPage.startIt')}>
                  <Command label={t('installPage.startTheAppAndIts')}>{t('installPage.pullAndStart')}</Command>
                  <p>
                    {t('installPage.firstStart')}{' '}
                    <strong>{t('installPage.httpLocalhost5000')}</strong>{t('installPage.orTheServerSAddress')}
                  </p>
                </Step>
                <Step title={t('installPage.createTheFirstAdministrator')}>
                  <p>
                    {t('installPage.theSignInPageAsks')} <code>{t('installPage.dockerComposeLogsApp')}</code>{t('installPage.aShortSetupThen')}
                  </p>
                </Step>
              </Steps>
            </Container>
          </SiteSection>

          <SiteSection>
            <Container $narrow>
              <Topic>
                <h3><Sparkles size={20} aria-hidden="true" /> {t('installPage.lookAroundTheDemoPlant')}</h3>
                <p>
                  {t('installPage.loadTheDemoPlant')}
                </p>
                <Command label={t('installPage.loadAndOpenTheDemo')}>{t('installPage.dockerComposeRunRmApp')}</Command>
                <p>
                  {t('installPage.run')} <code>{t('installPage.dockerComposeUpD')}</code> {t('installPage.againToGoBackTo')} <code>{t('installPage.packMedical')}</code> {t('installPage.or')} <code>{t('installPage.automotive')}</code>{t('installPage.toTheFirstCommandAnd')} <code>{t('installPage.medicalDatabase')}</code> {t('installPage.or')} <code>{t('installPage.automotiveDatabase')}</code>).
                </p>
              </Topic>

              <Topic>
                <h3><Globe size={20} aria-hidden="true" /> {t('installPage.reachItFromAnywhere')}</h3>
                <p>
                  {t('installPage.onThePlantNetworkPeople')} <code>{t('installPage.httpServerAddress5000')}</code>{t('installPage.toUseItOverThe')}
                </p>
                <Command label={t('installPage.caddyfile')}>{t('installPage.caddyfileExample')}</Command>
              </Topic>

              <Topic>
                <h3><ShieldCheck size={20} aria-hidden="true" /> {t('installPage.keepItSafeAndUp')}</h3>
                <ul>
                  <li>{t('installPage.useHttpsForAnythingOutside')} <code>{t('installPage.jwtSecret')}</code>.</li>
                  <li>{t('installPage.updateWith')} <code>{t('installPage.gitPull')}</code>, <code>{t('installPage.dockerComposePullApp')}</code> {t('installPage.and')} <code>{t('installPage.dockerComposeUpD')}</code>. {t('installPage.goBack')}</li>
                  <li>{t('installPage.backUpWith')}</li>
                </ul>
                <Command label={t('installPage.backUpTheDatabase')}>{t('installPage.backupCommands')}</Command>
              </Topic>

              <Topic>
                <h3><Monitor size={20} aria-hidden="true" /> {t('installPage.onWindows')}</h3>
                <p>
                  {t('installPage.onAWindows10Or')}
                </p>
              </Topic>

              <Topic>
                <h3><Sparkles size={20} aria-hidden="true" /> {t('installPage.optionalExtras')}</h3>
                <p>
                  {t('installPage.eachOneSwitchesOnWhen')} <code>{t('installPage.serverEnv')}</code>{t('installPage.merlinTheAiAssistantAn')}
                </p>
              </Topic>

              <Muted>
                {t('installPage.theReadmeInTheRepository')}
              </Muted>
              <Actions>
                {githubUrl && (
                  <SiteButton as="a" href={githubUrl} target="_blank" rel="noopener noreferrer" $variant="navy" $size="install">
                    <Github size={18} aria-hidden="true" /> {t('installPage.readTheFullGuideOn')}
                  </SiteButton>
                )}
                <SiteButton as={Link} to="/#tour" $variant="outlineNavy" $size="install">
                  {t('installPage.tryTheLiveDemoFirst')} <ArrowRight size={18} aria-hidden="true" />
                </SiteButton>
              </Actions>
            </Container>
          </SiteSection>
        </main>

        <SiteFooter githubUrl={githubUrl} />
      </Page>
    </PublicOnly>
  );
}

export default InstallPage;
