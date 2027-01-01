// client/src/components/app/Checks/PlanEditor.js
// A check as the plant plans it: its name, what kind it is, where it is done, what it asks
// (the plant's questions, of every kind of answer a check takes) and whether a second
// person confirms it.

// 1. React and React hooks
import React, { useEffect, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { errorMessage } from '../../../i18n/errors';

// 6. Custom hooks
import { useLocalName } from '../../../hooks';
import { useList } from '../../../hooks/useList';
import { useNotifications } from '../../../hooks/useNotifications';
import { useSignature } from '../common/Modal/SignatureProvider';

// 7. Common components
import { Button, ButtonGroup, DashboardSection, SectionTitle, FieldsEditor, FormGroup, Input, InputLabel, Select, SimpleCheckbox } from '../common';

const NEW_PLAN = { name: '', kind: '', place: { item: null }, fields: [], secondPerson: false, firstPiece: false, onFail: 'nothing', when: { every: null, count: 1, whileRunning: false } };
// What a failed answer does when the check is finished
const ON_FAIL = ['nothing', 'action', 'call', 'hold'];
// How often a check can be due; '' is by hand
const EVERY = ['shift', 'day', 'week', 'month', 'hours'];
// ...or what asks for it
const EVENTS = ['changeover', 'run_start', 'before_work', 'after_fix'];
// The one box holds either: 'day', or 'on:before_work'
const whenValue = when => (when?.event ? `on:${when.event}` : when?.every || '');
const whenFrom = value => (value.startsWith('on:') ? { every: null, event: value.slice(3), count: 1 } : { every: value || null, event: null, count: 1 });

function PlanEditor({ plan, types, kind = null, onSaved, onClose }) {
  const { t } = useTranslation('issues');
  const localName = useLocalName();
  const { showNotification } = useNotifications();
  const kinds = useList('check_kinds');
  // (a page for one kind of check writes plans of that kind)
  const [form, setForm] = useState(plan || { ...NEW_PLAN, kind: kind || '' });
  const [roles, setRoles] = useState([]);
  const [things, setThings] = useState([]);
  // The plant's kinds of changeover, for a checklist that is for one of them only
  const [changeoverKinds, setChangeoverKinds] = useState([]);
  const sign = useSignature();
  // The limits the plant's products hold, which a reading can follow
  const [limits, setLimits] = useState([]);
  const [saving, setSaving] = useState(false);
  const set = changes => setForm(prev => ({ ...prev, ...changes }));

  useEffect(() => {
    let cancelled = false;
    api.forms.things().then((res) => { if (!cancelled) setThings(res?.data?.things || []); }).catch(() => {});
    api.checks.roles().then((res) => { if (!cancelled) setRoles(res?.data?.roles || []); }).catch(() => {});
    api.products.limits().then((res) => { if (!cancelled) setLimits(res?.data?.limits || []); }).catch(() => {});
    api.changeovers.kinds.getAll().then((res) => { if (!cancelled) setChangeoverKinds(res?.data?.kinds || []); }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const save = async (event, more = {}) => {
    if (event) event.preventDefault();
    // A change to a changeover's checklist is signed, unless the plant's rule says it is not
    const signature = form.kind === 'changeover' || plan?.kind === 'changeover'
      ? await sign({ rule: 'signChecklistTemplates', description: t('common:signature.checklistTemplate') })
      : {};
    if (!signature) return;
    setSaving(true);
    try {
      const body = { ...signature, name: form.name.trim(), kind: form.kind, place: form.place?.item || null, fields: form.fields, secondPerson: form.secondPerson === true, firstPiece: form.firstPiece === true, onFail: form.onFail || 'nothing', target: scored && form.target !== '' && form.target != null ? Number(form.target) : null, roles: form.roles || [], needs: form.needs || '',
        when: form.when?.event ? { event: form.when.event, ...(form.when.event === 'changeover' && { changeoverKind: form.when.changeoverKind || null }) } : form.when?.every ? { every: form.when.every, count: Number(form.when.count) || 1, whileRunning: form.when.whileRunning === true } : null, ...more
      };
      const res = plan?._id ? await api.checks.savePlan(plan._id, body) : await api.checks.addPlan(body);
      showNotification({ type: 'success', message: t('checks.planSaved') });
      onSaved(res?.data);
    } catch (error) {
      showNotification({ type: 'error', message: errorMessage(error, 'issues:checks.failed_save') });
    } finally {
      setSaving(false);
    }
  };

  const asks = form.fields.filter(field => !field.retired).length;
  // A check with score questions can aim for a score
  const scored = form.fields.some(field => field.type === 'score' && !field.retired);

  return (
    <DashboardSection as="form" onSubmit={save} data-testid="check-plan">
      <SectionTitle>{plan?._id ? t('checks.editPlan') : t('checks.newPlan')}</SectionTitle>
      <FormGroup>
        <InputLabel>{t('checks.planName')}</InputLabel>
        <Input value={form.name} maxLength={120} disabled={saving} onChange={event => set({ name: event.target.value })} />
      </FormGroup>
      {!kind && (
      <FormGroup>
        <InputLabel>{t('checks.kind')}</InputLabel>
        <Select value={form.kind} disabled={saving} onChange={event => set({ kind: event.target.value })}>
          <option value="">{t('checks.pickKind')}</option>
          {kinds.entries.map(one => <option key={one.key} value={one.key}>{kinds.nameOf(one.key)}</option>)}
        </Select>
      </FormGroup>
      )}
      <FormGroup>
        <InputLabel>{t('checks.place')}</InputLabel>
        <Select value={form.place?.item || ''} disabled={saving} onChange={event => set({ place: { item: event.target.value || null } })}>
          <option value="">{t('checks.noPlace')}</option>
          {things.map(thing => <option key={thing._id} value={thing._id}>{localName(thing, 'name')}</option>)}
        </Select>
      </FormGroup>
      {roles.length > 0 && (
        <FormGroup>
          <InputLabel>{t('checks.whose')}</InputLabel>
          <Select value={(form.roles || [])[0] || ''} disabled={saving} onChange={event => set({ roles: event.target.value ? [event.target.value] : [] })}>
            <option value="">{t('checks.anyone')}</option>
            {roles.map(role => <option key={role._id} value={role._id}>{role.name}</option>)}
          </Select>
        </FormGroup>
      )}
      <FormGroup>
        <InputLabel>{t('checks.needs')}</InputLabel>
        <Input value={form.needs || ''} maxLength={1000} disabled={saving} onChange={event => set({ needs: event.target.value })} />
      </FormGroup>
      <FormGroup>
        <InputLabel>{t('checks.howOften')}</InputLabel>
        <Select value={whenValue(form.when)} disabled={saving} onChange={event => set({ when: { ...form.when, ...whenFrom(event.target.value) } })}>
          <option value="">{t('checks.every.byHand')}</option>
          {EVERY.map(every => <option key={every} value={every}>{t(`checks.every.${every}`)}</option>)}
          {EVENTS.map(one => <option key={one} value={`on:${one}`}>{t(`checks.onEvent.${one}`)}</option>)}
        </Select>
      </FormGroup>
      {form.when?.event === 'changeover' && changeoverKinds.length > 1 && (
        <FormGroup>
          <InputLabel>{t('checks.whichChangeover')}</InputLabel>
          <Select value={form.when.changeoverKind || ''} disabled={saving} onChange={event => set({ when: { ...form.when, changeoverKind: event.target.value || null } })}>
            <option value="">{t('checks.anyChangeover')}</option>
            {changeoverKinds.map(one => <option key={one._id} value={one._id}>{localName(one, 'name')}</option>)}
          </Select>
        </FormGroup>
      )}
      {form.when?.every && form.when.every !== 'shift' && (
        <FormGroup>
          <InputLabel>{t(`checks.everySoMany.${form.when.every}`)}</InputLabel>
          <Input type="number" min={1} step={1} value={form.when.count ?? 1} disabled={saving} onChange={event => set({ when: { ...form.when, count: event.target.value } })} />
        </FormGroup>
      )}
      {form.when?.every && form.place?.item && (
        <SimpleCheckbox>
          <input type="checkbox" checked={form.when.whileRunning === true} disabled={saving} onChange={event => set({ when: { ...form.when, whileRunning: event.target.checked } })} />
          {t('checks.whileRunning')}
        </SimpleCheckbox>
      )}
      <FieldsEditor fields={form.fields} onChange={fields => set({ fields })} types={types} disabled={saving} withHeadings withSteps={form.kind === 'changeover' || Boolean(form.when?.event)} watchable={form.kind === 'inspection' ? limits : null} />
      {scored && (
        <FormGroup>
          <InputLabel>{t('checks.target')}</InputLabel>
          <Input type="number" min={0} max={100} step={1} value={form.target ?? ''} disabled={saving} onChange={event => set({ target: event.target.value })} />
        </FormGroup>
      )}
      <FormGroup>
        <InputLabel>{t('checks.onFail')}</InputLabel>
        <Select value={form.onFail || 'nothing'} disabled={saving} onChange={event => set({ onFail: event.target.value })}>
          {ON_FAIL.map(one => <option key={one} value={one}>{t(`checks.onFails.${one}`)}</option>)}
        </Select>
      </FormGroup>
      <SimpleCheckbox>
        <input type="checkbox" checked={form.secondPerson === true} disabled={saving} onChange={event => set({ secondPerson: event.target.checked })} />
        {t('checks.secondPerson')}
      </SimpleCheckbox>
      {/* A first piece: accepted only by whoever may accept one; one a changeover asked for that fails is asked again */}
      <SimpleCheckbox>
        <input type="checkbox" checked={form.firstPiece === true} disabled={saving} onChange={event => set({ firstPiece: event.target.checked })} />
        {t('checks.firstPiece')}
      </SimpleCheckbox>
      <ButtonGroup>
        <Button type="submit" disabled={saving || !form.name.trim() || !form.kind || !asks}>{t('checks.savePlan')}</Button>
        {plan?._id && (
          <Button type="button" $variant="outline" disabled={saving} onClick={() => save(null, { isActive: plan.isActive === false })}>
            {plan.isActive === false ? t('checks.switchOn') : t('checks.switchOff')}
          </Button>
        )}
        <Button type="button" $variant="ghost" disabled={saving} onClick={onClose}>{t('checks.close')}</Button>
      </ButtonGroup>
    </DashboardSection>
  );
}

PlanEditor.propTypes = {
  // The plan being changed; none for a new one
  plan: PropTypes.object,
  // The kinds of answer a check takes (the server says)
  types: PropTypes.arrayOf(PropTypes.string).isRequired,
  // The one kind this page is for, where it is for one (the kind is then not asked)
  kind: PropTypes.string,
  onSaved: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired
};

export default PlanEditor;
