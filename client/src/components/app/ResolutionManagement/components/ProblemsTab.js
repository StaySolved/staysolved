// client/src/components/app/ResolutionManagement/components/ProblemsTab.js
// The Problem Categories tab: the plant's problems on one side, the form that adds or
// edits one (and the bulk import) on the other. The list comes from useProblemList.
// A deactivated problem stays here, greyed, and is off the report form.

import React, { useMemo } from 'react';

import PropTypes from 'prop-types';

import { useTranslation } from 'react-i18next';

import { Plus, Settings, Trash2, AlertTriangle, List, X, Edit2, ShieldCheck } from 'lucide-react';

import i18n from '../../../../i18n';

import {
  FormGroup,
  InputLabel,
  ModalForm,
  Th,
  Td,
  FormListGrid,
  StickyFormCard,
  FormHeader,
  FormTitle,
  FormContent,
  FormCloseButton,
  MgmtActionButton as ActionButton,
  MgmtStyledInput as StyledInput,
  MgmtHelpText as HelpText,
  MgmtQualityBadge as QualityBadge,
  MgmtCheckboxGroup as CheckboxGroup,
  MgmtCheckboxLabel as CheckboxLabel,
  MgmtCheckbox as Checkbox,
  TranslatedNamesFields
} from '../../common';

import { LibraryCard, RowActions } from './LibraryCard';
import { ActiveLabel, ActiveBadge, ActiveToggle } from './ActiveStatus';
import { BulkImportForm } from './BulkImportForm';
import { SavingButton } from './SavingButton';

export function ProblemsTab({ list, search, onSearch }) {
  const { t } = useTranslation('setup');
  const { form, editing, isSubmitting } = list;

  const shown = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return list.items;
    return list.items.filter(problem => problem.problemName.toLowerCase().includes(query));
  }, [list.items, search]);

  return (
    <FormListGrid>
      <LibraryCard
        icon={List}
        title={t('resolutionManagement.problemLibrary')}
        countLabel={t('resolutionManagement.total', { total: list.items.length })}
        search={search}
        onSearch={onSearch}
        searchLabel={t('resolutionManagement.searchProblems')}
        isEmpty={shown.length === 0}
        emptyIcon={AlertTriangle}
        emptyTitle={search ? t('resolutionManagement.noMatchingProblems') : t('resolutionManagement.noProblemsAvailable')}
        emptyMessage={search ? t('resolutionManagement.tryAdjustingYourSearch') : t('resolutionManagement.addYourFirstProblemUsing')}
      >
        <thead>
          <tr>
            <Th>{t('resolutionManagement.problem')}</Th>
            <Th>{t('resolutionManagement.type')}</Th>
            <Th>{t('resolutionManagement.status')}</Th>
            <Th>{t('resolutionManagement.addedOn')}</Th>
            <Th>{t('resolutionManagement.actions')}</Th>
          </tr>
        </thead>
        <tbody>
          {shown.map(problem => (
            <tr key={problem._id}>
              <Td data-label={t('resolutionManagement.problem')}>
                <ActiveLabel $isActive={problem.isActive}>{problem.problemName}</ActiveLabel>
              </Td>
              <Td data-label={t('resolutionManagement.type')}>
                {problem.isQualityRelated && (
                  <QualityBadge>
                    <ShieldCheck size={12} />
                    {t('resolutionManagement.quality')}
                  </QualityBadge>
                )}
              </Td>
              <Td data-label={t('resolutionManagement.status')}>
                <ActiveBadge isActive={problem.isActive} context="problem" />
              </Td>
              <Td data-label={t('resolutionManagement.addedOn')}>
                {new Date(problem.createdAt).toLocaleDateString(i18n.language)}
              </Td>
              <Td data-label={t('resolutionManagement.actions')}>
                <RowActions>
                  <ActionButton onClick={() => list.startEdit(problem)} $variant="outline">
                    <Edit2 size={14} />
                    {t('resolutionManagement.edit')}
                  </ActionButton>
                  <ActiveToggle isActive={problem.isActive} onToggle={() => list.toggleActive(problem)} />
                  <ActionButton onClick={() => list.remove(problem)} $variant="danger">
                    <Trash2 size={14} />
                    {t('resolutionManagement.delete')}
                  </ActionButton>
                </RowActions>
              </Td>
            </tr>
          ))}
        </tbody>
      </LibraryCard>

      <StickyFormCard>
        <FormHeader>
          <FormTitle>
            {editing ? <Edit2 size={20} /> : <Settings size={20} />}
            {editing ? t('resolutionManagement.editProblem') : t('resolutionManagement.addNewProblem')}
          </FormTitle>
          {editing && (
            <FormCloseButton onClick={list.cancelEdit} title={t('resolutionManagement.cancelEditing')}>
              <X size={20} />
            </FormCloseButton>
          )}
        </FormHeader>
        <FormContent>
          <ModalForm onSubmit={list.submit}>
            <FormGroup>
              <InputLabel htmlFor="problemName">{t('resolutionManagement.problemName')}</InputLabel>
              <StyledInput
                id="problemName"
                type="text"
                value={form.name}
                onChange={(e) => list.setField('name', e.target.value)}
                placeholder={t('resolutionManagement.enterProblemDescription')}
                disabled={isSubmitting}
                maxLength={100}
                required
              />
              <HelpText>{t('resolutionManagement.thisWillAppearInThe')}</HelpText>
            </FormGroup>

            <TranslatedNamesFields
              value={form.names}
              onChange={names => list.setField('names', names)}
              idPrefix="problem"
              disabled={isSubmitting}
            />

            <FormGroup>
              <CheckboxGroup>
                <CheckboxLabel>
                  <Checkbox
                    type="checkbox"
                    checked={form.isQualityRelated}
                    onChange={(e) => list.setField('isQualityRelated', e.target.checked)}
                    disabled={isSubmitting}
                  />
                  <ShieldCheck size={16} />
                  {t('resolutionManagement.qualityRelated')}
                </CheckboxLabel>
              </CheckboxGroup>
              <HelpText>{t('resolutionManagement.markThisIfTheProblem')}</HelpText>
            </FormGroup>

            <SavingButton
              saving={isSubmitting}
              disabled={!form.name.trim()}
              icon={editing ? Edit2 : Plus}
              text={editing ? t('resolutionManagement.updateProblem') : t('resolutionManagement.addProblem')}
              savingText={editing ? t('resolutionManagement.updating') : t('resolutionManagement.adding')}
            />
          </ModalForm>

          <BulkImportForm
            id="bulkProblems"
            open={list.bulk.open}
            onToggle={list.toggleBulk}
            text={list.bulk.text}
            onText={list.setBulkText}
            onSubmit={list.bulkImport}
            importing={list.bulk.importing}
            label={t('resolutionManagement.bulkImportProblems')}
            placeholder={t('resolutionManagement.enterOneProblemPerLine')}
            help={t('resolutionManagement.enterEachProblemOnA')}
            submitText={t('resolutionManagement.importProblems')}
          />
        </FormContent>
      </StickyFormCard>
    </FormListGrid>
  );
}

ProblemsTab.propTypes = {
  // What useProblemList returns
  list: PropTypes.object.isRequired,
  search: PropTypes.string.isRequired,
  onSearch: PropTypes.func.isRequired
};

export default ProblemsTab;
