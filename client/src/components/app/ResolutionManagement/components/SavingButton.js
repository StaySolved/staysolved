// client/src/components/app/ResolutionManagement/components/SavingButton.js
// A form's submit button: an icon and its words, or a spinner while the form is saving.

import React from 'react';

import PropTypes from 'prop-types';

import { RefreshCw } from 'lucide-react';

import { SubmitButton, Spin } from '../../common';

export function SavingButton({ saving, disabled = false, icon: Icon, text, savingText }) {
  return (
    <SubmitButton type="submit" disabled={saving || disabled}>
      {saving ? (
        <>
          <Spin><RefreshCw size={16} /></Spin>
          {savingText}
        </>
      ) : (
        <>
          <Icon size={16} />
          {text}
        </>
      )}
    </SubmitButton>
  );
}

SavingButton.propTypes = {
  saving: PropTypes.bool.isRequired,
  disabled: PropTypes.bool,
  icon: PropTypes.elementType.isRequired,
  text: PropTypes.string.isRequired,
  savingText: PropTypes.string.isRequired
};

export default SavingButton;
