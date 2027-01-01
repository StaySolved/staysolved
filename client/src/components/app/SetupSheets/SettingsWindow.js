// client/src/components/app/SetupSheets/SettingsWindow.js
// A line's settings, opened from its card on the board (the server's
// services/setupSheetService.js). It says what the setup sheet is for (the line, and by its
// kind the tooling in it and the product it is making), and for each setting what is set
// now and the standard. By permission a person changes a value at the line (a deviation,
// with a reason) and sets it back, or keeps the standard: changes it, makes a change at the
// line the standard, copies another sheet's values in. Every change is in the history.

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 4. Icons
import { X } from 'lucide-react';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { hasPermission } from '../../../utils/permissions';
import { answerSays, limitsSay, valuesOf } from '../../../utils/fields';
import { errorMessage } from '../../../i18n/errors';
import { formatDate } from '../../../i18n/format';

// 6. Custom hooks
import { useLocalName, usePlantTerms } from '../../../hooks';

// 7. Common components
import {
  AnswerInputs, Button, ButtonGroup, CloseButton, EmptyState, ErrorMessage, FormGroup, Input, InputLabel, LoadingSpinner,
  ModalBackground, ModalContent, ModalHeader, ModalTitle, SecondaryText, Select
} from '../common';

const WideContent = styled(ModalContent)`
  max-width: 720px;
  width: 95%;
`;

const Body = styled.div`
  padding: ${({ theme }) => theme.spacing[4]};
  overflow-y: auto;
  max-height: 75vh;
`;

const Heading = styled.h3`
  margin: ${({ theme }) => `${theme.spacing[4]} 0 ${theme.spacing[2]}`};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  text-transform: uppercase;
  letter-spacing: 0.04em;
`;

const Row = styled.div`
  padding: ${({ theme }) => `${theme.spacing[3]} 0`};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

const Top = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const Name = styled.span`
  flex: 1 1 180px;
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const Now = styled.strong`
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  color: ${({ theme, $changed }) => ($changed ? theme.colors.status.warning : theme.colors.neutral.text.primary)};
`;

const Block = styled.div`
  margin-top: ${({ theme }) => theme.spacing[2]};
`;

const Change = styled.li`
  padding: ${({ theme }) => `${theme.spacing[2]} 0`};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  list-style: none;
`;

const Plain = styled.ul`
  margin: 0;
  padding: 0;
`;

function SettingsWindow({ line, user = null, onClose }) {
  const { t } = useTranslation('setup');
  const { t: common } = useTranslation();
  const terms = usePlantTerms();
  const localName = useLocalName();

  const [sheet, setSheet] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // One setting being changed at the line: { key, value, reason }
  const [changing, setChanging] = useState(null);
  // 'standard': the standard is being changed; 'history': the history is shown
  const [mode, setMode] = useState(null);
  const [standard, setStandard] = useState({ values: {}, reason: '' });
  const [changes, setChanges] = useState([]);
  const [copyFrom, setCopyFrom] = useState('');

  const can = { change: hasPermission(user, 'EDIT_PARAMETERS'), keep: hasPermission(user, 'MANAGE_PARAMETERS') };

  const load = useCallback(async (which = {}) => {
    try {
      setSheet((await api.setupSheets.get(line._id, which)).data);
      setError('');
    } catch (err) {
      setError(errorMessage(err, 'setup:settings.loadFailed'));
    }
  }, [line._id]);
  useEffect(() => { load(); }, [load]);

  // Every action answers with the sheet as it is then
  const act = async (call) => {
    setBusy(true);
    try {
      setSheet((await call()).data);
      setChanging(null);
      setMode(null);
      setCopyFrom('');
      setError('');
    } catch (err) {
      setError(errorMessage(err, 'setup:settings.failed'));
    } finally {
      setBusy(false);
    }
  };

  const showHistory = async () => {
    try {
      setChanges((await api.setupSheets.history(sheet.sheetId)).data?.changes || []);
      setMode('history');
    } catch (err) {
      setError(errorMessage(err, 'setup:settings.loadFailed'));
    }
  };

  // The sheet shown, as the server is asked for it ('' for none)
  const shown = sheet ? { tooling: sheet.for.tooling?._id || '', product: sheet.for.product?._id || '' } : {};
  const says = (answer, setting) => (answer ? answerSays(answer, { t: common, localName, field: setting }) : null);
  const forWhat = one => [one.tooling && localName(one.tooling, 'name'), one.product && localName(one.product, 'name')].filter(Boolean).join(', ')
    || t('settings.alone', { line: terms.lower.line });

  // The settings under their headings, in the list's order
  const headings = [];
  (sheet?.settings || []).forEach((setting) => {
    const name = setting.group || '';
    const under = headings.find(one => one.name === name) || headings[headings.push({ name, settings: [] }) - 1];
    under.settings.push(setting);
  });
  const ownOthers = (sheet?.others || []).filter(one => one.ownLine);
  const whatWord = { standard: t('settings.what.standard'), deviation: t('settings.what.deviation', { line: terms.lower.line }), set_back: t('settings.what.set_back'), made_standard: t('settings.what.made_standard'), copied: t('settings.what.copied') };

  return (
    <ModalBackground onClick={onClose}>
      <WideContent onClick={event => event.stopPropagation()} data-testid="settings-window">
        <ModalHeader>
          <ModalTitle>{t('settings.title', { name: localName(line, 'name') })}</ModalTitle>
          <CloseButton onClick={onClose} aria-label={common('actions.close')}><X size={20} /></CloseButton>
        </ModalHeader>
        <Body>
          {error && <ErrorMessage role="alert">{error}</ErrorMessage>}
          {!sheet && !error && <LoadingSpinner />}

          {sheet && sheet.settings.length === 0 && (
            <EmptyState title={t('settings.none', { line: terms.lower.line })} message={can.keep ? t('settings.noneHelp') : ''} />
          )}

          {sheet && sheet.settings.length > 0 && (
            <>
              <SecondaryText>
                {t('settings.sheetFor', { what: forWhat(sheet.for) })}
                {' · '}
                {sheet.for.isNow ? t('settings.isNow', { line: terms.lower.line }) : t('settings.notNow', { line: terms.lower.line })}
              </SecondaryText>
              {!sheet.for.isNow && (
                <Block><Button type="button" $variant="outline" $size="sm" onClick={() => load()}>{t('settings.backToNow')}</Button></Block>
              )}

              {mode === null && headings.map(heading => (
                <div key={heading.name}>
                  {heading.name && <Heading>{heading.name}</Heading>}
                  {heading.settings.map(setting => (
                    <Row key={setting.key} data-setting={setting.key}>
                      <Top>
                        <Name>
                          {localName(setting, 'name')}
                          {limitsSay(setting, common) && <SecondaryText> ({limitsSay(setting, common)}{setting.unit ? ` ${setting.unit}` : ''})</SecondaryText>}
                        </Name>
                        <Now $changed={Boolean(setting.deviation)}>{says(setting.deviation || setting.standard, setting) || t('settings.notSet')}</Now>
                      </Top>
                      {setting.deviation && (
                        <SecondaryText>
                          {t('settings.standardIs', { value: says(setting.standard, setting) || t('settings.notSet') })}
                          {' · '}
                          {t('settings.changedBy', { name: setting.deviation.by?.name || '', when: formatDate(setting.deviation.at, 'dateTime'), reason: setting.deviation.reason })}
                        </SecondaryText>
                      )}

                      {changing?.key === setting.key ? (
                        <Block>
                          <AnswerInputs fields={[setting]} values={{ [setting.key]: changing.value }} onChange={(key, value) => setChanging(prev => ({ ...prev, value }))} columns={1} disabled={busy} />
                          <FormGroup>
                            <InputLabel>{t('settings.reason')}</InputLabel>
                            <Input value={changing.reason} maxLength={300} disabled={busy} onChange={event => setChanging(prev => ({ ...prev, reason: event.target.value }))} />
                          </FormGroup>
                          <ButtonGroup>
                            <Button type="button" $size="sm" disabled={busy || changing.value === '' || !changing.reason.trim()} onClick={() => act(() => api.setupSheets.changeAtLine(line._id, { field: setting.key, value: changing.value, reason: changing.reason }))}>
                              {t('settings.saveChange')}
                            </Button>
                            <Button type="button" $variant="outline" $size="sm" disabled={busy} onClick={() => setChanging(null)}>{common('actions.cancel')}</Button>
                          </ButtonGroup>
                        </Block>
                      ) : (
                        sheet.for.isNow && (can.change || can.keep) && (
                          <Block>
                            <ButtonGroup>
                              {can.change && (
                                <Button type="button" $variant="outline" $size="sm" disabled={busy} onClick={() => setChanging({ key: setting.key, value: (setting.deviation || setting.standard)?.value ?? '', reason: '' })}>
                                  {t('settings.change', { line: terms.lower.line })}
                                </Button>
                              )}
                              {can.change && setting.deviation && (
                                <Button type="button" $variant="outline" $size="sm" disabled={busy} onClick={() => act(() => api.setupSheets.setBack(line._id, setting.key))}>{t('settings.setBack')}</Button>
                              )}
                              {can.keep && setting.deviation && (
                                <Button type="button" $variant="outline" $size="sm" disabled={busy} onClick={() => act(() => api.setupSheets.makeStandard(line._id, setting.key))}>{t('settings.makeStandard')}</Button>
                              )}
                            </ButtonGroup>
                          </Block>
                        )
                      )}
                    </Row>
                  ))}
                </div>
              ))}

              {mode === 'standard' && (
                <Block data-testid="standard-form">
                  <AnswerInputs fields={sheet.settings} values={standard.values} onChange={(key, value) => setStandard(prev => ({ ...prev, values: { ...prev.values, [key]: value } }))} disabled={busy} />
                  <FormGroup>
                    <InputLabel>{t('settings.standardReason')}</InputLabel>
                    <Input value={standard.reason} maxLength={300} disabled={busy} onChange={event => setStandard(prev => ({ ...prev, reason: event.target.value }))} />
                  </FormGroup>
                  <ButtonGroup>
                    <Button type="button" disabled={busy} onClick={() => act(() => api.setupSheets.setStandard(line._id, { ...shown, answers: standard.values, reason: standard.reason }))}>{t('settings.saveStandard')}</Button>
                    <Button type="button" $variant="outline" disabled={busy} onClick={() => setMode(null)}>{common('actions.cancel')}</Button>
                  </ButtonGroup>
                </Block>
              )}

              {mode === 'history' && (
                <Block data-testid="sheet-history">
                  {changes.length === 0 && <SecondaryText>{t('settings.noHistory')}</SecondaryText>}
                  <Plain>
                    {changes.map(change => (
                      <Change key={change._id}>
                        <strong>{change.name}</strong>{': '}{change.from ?? t('settings.notSet')}{' → '}{change.to ?? t('settings.notSet')}
                        <SecondaryText>
                          {whatWord[change.what]}{' · '}{change.by?.name || ''}{' · '}{formatDate(change.at, 'dateTime')}{change.reason ? ` · ${change.reason}` : ''}
                        </SecondaryText>
                      </Change>
                    ))}
                  </Plain>
                  <Block><Button type="button" $variant="outline" $size="sm" onClick={() => setMode(null)}>{t('settings.backToSettings')}</Button></Block>
                </Block>
              )}

              {mode === null && (
                <Block>
                  <ButtonGroup>
                    {can.keep && (
                      <Button type="button" $variant="outline" $size="sm" disabled={busy} onClick={() => { setStandard({ values: valuesOf(sheet.settings.map(setting => setting.standard).filter(Boolean)), reason: '' }); setMode('standard'); }}>
                        {t('settings.changeStandard')}
                      </Button>
                    )}
                    {sheet.sheetId && <Button type="button" $variant="outline" $size="sm" disabled={busy} onClick={showHistory}>{t('settings.history')}</Button>}
                  </ButtonGroup>

                  {ownOthers.length > 0 && (
                    <FormGroup>
                      <InputLabel>{t('settings.otherSheets', { line: terms.lower.line })}</InputLabel>
                      <Select value="" disabled={busy} onChange={(event) => { const one = ownOthers.find(other => other._id === event.target.value); if (one) load({ tooling: one.tooling?._id || '', product: one.product?._id || '' }); }}>
                        <option value="">{t('settings.pickSheet')}</option>
                        {ownOthers.map(one => <option key={one._id} value={one._id}>{forWhat(one)}</option>)}
                      </Select>
                    </FormGroup>
                  )}

                  {can.keep && sheet.others.length > 0 && (
                    <FormGroup>
                      <InputLabel>{t('settings.copyFrom')}</InputLabel>
                      <Select value={copyFrom} disabled={busy} onChange={event => setCopyFrom(event.target.value)}>
                        <option value="">{t('settings.pickSheet')}</option>
                        {sheet.others.map(one => <option key={one._id} value={one._id}>{`${localName(one.line, 'name')}: ${forWhat(one)}`}</option>)}
                      </Select>
                      <SecondaryText>{t('settings.copyHelp')}</SecondaryText>
                      {copyFrom && (
                        <Block><Button type="button" $size="sm" disabled={busy} onClick={() => act(() => api.setupSheets.copy(line._id, { ...shown, from: copyFrom }))}>{t('settings.copy')}</Button></Block>
                      )}
                    </FormGroup>
                  )}
                </Block>
              )}
            </>
          )}
        </Body>
      </WideContent>
    </ModalBackground>
  );
}

SettingsWindow.propTypes = {
  // The line whose settings these are: { _id, name, names }
  line: PropTypes.object.isRequired,
  user: PropTypes.object,
  onClose: PropTypes.func.isRequired
};

export default SettingsWindow;
