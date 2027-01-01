// client/src/components/app/ResolutionManagement/components/BulkImportForm.js
// "Show bulk import" under a list's form: a box for many items, one per line.

import React from 'react';

import PropTypes from 'prop-types';

import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

import { Upload, ChevronDown } from 'lucide-react';

import {
  FormGroup,
  InputLabel,
  ModalForm,
  MgmtBulkImportSection as BulkImportSection,
  MgmtToggleButton as ToggleButton,
  MgmtStyledTextArea as StyledTextArea,
  MgmtHelpText as HelpText
} from '../../common';

import { SavingButton } from './SavingButton';

const BulkForm = styled(ModalForm)`
  margin-top: ${({ theme }) => theme.spacing[4]};
`;

export function BulkImportForm({
  id,
  open,
  onToggle,
  text,
  onText,
  onSubmit,
  importing,
  label,
  placeholder,
  help,
  submitText
}) {
  const { t } = useTranslation('setup');

  return (
    <BulkImportSection>
      <ToggleButton type="button" onClick={onToggle} $isOpen={open}>
        <Upload size={16} />
        {t(open ? 'resolutionManagement.hideBulk' : 'resolutionManagement.showBulk')}
        <ChevronDown size={16} />
      </ToggleButton>

      {open && (
        <BulkForm onSubmit={onSubmit}>
          <FormGroup>
            <InputLabel htmlFor={id}>{label}</InputLabel>
            <StyledTextArea
              id={id}
              value={text}
              onChange={(e) => onText(e.target.value)}
              placeholder={placeholder}
              disabled={importing}
            />
            <HelpText>{help}</HelpText>
          </FormGroup>

          <SavingButton
            saving={importing}
            disabled={!text.trim()}
            icon={Upload}
            text={submitText}
            savingText={t('resolutionManagement.importing')}
          />
        </BulkForm>
      )}
    </BulkImportSection>
  );
}

BulkImportForm.propTypes = {
  id: PropTypes.string.isRequired,
  open: PropTypes.bool.isRequired,
  onToggle: PropTypes.func.isRequired,
  text: PropTypes.string.isRequired,
  onText: PropTypes.func.isRequired,
  onSubmit: PropTypes.func.isRequired,
  importing: PropTypes.bool.isRequired,
  label: PropTypes.string.isRequired,
  placeholder: PropTypes.string.isRequired,
  help: PropTypes.string.isRequired,
  submitText: PropTypes.string.isRequired
};

export default BulkImportForm;
