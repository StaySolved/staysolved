// client/src/components/app/PlantSettings/ConfigFile.js
// Plant Settings > The configuration as a file (the server's
// services/configFileService.js). Out: the plant's whole set-up saved as one file. In: a
// file picked, set beside what the plant has before anything changes, then brought in by
// adding what is missing or by replacing what is here, signed. People, secrets and what
// happened are never in the file. A starter set (one for each of the five ways of running a
// plant) is a file of the same kind, picked from a list and brought in the same way. The new
// plant's wizard (GettingStarted) shows the starter sets alone (startersOnly), and goes on once
// one is brought in.

// 1. React and React hooks
import React, { useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { errorMessage } from '../../../i18n/errors';
import { hasPermission } from '../../../utils/permissions';
import { saveTextFile } from '../../../utils/csv';
import { plantToday, formatDate } from '../../../i18n/format';
import { localName } from '../../../i18n/names';

// 6. Custom hooks
import { useNotifications } from '../../../hooks/useNotifications';
import { usePlantSettings } from '../../../hooks';

// 7. Common components
import { Button, ButtonGroup, DashboardSection, HelperText, Input, InputLabel, FormGroup, SectionTitle, SecondaryText, Select, useSignature } from '../common';

const Table = styled.table`
  width: 100%;
  border-collapse: collapse;
  margin: ${({ theme }) => `${theme.spacing[3]} 0`};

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

// A few names, then how many more
const some = (names, t) => (names.length > 6 ? `${names.slice(0, 6).join(', ')} ${t('configFile.more', { count: names.length - 6 })}` : names.join(', '));

function ConfigFile({ user, startersOnly = false, onDone }) {
  const { t } = useTranslation('admin');
  const { showNotification } = useNotifications();
  const { refreshPlantSettings } = usePlantSettings();
  const sign = useSignature();
  const [busy, setBusy] = useState(false);
  // The file picked, how it compares, and what bringing it in did
  const [file, setFile] = useState(null);
  const [compared, setCompared] = useState(null);
  const [result, setResult] = useState(null);
  // The starter sets, and the one picked
  const [starters, setStarters] = useState([]);
  const [starter, setStarter] = useState('');
  const allowed = hasPermission(user, 'MANAGE_CONFIG_FILE');
  useEffect(() => {
    if (allowed) api.configFileStarters().then(res => setStarters(res.data?.starters || [])).catch(() => setStarters([]));
  }, [allowed]);
  if (!allowed) return null;

  const out = async () => {
    setBusy(true);
    try {
      const made = await api.configFile();
      const name = (made.plantName || 'plant').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'plant';
      saveTextFile(`${name}-configuration-${plantToday()}.json`, JSON.stringify(made, null, 2), 'application/json');
      showNotification({ type: 'success', message: t('configFile.saved') });
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'admin:configFile.failed') });
    } finally {
      setBusy(false);
    }
  };

  // A file set beside what the plant has: one picked from the computer, or a starter set
  const setBeside = async (reading) => {
    setCompared(null);
    setResult(null);
    setFile(null);
    setBusy(true);
    try {
      const read = await reading();
      const res = await api.compareConfigFile(read);
      setFile(read);
      setCompared(res.data);
    } catch (error) {
      showNotification({ type: 'error', message: error instanceof SyntaxError ? t('configFile.notAFile') : errorMessage(error, 'admin:configFile.notAFile') });
    } finally {
      setBusy(false);
    }
  };
  const pick = (picked) => {
    if (!picked) {
      setCompared(null);
      setResult(null);
      setFile(null);
      return undefined;
    }
    return setBeside(async () => JSON.parse(await picked.text()));
  };
  const fromStarter = () => setBeside(async () => (await api.configFileStarter(starter)).data.data);
  const picked = starters.find(one => one.key === starter);

  const bring = async (mode) => {
    const signature = await sign({ description: t(`configFile.sign.${mode}`) });
    if (!signature) return;
    setBusy(true);
    try {
      const res = await api.applyConfigFile(file, mode, signature);
      setResult(res.data);
      setCompared(null);
      setFile(null);
      await refreshPlantSettings();
      if (onDone) onDone();
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'admin:configFile.failed') });
    } finally {
      setBusy(false);
    }
  };

  const differs = compared && compared.parts.some(part => part.adds.length || part.changes.length);
  // A starter set says which one it is (it is made by no plant, at no time)
  const fromSet = file?.starter ? starters.find(one => one.key === file.starter) : null;

  return (
    <DashboardSection data-testid="config-file">
      <SectionTitle>{t(startersOnly ? 'configFile.starters.title' : 'configFile.title')}</SectionTitle>
      {!startersOnly && (
        <>
          <HelperText>{t('configFile.help')}</HelperText>
          <Button type="button" $variant="outline" disabled={busy} onClick={out}>{t('configFile.out')}</Button>

          <FormGroup>
            <InputLabel htmlFor="config-file-in">{t('configFile.in')}</InputLabel>
            <Input id="config-file-in" type="file" accept="application/json,.json" disabled={busy} onChange={event => pick(event.target.files?.[0])} />
            <HelperText>{t('configFile.inHelp')}</HelperText>
          </FormGroup>
        </>
      )}

      {starters.length > 0 && (
        <FormGroup data-testid="config-starters">
          <InputLabel htmlFor="config-starter">{t(startersOnly ? 'configFile.starters.pickAlone' : 'configFile.starters.pick')}</InputLabel>
          <Select id="config-starter" value={starter} disabled={busy} onChange={event => setStarter(event.target.value)}>
            <option value="">{t('configFile.starters.none')}</option>
            {starters.map(one => <option key={one.key} value={one.key}>{localName(one, 'name')}</option>)}
          </Select>
          {picked && <HelperText>{localName({ says: picked.says, names: picked.saysNames }, 'says')}</HelperText>}
          {/* (stays once one is picked: it says which of the two ways to bring it in) */}
          <HelperText>{t('configFile.starters.help')}</HelperText>
          <Button type="button" $variant="outline" disabled={busy || !starter} onClick={fromStarter}>{t('configFile.starters.look')}</Button>
        </FormGroup>
      )}

      {compared && (
        <div data-testid="config-compared">
          <SecondaryText as="p">
            {fromSet
              ? t('configFile.starters.from', { name: localName(fromSet, 'name') })
              : t('configFile.from', { plant: compared.from.plantName || t('configFile.unnamed'), when: compared.from.madeAt ? formatDate(compared.from.madeAt, 'dateTime') : '' })}
          </SecondaryText>
          <Scroll>
            <Table>
              <thead>
                <tr>
                  <th scope="col">{t('configFile.part')}</th>
                  <th scope="col">{t('configFile.adds')}</th>
                  <th scope="col">{t('configFile.changes')}</th>
                  <th scope="col">{t('configFile.same')}</th>
                  <th scope="col">{t('configFile.onlyHere')}</th>
                </tr>
              </thead>
              <tbody>
                {compared.parts.map(part => (
                  <tr key={part.key} data-part={part.key}>
                    <th scope="row">{t(`configFile.parts.${part.key}`)}</th>
                    <td>{some(part.adds, t)}</td>
                    <td>{some(part.changes.map(name => (part.key === 'settings' ? t(`configFile.settings.${name}`, { defaultValue: name }) : name)), t)}</td>
                    <td>{part.same}</td>
                    <td>{some(part.onlyHere, t)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Scroll>
          {compared.notes.map(note => <HelperText key={note} data-note>{note}</HelperText>)}
          <HelperText>{t('configFile.keeps')}</HelperText>
          {differs ? (
            <ButtonGroup>
              <Button type="button" disabled={busy} onClick={() => bring('add')}>{t('configFile.add')}</Button>
              <Button type="button" $variant="outline" disabled={busy} onClick={() => bring('replace')}>{t('configFile.replace')}</Button>
              <Button type="button" $variant="ghost" disabled={busy} onClick={() => { setCompared(null); setFile(null); }}>{t('configFile.cancel')}</Button>
            </ButtonGroup>
          ) : <SecondaryText as="p">{t('configFile.nothingNew')}</SecondaryText>}
        </div>
      )}

      {result && (
        <div data-testid="config-result">
          <SecondaryText as="p">
            {t('configFile.done')} {result.done.filter(part => part.added || part.changed).map(part => t('configFile.donePart', { part: t(`configFile.parts.${part.part}`), added: part.added, changed: part.changed })).join('; ') || t('configFile.nothingChanged')}
          </SecondaryText>
          {result.skipped.map(line => <HelperText key={line} data-skipped>{t('configFile.skipped', { line })}</HelperText>)}
        </div>
      )}
    </DashboardSection>
  );
}

ConfigFile.propTypes = {
  user: PropTypes.object,
  // Only the starter sets (the new plant's wizard), and what to do once one is brought in
  startersOnly: PropTypes.bool,
  onDone: PropTypes.func
};

export default ConfigFile;
