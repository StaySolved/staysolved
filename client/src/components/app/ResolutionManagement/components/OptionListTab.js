// client/src/components/app/ResolutionManagement/components/OptionListTab.js
// One tab for any of the three option lists (root causes, actions taken, long-term
// reasons): the list with its row actions on one side, the "add" form and the bulk
// import on the other. The list comes from useOptionList.

import React, { useMemo } from 'react';

import PropTypes from 'prop-types';

import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

import { Plus, Settings, Trash2, Languages } from 'lucide-react';

import { useLanguage } from '../../../../hooks';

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
  MgmtActionButton as ActionButton,
  MgmtStyledInput as StyledInput,
  MgmtHelpText as HelpText,
  TranslatedNamesFields,
  EditNamesModal
} from '../../common';

import { LibraryCard, RowActions } from './LibraryCard';
import { ActiveLabel, ActiveBadge, ActiveToggle } from './ActiveStatus';
import { BulkImportForm } from './BulkImportForm';
import { SavingButton } from './SavingButton';

const FormRow = styled.div`
  display: grid;
  grid-template-columns: 1fr;
  gap: ${({ theme }) => theme.spacing[3]};

  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    grid-template-columns: 1fr 2fr;
  }
`;

export function OptionListTab({ list, search, onSearch }) {
  const { t } = useTranslation('setup');
  // Names in other languages: offered once the app has a second language
  const { canChoose: offersLanguages } = useLanguage();
  const { words, form, isSubmitting } = list;

  const shown = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return list.items;
    return list.items.filter(item =>
      item.key.toLowerCase().includes(query) ||
      item.label.toLowerCase().includes(query)
    );
  }, [list.items, search]);

  return (
    <>
    <FormListGrid>
      <LibraryCard
        icon={list.icon}
        title={t(words.library)}
        countLabel={t('resolutionManagement.total2', { count: list.items.length })}
        search={search}
        onSearch={onSearch}
        searchLabel={t(words.search)}
        isEmpty={shown.length === 0}
        emptyTitle={search ? t(words.noMatch) : t(words.none)}
        emptyMessage={search ? t('resolutionManagement.tryAdjustingYourSearch') : t(words.addFirst)}
      >
        <thead>
          <tr>
            <Th>{t('resolutionManagement.label')}</Th>
            <Th>{t('resolutionManagement.status')}</Th>
            <Th>{t('resolutionManagement.actions')}</Th>
          </tr>
        </thead>
        <tbody>
          {shown.map(item => (
            <tr key={item._id}>
              <Td data-label={t('resolutionManagement.label')}>
                <ActiveLabel $isActive={item.isActive}>{item.label}</ActiveLabel>
              </Td>
              <Td data-label={t('resolutionManagement.status')}>
                <ActiveBadge isActive={item.isActive} />
              </Td>
              <Td data-label={t('resolutionManagement.actions')}>
                <RowActions>
                  <ActiveToggle isActive={item.isActive} onToggle={() => list.toggleActive(item)} />
                  {offersLanguages && (
                    <ActionButton onClick={() => list.editNames(item)} $variant="secondary">
                      <Languages size={14} />
                      {t('common:names.edit')}
                    </ActionButton>
                  )}
                  <ActionButton onClick={() => list.remove(item)} $variant="danger">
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
            <Settings size={20} />
            {t(words.add)}
          </FormTitle>
        </FormHeader>
        <FormContent>
          <ModalForm onSubmit={list.submit}>
            <FormRow>
              <FormGroup>
                <InputLabel htmlFor={`${list.fieldId}Label`}>{t('resolutionManagement.label')}</InputLabel>
                <StyledInput
                  id={`${list.fieldId}Label`}
                  type="text"
                  value={form.label}
                  onChange={(e) => list.setLabel(e.target.value)}
                  placeholder={t(words.labelExample)}
                  disabled={isSubmitting}
                  maxLength={100}
                  required
                />
                <HelpText>{t(words.labelHelp)}</HelpText>
              </FormGroup>
            </FormRow>

            <FormGroup>
              <InputLabel htmlFor={`${list.fieldId}Description`}>{t('resolutionManagement.descriptionOptional')}</InputLabel>
              <StyledInput
                id={`${list.fieldId}Description`}
                type="text"
                value={form.description}
                onChange={(e) => list.setField('description', e.target.value)}
                placeholder={t(words.descriptionExample)}
                disabled={isSubmitting}
                maxLength={500}
              />
            </FormGroup>

            <TranslatedNamesFields
              value={form.names}
              onChange={names => list.setField('names', names)}
              idPrefix={`new-${list.fieldId}`}
              disabled={isSubmitting}
            />

            <SavingButton
              saving={isSubmitting}
              disabled={!form.key.trim() || !form.label.trim()}
              icon={Plus}
              text={t(words.add)}
              savingText={t('resolutionManagement.adding')}
            />
          </ModalForm>

          <BulkImportForm
            id={list.bulkId}
            open={list.bulk.open}
            onToggle={list.toggleBulk}
            text={list.bulk.text}
            onText={list.setBulkText}
            onSubmit={list.bulkImport}
            importing={isSubmitting}
            label={t('resolutionManagement.bulkImport')}
            placeholder={t('resolutionManagement.enterOnePerLineKey')}
            help={t('resolutionManagement.formatKeyLabelOrJust')}
            submitText={t(words.importAll)}
          />
        </FormContent>
      </StickyFormCard>
    </FormListGrid>

    <EditNamesModal
      item={list.namesItem}
      nameField="label"
      onSave={list.saveNames}
      onClose={() => list.editNames(null)}
    />
    </>
  );
}

OptionListTab.propTypes = {
  // What useOptionList returns
  list: PropTypes.object.isRequired,
  search: PropTypes.string.isRequired,
  onSearch: PropTypes.func.isRequired
};

export default OptionListTab;
