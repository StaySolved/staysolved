// client/src/components/app/PlantSettings/ConnectorSettings.js
// Plant Settings > Claude connector (MCP). Shown while the module is on: what leaves the
// server, the address a person gives Claude, and the tokens (one per person, made and
// revoked here; a token is shown once, when it is made). The server side is
// server/services/connectorService.js.

// 1. React and React hooks
import React, { useState, useEffect, useCallback } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 4. Icons
import { KeyRound, ShieldAlert, Trash2 } from 'lucide-react';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { hasPermission } from '../../../utils/permissions';
import { errorMessage } from '../../../i18n/errors';
import { formatDate } from '../../../i18n/format';

// 6. Custom hooks
import { usePlantSettings } from '../../../hooks';

// 7. Common components
import {
  DashboardSection, SectionTitle, Button, ErrorMessage, InfoBox, InfoBoxContent,
  FormGroup, InputLabel, Input, Select, FormRow, CopyField, LoadingSpinner, useConfirm
} from '../common';

// 10. Local constants/config
import { APP_NAME } from '../../../constants/app';

// ==================== STYLED COMPONENTS ====================

const Body = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[4]};
`;

const Subtitle = styled.h3`
  margin: 0;
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.primary.text};
`;

const Text = styled.p`
  margin: 0;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const TokenList = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
`;

const TokenRow = styled.li`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[3]} 0`};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  color: ${({ theme, $revoked }) => ($revoked ? theme.colors.neutral.text.secondary : theme.colors.neutral.text.primary)};

  &:last-child {
    border-bottom: none;
  }
`;

const TokenText = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1 1 240px;

  small {
    font-size: ${({ theme }) => theme.typography.fontSizes.sm};
    color: ${({ theme }) => theme.colors.neutral.text.secondary};
  }
`;

const Steps = styled.ol`
  margin: 0;
  padding-left: ${({ theme }) => theme.spacing[5]};
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[1]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

// ==================== COMPONENT ====================

function ConnectorSettings({ user }) {
  const { t } = useTranslation('admin');
  const { isModuleOn } = usePlantSettings();
  const confirm = useConfirm();

  const isOn = isModuleOn('claude_connector');
  const canManage = hasPermission(user, 'MANAGE_CONNECTOR_TOKENS');

  // 1. State
  const [list, setList] = useState({ tokens: [], people: [], loading: true });
  const [form, setForm] = useState({ userId: '', label: '' });
  const [status, setStatus] = useState({ saving: false, error: '' });
  // The token just made: shown until the person closes it, and never again
  const [made, setMade] = useState(null);

  // 3. Callbacks
  const load = useCallback(async () => {
    try {
      const [tokens, people] = await Promise.all([api.connector.tokens.list(), api.connector.people()]);
      setList({ tokens: tokens.data?.tokens || [], people: people.data?.people || [], loading: false });
    } catch (err) {
      setList(prev => ({ ...prev, loading: false }));
      setStatus({ saving: false, error: errorMessage(err, 'admin:connector.loadFailed') });
    }
  }, []);

  // 4. Effects
  useEffect(() => {
    if (isOn && canManage) load();
  }, [isOn, canManage, load]);

  // 5. Event handlers
  const makeToken = async (e) => {
    e.preventDefault();
    setStatus({ saving: true, error: '' });
    try {
      const response = await api.connector.tokens.create({ userId: form.userId, label: form.label.trim() });
      setMade({ token: response.data.token, name: response.data.record?.user?.name || '' });
      setForm({ userId: '', label: '' });
      setStatus({ saving: false, error: '' });
      load();
    } catch (err) {
      setStatus({ saving: false, error: errorMessage(err, 'admin:connector.makeFailed') });
    }
  };

  const revoke = async (token) => {
    const confirmed = await confirm({
      title: t('connector.revokeTitle'),
      message: t('connector.revokeQuestion'),
      itemName: token.user?.name || token.label,
      warningMessage: t('connector.revokeWarning'),
      variant: 'danger',
      confirmText: t('connector.revoke')
    });
    if (!confirmed) return;
    setStatus({ saving: false, error: '' });
    try {
      await api.connector.tokens.revoke(token._id);
      load();
    } catch (err) {
      setStatus({ saving: false, error: errorMessage(err, 'admin:connector.revokeFailed') });
    }
  };

  if (!isOn) return null;

  const address = `${window.location.origin}/api/mcp`;

  return (
    <DashboardSection>
      <SectionTitle>{t('connector.title')}</SectionTitle>
      <Body>
        <InfoBox $variant="warning">
          <ShieldAlert size={20} />
          <InfoBoxContent>
            <strong>{t('connector.privacyTitle')}</strong>
            <span>{t('connector.privacy', { aPP_NAME: APP_NAME })}</span>
          </InfoBoxContent>
        </InfoBox>

        {status.error && <ErrorMessage>{status.error}</ErrorMessage>}

        <CopyField label={t('connector.address')} value={address} copyLabel={t('connector.copyAddress')} />

        {!canManage && <Text>{t('connector.needsPermission')}</Text>}

        {canManage && (
          <>
            <Subtitle>{t('connector.tokens')}</Subtitle>
            <Text>{t('connector.tokensIntro')}</Text>

            {made && (
              <InfoBox $variant="warning">
                <KeyRound size={20} />
                <InfoBoxContent>
                  <strong>{t('connector.madeTitle', { name: made.name })}</strong>
                  <span>{t('connector.madeOnce')}</span>
                  <CopyField label={t('connector.token')} value={made.token} copyLabel={t('connector.copyToken')} />
                  <CopyField label={t('connector.header')} value={`Bearer ${made.token}`} copyLabel={t('connector.copyHeader')} />
                  <div>
                    <Button type="button" $variant="outline" onClick={() => setMade(null)}>{t('connector.madeDone')}</Button>
                  </div>
                </InfoBoxContent>
              </InfoBox>
            )}

            {list.loading ? <LoadingSpinner /> : (
              <TokenList>
                {list.tokens.length === 0 && <Text as="li">{t('connector.noTokens')}</Text>}
                {list.tokens.map(token => (
                  <TokenRow key={token._id} $revoked={Boolean(token.revokedAt)}>
                    <TokenText>
                      <span>
                        <strong>{token.user?.name || t('connector.personRemoved')}</strong>
                        {token.label ? ` · ${token.label}` : ''}
                      </span>
                      <small>
                        {t('connector.endsIn', { hint: token.hint })}
                        {' · '}
                        {t('connector.madeOn', { date: formatDate(token.createdAt) })}
                        {' · '}
                        {token.revokedAt
                          ? t('connector.revokedOn', { date: formatDate(token.revokedAt) })
                          : token.lastUsedAt
                            ? t('connector.lastUsed', { date: formatDate(token.lastUsedAt, 'dateTime') })
                            : t('connector.neverUsed')}
                      </small>
                    </TokenText>
                    {!token.revokedAt && (
                      <Button type="button" $variant="danger" $size="sm" onClick={() => revoke(token)}>
                        <Trash2 size={14} /> {t('connector.revoke')}
                      </Button>
                    )}
                  </TokenRow>
                ))}
              </TokenList>
            )}

            <form onSubmit={makeToken}>
              <FormRow>
                <FormGroup>
                  <InputLabel htmlFor="connector-person">{t('connector.person')}</InputLabel>
                  <Select
                    id="connector-person"
                    value={form.userId}
                    onChange={e => setForm(prev => ({ ...prev, userId: e.target.value }))}
                    disabled={status.saving}
                    required
                  >
                    <option value="">{t('connector.pickPerson')}</option>
                    {list.people.map(person => (
                      <option key={person._id} value={person._id}>
                        {person.role ? `${person.name} (${person.role})` : person.name}
                      </option>
                    ))}
                  </Select>
                </FormGroup>
                <FormGroup>
                  <InputLabel htmlFor="connector-label">{t('connector.label')}</InputLabel>
                  <Input
                    id="connector-label"
                    type="text"
                    value={form.label}
                    onChange={e => setForm(prev => ({ ...prev, label: e.target.value }))}
                    placeholder={t('connector.labelExample')}
                    maxLength={100}
                    disabled={status.saving}
                  />
                </FormGroup>
              </FormRow>
              <Button type="submit" $variant="primary" disabled={status.saving || !form.userId}>
                <KeyRound size={16} /> {status.saving ? t('connector.making') : t('connector.make')}
              </Button>
            </form>
          </>
        )}

        <Subtitle>{t('connector.howTitle')}</Subtitle>
        <Text>{t('connector.remoteTitle', { aPP_NAME: APP_NAME })}</Text>
        <Steps>
          <li>{t('connector.remote1')}</li>
          <li>{t('connector.remote2')}</li>
          <li>{t('connector.remote3')}</li>
        </Steps>
        <Text>{t('connector.localTitle', { aPP_NAME: APP_NAME })}</Text>
        <Steps>
          <li>{t('connector.local1', { aPP_NAME: APP_NAME })}</li>
          <li>{t('connector.local2', { aPP_NAME: APP_NAME })}</li>
        </Steps>
        <Text>{t('connector.tested')}</Text>
      </Body>
    </DashboardSection>
  );
}

ConnectorSettings.propTypes = {
  // The signed-in person: making tokens needs MANAGE_CONNECTOR_TOKENS
  user: PropTypes.object
};

export default ConnectorSettings;
