// client/src/components/app/SignOffCover/index.js
// Who can run what (the server's services/signOffService.js): each line and each of the
// plant's skills with the people signed off on it, who of them is on shift now, and where
// nobody on shift is. Whoever may sign people off gives a sign-off here and takes one back
// with why.

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { errorMessage } from '../../../i18n/errors';
import { hasPermission } from '../../../utils/permissions';
import { formatDay } from '../../../i18n/format';

// 6. Custom hooks
import { useNotifications } from '../../../hooks/useNotifications';
import { useLocalName } from '../../../hooks/useLocalNames';
import { usePlantTerms } from '../../../hooks';

// 7. Common components
import { Badge, Button, ButtonGroup, Content, DashboardSection, FormGroup, FormRow, Input, InputLabel, LoadingSpinner, PageContainer, PageTitle, SecondaryText, Select } from '../common';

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

const Person = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  margin: 0 ${({ theme }) => theme.spacing[3]} ${({ theme }) => theme.spacing[1]} 0;
`;

const BLANK = { person: '', on: '', until: '' };

function SignOffCover({ user }) {
  const { t } = useTranslation('admin');
  const terms = usePlantTerms();
  const localName = useLocalName();
  const { showNotification } = useNotifications();
  const [state, setState] = useState(null);
  const [people, setPeople] = useState([]);
  const [form, setForm] = useState(null);
  const [takingBack, setTakingBack] = useState(null);
  const [busy, setBusy] = useState(false);
  const may = hasPermission(user, 'SIGN_OFF_PEOPLE');

  const load = useCallback(() => {
    api.signOffs.cover().then(res => setState(res?.data || { shift: null, rows: [] })).catch(() => setState({ shift: null, rows: [] }));
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (may) api.forms.people().then(res => setPeople(res?.data?.people || [])).catch(() => setPeople([]));
  }, [may]);

  const run = async (call, done) => {
    setBusy(true);
    try {
      await call();
      done();
      load();
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'admin:signOffs.failed') });
    } finally {
      setBusy(false);
    }
  };
  const give = () => {
    const [kind, ref] = form.on.split(':');
    return run(() => api.signOffs.give({ person: form.person, kind, ...(kind === 'line' ? { item: ref } : { key: ref }), ...(form.until && { until: form.until }) }), () => setForm(null));
  };

  if (!state) return <PageContainer><Content><LoadingSpinner /></Content></PageContainer>;
  const lines = state.rows.filter(row => row.kind === 'line');
  const skills = state.rows.filter(row => row.kind === 'skill');

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('signOffs.title')}</PageTitle>
        <SecondaryText as="p">
          {state.shift ? t('signOffs.shiftNow', { shift: state.shift.name }) : t('signOffs.noShiftNow')}
        </SecondaryText>

        <DashboardSection data-testid="sign-off-cover">
          <Scroll>
            <Table>
              <thead>
                <tr>
                  <th scope="col">{t('signOffs.what')}</th>
                  <th scope="col">{t('signOffs.who')}</th>
                </tr>
              </thead>
              <tbody>
                {[...lines, ...skills].map(row => (
                  <tr key={`${row.kind}:${row.item || row.key}`} data-row={row.name}>
                    <th scope="row">
                      {localName(row, 'name')}
                      {row.kind === 'skill' && <SecondaryText as="span"> {t('signOffs.skill')}</SecondaryText>}
                      {state.shift && !row.coveredNow && <> <Badge $variant="warning" data-nobody>{t('signOffs.nobodyOnShift')}</Badge></>}
                    </th>
                    <td>
                      {!row.people.length && <SecondaryText as="span">{t('signOffs.nobody')}</SecondaryText>}
                      {row.people.map(person => (
                        <Person key={person.signOff} data-person={person.name}>
                          {person.name}
                          {person.onNow && <Badge $variant="success">{t('signOffs.onShift')}</Badge>}
                          {person.until && <SecondaryText as="span">{t('signOffs.until', { day: formatDay(person.until) })}</SecondaryText>}
                          {may && <Button type="button" $variant="ghost" $size="sm" disabled={busy} onClick={() => setTakingBack({ id: person.signOff, name: person.name, on: row.name, why: '' })}>{t('signOffs.takeBack')}</Button>}
                        </Person>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Scroll>
        </DashboardSection>

        {takingBack && (
          <DashboardSection data-testid="take-back">
            <FormGroup>
              <InputLabel htmlFor="take-back-why">{t('signOffs.why', { name: takingBack.name, on: takingBack.on })}</InputLabel>
              <Input id="take-back-why" value={takingBack.why} maxLength={300} disabled={busy} onChange={e => setTakingBack(prev => ({ ...prev, why: e.target.value }))} />
            </FormGroup>
            <ButtonGroup>
              <Button type="button" disabled={busy || !takingBack.why.trim()} onClick={() => run(() => api.signOffs.takeBack(takingBack.id, takingBack.why.trim()), () => setTakingBack(null))}>{t('signOffs.takeBack')}</Button>
              <Button type="button" $variant="ghost" disabled={busy} onClick={() => setTakingBack(null)}>{t('signOffs.cancel')}</Button>
            </ButtonGroup>
          </DashboardSection>
        )}

        {may && (!form ? <Button type="button" onClick={() => setForm(BLANK)}>{t('signOffs.give')}</Button> : (
          <DashboardSection data-testid="sign-off-form">
            <FormRow columns={3}>
              <FormGroup>
                <InputLabel htmlFor="sign-off-person">{t('signOffs.person')}</InputLabel>
                <Select id="sign-off-person" value={form.person} disabled={busy} onChange={e => setForm(prev => ({ ...prev, person: e.target.value }))}>
                  <option value="">{t('signOffs.pick')}</option>
                  {people.map(person => <option key={person._id} value={person._id}>{person.name}</option>)}
                </Select>
              </FormGroup>
              <FormGroup>
                <InputLabel htmlFor="sign-off-on">{t('signOffs.on')}</InputLabel>
                <Select id="sign-off-on" value={form.on} disabled={busy} onChange={e => setForm(prev => ({ ...prev, on: e.target.value }))}>
                  <option value="">{t('signOffs.pick')}</option>
                  {lines.length > 0 && <optgroup label={terms.Lines}>{lines.map(row => <option key={row.item} value={`line:${row.item}`}>{localName(row, 'name')}</option>)}</optgroup>}
                  {skills.length > 0 && <optgroup label={t('signOffs.skills')}>{skills.map(row => <option key={row.key} value={`skill:${row.key}`}>{localName(row, 'name')}</option>)}</optgroup>}
                </Select>
              </FormGroup>
              <FormGroup>
                <InputLabel htmlFor="sign-off-until">{t('signOffs.untilLabel')}</InputLabel>
                <Input id="sign-off-until" type="date" value={form.until} disabled={busy} onChange={e => setForm(prev => ({ ...prev, until: e.target.value }))} />
              </FormGroup>
            </FormRow>
            <ButtonGroup>
              <Button type="button" disabled={busy || !form.person || !form.on} onClick={give}>{t('signOffs.giveIt')}</Button>
              <Button type="button" $variant="ghost" disabled={busy} onClick={() => setForm(null)}>{t('signOffs.cancel')}</Button>
            </ButtonGroup>
          </DashboardSection>
        ))}
      </Content>
    </PageContainer>
  );
}

SignOffCover.propTypes = {
  user: PropTypes.object
};

export default SignOffCover;
