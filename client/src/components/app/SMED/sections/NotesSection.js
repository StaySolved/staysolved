// client/src/components/app/SMED/sections/NotesSection.js
// Notes section for Schedule Changeover form

// 1. React
import React from 'react';
import { useTranslation } from 'react-i18next';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Common components
import {
  FormGroup,
  InputLabel,
  TextAreaWithCount,
  InputWithCountWrapper,
  InlineCharCount
} from '../../common';

// ============= CONSTANTS =============
const MAX_NOTES_LENGTH = 500;

// ============= COMPONENT =============

export function NotesSection({ 
  notes, 
  onChange, 
  disabled 
}) {
  const { t } = useTranslation('smed');
  const notesLength = notes?.length || 0;

  return (
    <FormGroup>
      <InputLabel>{t('notesSection.notes')}</InputLabel>
      <InputWithCountWrapper>
        <TextAreaWithCount
          placeholder={t('notesSection.additionalNotesOrSpecialInstructions')}
          value={notes}
          onChange={(e) => onChange('notes', e.target.value.slice(0, MAX_NOTES_LENGTH))}
          disabled={disabled}
          $rows={3}
        />
        <InlineCharCount $isNearLimit={notesLength > MAX_NOTES_LENGTH * 0.8}>
          {notesLength}/{MAX_NOTES_LENGTH}
        </InlineCharCount>
      </InputWithCountWrapper>
    </FormGroup>
  );
}

// ============= PROPTYPES =============
NotesSection.propTypes = {
  notes: PropTypes.string,
  onChange: PropTypes.func.isRequired,
  disabled: PropTypes.bool
};

export default NotesSection;
