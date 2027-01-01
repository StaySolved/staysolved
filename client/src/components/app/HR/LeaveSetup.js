// client/src/components/app/HR/LeaveSetup.js
// HR set-up, for whoever manages leave and keeps the records: when the leave year starts, the
// pay period and the days nobody may take; how each leave type is earned by each group;
// opening balances from a file; booking a shutdown on the calendar as leave; and the fields of
// an employee record (contact details or the record, office-only where marked). The leave
// types, groups, kinds of absence and correction reasons are the plant's lists (Plant Settings
// > Lists). The app knows no country's leave law: nothing here says a rule meets one.

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { hasPermission } from '../../../utils/permissions';
import { errorMessage } from '../../../i18n/errors';
import { formatDay } from '../../../i18n/format';

// 6. Custom hooks
import { useList } from '../../../hooks/useList';
import { useNotifications } from '../../../hooks/useNotifications';

// 7. Common components
import {
  Button, Content, DashboardSection, FieldsEditor, FormGroup, FormRow, ImportFromFile, Input, InputLabel, PageContainer, PageTitle, SecondaryText, SectionTitle, Select, SimpleCheckbox
} from '../common';

const STARTS = ['calendar', 'date', 'hire'];
const LENGTHS = ['week', 'two_weeks', 'half_month', 'month'];
const MODES = ['year_start', 'each_month'];
const FIRST_YEAR = ['share', 'full', 'none'];
const AREAS = ['contact', 'record'];
const NEW_RULE = { type: '', group: '', mode: 'year_start', hoursPerYear: '', waitDays: '0', firstYear: 'share', maxHeld: '', carryOver: '', carryExpiresMonths: '0', advanceHours: '0' };
// A rule's numbers, and the words of each
const RULE_NUMBERS = [['hoursPerYear', 'setup.hoursPerYear'], ['waitDays', 'setup.waitDays'], ['maxHeld', 'setup.maxHeld'], ['carryOver', 'setup.carryOver'], ['carryExpiresMonths', 'setup.carryExpires'], ['advanceHours', 'setup.advance']];
// The opening balances file
const COLUMNS = ['person', 'type', 'hours', 'at'];

function LeaveSetup({ user }) {
  const { t } = useTranslation('hr');
  const { showNotification } = useNotifications();
  const types = useList('leave_types');
  const groups = useList('hr_groups');
  const manages = hasPermission(user, 'MANAGE_LEAVE');
  const editsRecords = hasPermission(user, 'EDIT_HR_RECORDS');
  const [settings, setSettings] = useState(null);
  const [rules, setRules] = useState([]);
  const [rule, setRule] = useState(NEW_RULE);
  const [fields, setFields] = useState([]);
  const [shutdowns, setShutdowns] = useState([]);
  const [booking, setBooking] = useState({ type: '', group: '' });
  const [importing, setImporting] = useState(false);

  const load = useCallback(async () => {
    const [set, listed, recordFields, calendar] = await Promise.all([
      api.hr.settings().catch(() => null), manages ? api.hr.rules().catch(() => null) : null, api.hr.recordFields().catch(() => null), api.calendar.getAll().catch(() => null)
    ]);
    setSettings(set?.data || null);
    setRules(listed?.data?.rules || []);
    setFields(recordFields?.data?.fields || []);
    setShutdowns((calendar?.data?.entries || []).filter(entry => entry.kind === 'shutdown'));
  }, [manages]);
  useEffect(() => { load(); }, [load]);

  const run = async (call, done) => {
    try {
      await call();
      showNotification({ type: 'success', message: t('saved') });
      if (done) done();
      await load();
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'hr:failed') });
    }
  };
  // The shared file import's answer, from the opening balances' own
  const asImport = res => {
    const rows = (res.data?.rows || []).map(row => ({ line: row.row, name: `${row.person} · ${row.type}`, action: row.problem ? 'refused' : 'add', message: row.problem || '' }));
    return { rows, add: rows.filter(row => row.action === 'add').length, same: 0, refused: rows.filter(row => row.action === 'refused').length, added: res.data?.written || 0 };
  };
  const setRuleField = changes => setRule(prev => ({ ...prev, ...changes }));

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('setup.title')}</PageTitle>
        <SecondaryText as="p">{t('setup.noLaw')}</SecondaryText>

        {manages && settings && (
          <DashboardSection data-testid="hr-year">
            <SectionTitle>{t('setup.year')}</SectionTitle>
            <FormRow columns={2}>
              <FormGroup>
                <InputLabel htmlFor="year-starts">{t('setup.yearStarts')}</InputLabel>
                <Select id="year-starts" value={settings.leaveYear?.starts || 'calendar'} onChange={e => setSettings(prev => ({ ...prev, leaveYear: { ...prev.leaveYear, starts: e.target.value } }))}>
                  {STARTS.map(one => <option key={one} value={one}>{t(`setup.starts.${one}`)}</option>)}
                </Select>
              </FormGroup>
              {settings.leaveYear?.starts === 'date' && (
                <FormGroup>
                  <InputLabel htmlFor="year-date">{t('setup.yearDate')}</InputLabel>
                  <Input id="year-date" maxLength={5} value={settings.leaveYear?.date || '01-01'} onChange={e => setSettings(prev => ({ ...prev, leaveYear: { ...prev.leaveYear, date: e.target.value } }))} />
                </FormGroup>
              )}
            </FormRow>
            <FormRow columns={2}>
              <FormGroup>
                <InputLabel htmlFor="pay-length">{t('setup.payPeriod')}</InputLabel>
                <Select id="pay-length" value={settings.payPeriod?.length || 'two_weeks'} onChange={e => setSettings(prev => ({ ...prev, payPeriod: { ...prev.payPeriod, length: e.target.value } }))}>
                  {LENGTHS.map(one => <option key={one} value={one}>{t(`setup.lengths.${one}`)}</option>)}
                </Select>
              </FormGroup>
              <FormGroup>
                <InputLabel htmlFor="pay-anchor">{t('setup.payAnchor')}</InputLabel>
                <Input id="pay-anchor" type="date" value={settings.payPeriod?.anchor || ''} onChange={e => setSettings(prev => ({ ...prev, payPeriod: { ...prev.payPeriod, anchor: e.target.value } }))} />
              </FormGroup>
            </FormRow>
            <Button type="button" onClick={() => run(() => api.hr.saveSettings({ leaveYear: settings.leaveYear, payPeriod: settings.payPeriod }))}>{t('save')}</Button>
          </DashboardSection>
        )}

        {manages && (
          <DashboardSection data-testid="hr-rules">
            <SectionTitle>{t('setup.rules')}</SectionTitle>
            <ul>
              {rules.map(one => (
                <li key={one._id}>{t('setup.ruleSays', { type: types.nameOf(one.type), group: groups.nameOf(one.group), hours: one.hoursPerYear, mode: t(`setup.modes.${one.mode}`) })}</li>
              ))}
            </ul>
            <FormRow columns={3}>
              <FormGroup>
                <InputLabel htmlFor="rule-type">{t('ask.type')}</InputLabel>
                <Select id="rule-type" value={rule.type} onChange={e => setRuleField({ type: e.target.value })}>
                  <option value="">{t('pick')}</option>
                  {types.entries.filter(entry => entry.extra?.balance).map(entry => <option key={entry.key} value={entry.key}>{types.nameOf(entry.key)}</option>)}
                </Select>
              </FormGroup>
              <FormGroup>
                <InputLabel htmlFor="rule-group">{t('people.group')}</InputLabel>
                <Select id="rule-group" value={rule.group} onChange={e => setRuleField({ group: e.target.value })}>
                  <option value="">{t('pick')}</option>
                  {groups.entries.map(entry => <option key={entry.key} value={entry.key}>{groups.nameOf(entry.key)}</option>)}
                </Select>
              </FormGroup>
              <FormGroup>
                <InputLabel htmlFor="rule-mode">{t('setup.mode')}</InputLabel>
                <Select id="rule-mode" value={rule.mode} onChange={e => setRuleField({ mode: e.target.value })}>
                  {MODES.map(one => <option key={one} value={one}>{t(`setup.modes.${one}`)}</option>)}
                </Select>
              </FormGroup>
            </FormRow>
            <FormRow columns={3}>
              {RULE_NUMBERS.map(([field, label]) => (
                <FormGroup key={field}>
                  <InputLabel htmlFor={`rule-${field}`}>{t(label)}</InputLabel>
                  <Input id={`rule-${field}`} type="number" min="0" value={rule[field]} onChange={e => setRuleField({ [field]: e.target.value })} />
                </FormGroup>
              ))}
            </FormRow>
            <FormGroup>
              <InputLabel htmlFor="rule-first">{t('setup.firstYear')}</InputLabel>
              <Select id="rule-first" value={rule.firstYear} onChange={e => setRuleField({ firstYear: e.target.value })}>
                {FIRST_YEAR.map(one => <option key={one} value={one}>{t(`setup.firstYears.${one}`)}</option>)}
              </Select>
            </FormGroup>
            <Button type="button" disabled={!rule.type || !rule.group || rule.hoursPerYear === ''} onClick={() => run(() => api.hr.addRule({ ...rule, hoursPerYear: Number(rule.hoursPerYear) }), () => setRule(NEW_RULE))}>{t('setup.addRule')}</Button>
            {' '}<Button type="button" $variant="outline" onClick={() => run(() => api.hr.earnNow())}>{t('setup.earnNow')}</Button>
          </DashboardSection>
        )}

        {manages && (
          <DashboardSection data-testid="hr-openings">
            <SectionTitle>{t('setup.openings')}</SectionTitle>
            <Button type="button" $variant="outline" onClick={() => setImporting(true)}>{t('setup.openingsFile')}</Button>
            <ImportFromFile
              isOpen={importing}
              onClose={() => setImporting(false)}
              title={t('setup.openings')}
              intro={t('setup.openingsIntro')}
              columns={COLUMNS.map(key => ({ key, label: t(`setup.columns.${key}`), required: key !== 'at', help: t(`setup.columnHelp.${key}`) }))}
              exampleRows={[COLUMNS.map(key => t(`setup.columns.${key}`)), ['ana@example.com', 'vacation', '80', '2026-01-01']]}
              exampleName={t('setup.exampleName')}
              check={async rows => asImport(await api.hr.openings(rows, true))}
              bringIn={async rows => asImport(await api.hr.openings(rows, false))}
              onDone={load}
            />
          </DashboardSection>
        )}

        {manages && shutdowns.length > 0 && (
          <DashboardSection data-testid="hr-shutdowns">
            <SectionTitle>{t('setup.shutdowns')}</SectionTitle>
            <FormRow columns={2}>
              <Select aria-label={t('ask.type')} value={booking.type} onChange={e => setBooking(prev => ({ ...prev, type: e.target.value }))}>
                <option value="">{t('pick')}</option>
                {types.entries.map(entry => <option key={entry.key} value={entry.key}>{types.nameOf(entry.key)}</option>)}
              </Select>
              <Select aria-label={t('people.group')} value={booking.group} onChange={e => setBooking(prev => ({ ...prev, group: e.target.value }))}>
                <option value="">{t('pick')}</option>
                {groups.entries.map(entry => <option key={entry.key} value={entry.key}>{groups.nameOf(entry.key)}</option>)}
              </Select>
            </FormRow>
            <ul>
              {shutdowns.map(entry => (
                <li key={entry._id}>
                  {`${entry.name}: ${formatDay(entry.from)} – ${formatDay(entry.to)} `}
                  <Button type="button" $size="sm" disabled={!booking.type || !booking.group} onClick={() => run(() => api.hr.bookShutdown(entry._id, { type: booking.type, groups: [booking.group], noBalance: 'skip' }))}>{t('setup.book')}</Button>
                </li>
              ))}
            </ul>
          </DashboardSection>
        )}

        {editsRecords && (
          <DashboardSection data-testid="hr-record-fields">
            <SectionTitle>{t('setup.recordFields')}</SectionTitle>
            <FieldsEditor fields={fields} onChange={setFields} />
            {fields.map((field, index) => (
              <FormRow key={field.key || index} columns={2}>
                <Select aria-label={t('setup.area', { name: field.name })} value={field.area || 'record'} onChange={e => setFields(prev => prev.map((one, at) => (at === index ? { ...one, area: e.target.value } : one)))}>
                  {AREAS.map(one => <option key={one} value={one}>{`${field.name}: ${t(`setup.areas.${one}`)}`}</option>)}
                </Select>
                <SimpleCheckbox>
                  <input type="checkbox" checked={field.officeOnly === true} onChange={e => setFields(prev => prev.map((one, at) => (at === index ? { ...one, officeOnly: e.target.checked } : one)))} />
                  {t('setup.officeOnly')}
                </SimpleCheckbox>
              </FormRow>
            ))}
            <Button type="button" onClick={() => run(() => api.hr.saveRecordFields(fields))}>{t('save')}</Button>
          </DashboardSection>
        )}
      </Content>
    </PageContainer>
  );
}

LeaveSetup.propTypes = {
  user: PropTypes.object
};

export default LeaveSetup;
