// client/src/components/app/AboutInstall/index.js
// About this install (the server's services/installService.js), read only: what the install
// is using, where the plant's data leaves the building, a stored secret that can no longer
// be read, every token with when it was last used, what is known of the last backup, and
// how many people can do everything. It never shows a secret or an address.

// 1. React and React hooks
import React, { useEffect, useState } from 'react';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { formatDate } from '../../../i18n/format';

// 7. Common components
import { Content, DashboardSection, EmptyState, HelperText, LoadingSpinner, MessageBanner, PageContainer, PageTitle, SectionTitle, SecondaryText } from '../common';

const Table = styled.table`
  width: 100%;
  border-collapse: collapse;

  th, td {
    padding: ${({ theme }) => theme.spacing[2]};
    text-align: left;
    vertical-align: top;
    border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  }
`;

const Scroll = styled.div`
  overflow-x: auto;
`;

const List = styled.ul`
  margin: ${({ theme }) => `${theme.spacing[2]} 0`};
  padding-left: ${({ theme }) => theme.spacing[5]};
`;

// Where a token stands today
const tokenState = (token) => {
  if (token.revokedAt) return 'revoked';
  if (token.expiresAt && new Date(token.expiresAt) < new Date()) return 'ended';
  return 'works';
};

function AboutInstall() {
  const { t } = useTranslation('admin');
  const [about, setAbout] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    api.aboutInstall().then((res) => { if (active) setAbout(res.data); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);

  if (failed) return <PageContainer><Content><EmptyState titleAs="h1" title={t('aboutInstall.title')} message={t('aboutInstall.failed')} /></Content></PageContainer>;
  if (!about) return <PageContainer><Content><LoadingSpinner /></Content></PageContainer>;
  const when = value => (value ? formatDate(value, 'dateTime') : t('aboutInstall.never'));
  const channels = about.channels.filter(channel => channel.set);

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('aboutInstall.title')}</PageTitle>
        {about.testCopy && <MessageBanner $variant="warning" role="status">{t('aboutInstall.testCopy')}</MessageBanner>}
        {about.unreadable.map(lost => (
          <MessageBanner key={`${lost.what}-${lost.name}`} $variant="error" role="alert" data-unreadable={lost.name}>
            {t(`aboutInstall.unreadable.${lost.what}`, { name: lost.name })}
          </MessageBanner>
        ))}

        <DashboardSection data-testid="install-uses">
          <SectionTitle>{t('aboutInstall.uses')}</SectionTitle>
          <Scroll>
            <Table>
              <tbody>
                <tr><th scope="row">{t('aboutInstall.version')}</th><td>{about.version}</td></tr>
                <tr><th scope="row">{t('aboutInstall.database')}</th><td>{about.database}</td></tr>
                <tr data-row="storage"><th scope="row">{t('aboutInstall.storage')}</th><td>{t(`aboutInstall.storageKind.${about.storage}`)}</td></tr>
                <tr data-row="ai"><th scope="row">{t('aboutInstall.ai')}</th><td>{t(!about.ai.on ? 'aboutInstall.aiOff' : about.ai.own ? 'aboutInstall.aiOwn' : 'aboutInstall.aiProvider')}</td></tr>
                <tr data-row="email"><th scope="row">{t('aboutInstall.email')}</th><td>{t(about.email ? 'aboutInstall.set' : 'aboutInstall.notSet')}</td></tr>
                <tr data-row="channels"><th scope="row">{t('aboutInstall.channels')}</th><td>{channels.length ? channels.map(channel => t(`aboutInstall.channel.${channel.name}`, { defaultValue: channel.name })).join(', ') : t('aboutInstall.notSet')}</td></tr>
                <tr data-row="administrators"><th scope="row">{t('aboutInstall.administrators')}</th><td>{about.administrators}</td></tr>
              </tbody>
            </Table>
          </Scroll>
          {about.administrators < 2 && <HelperText data-one-administrator>{t('aboutInstall.oneAdministrator')}</HelperText>}
        </DashboardSection>

        <DashboardSection data-testid="install-leaves">
          <SectionTitle>{t('aboutInstall.leaves')}</SectionTitle>
          {about.leaves.length ? (
            <List>{about.leaves.map(key => <li key={key} data-leaves={key}>{t(`aboutInstall.leave.${key}`)}</li>)}</List>
          ) : <SecondaryText as="p">{t('aboutInstall.leavesNothing')}</SecondaryText>}
        </DashboardSection>

        <DashboardSection data-testid="install-backup">
          <SectionTitle>{t('aboutInstall.backup')}</SectionTitle>
          <SecondaryText as="p">
            {!about.backup.known ? t('aboutInstall.backupUnknown') : about.backup.at ? t('aboutInstall.backupAt', { when: formatDate(about.backup.at, 'dateTime') }) : t('aboutInstall.backupNone')}
          </SecondaryText>
        </DashboardSection>

        <DashboardSection data-testid="install-tokens">
          <SectionTitle>{t('aboutInstall.tokens')}</SectionTitle>
          {!about.tokens.length ? <SecondaryText as="p">{t('aboutInstall.noTokens')}</SecondaryText> : (
            <Scroll>
              <Table>
                <thead>
                  <tr>
                    <th scope="col">{t('aboutInstall.token.kind')}</th>
                    <th scope="col">{t('aboutInstall.token.person')}</th>
                    <th scope="col">{t('aboutInstall.token.label')}</th>
                    <th scope="col">{t('aboutInstall.token.state')}</th>
                    <th scope="col">{t('aboutInstall.token.lastUsed')}</th>
                  </tr>
                </thead>
                <tbody>
                  {about.tokens.map(token => (
                    <tr key={token._id} data-token={token._id}>
                      <td>{t(`aboutInstall.token.kinds.${token.kind}`)}</td>
                      <td>{token.person}</td>
                      <td>{token.label}</td>
                      <td>{t(`aboutInstall.token.states.${tokenState(token)}`)}</td>
                      <td>{when(token.lastUsedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Scroll>
          )}
        </DashboardSection>

        <DashboardSection data-testid="install-tablets">
          <SectionTitle>{t('aboutInstall.tablets')}</SectionTitle>
          {!(about.tablets || []).length ? <SecondaryText as="p">{t('aboutInstall.noTablets')}</SecondaryText> : (
            <Scroll>
              <Table>
                <thead>
                  <tr>
                    <th scope="col">{t('aboutInstall.tablet.name')}</th>
                    <th scope="col">{t('aboutInstall.tablet.place')}</th>
                    <th scope="col">{t('aboutInstall.token.state')}</th>
                    <th scope="col">{t('aboutInstall.tablet.lastSeen')}</th>
                  </tr>
                </thead>
                <tbody>
                  {about.tablets.map(tablet => (
                    <tr key={tablet._id} data-tablet={tablet._id}>
                      <td>{tablet.name}</td>
                      <td>{tablet.place}</td>
                      <td>{t(tablet.revokedAt ? 'aboutInstall.token.states.revoked' : 'aboutInstall.tablet.registered')}</td>
                      <td>{when(tablet.lastSeenAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Scroll>
          )}
        </DashboardSection>
      </Content>
    </PageContainer>
  );
}

export default AboutInstall;
