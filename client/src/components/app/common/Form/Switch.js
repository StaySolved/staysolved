// client/src/components/app/common/Form/Switch.js
// An on/off switch. A real switch to a screen reader (role, state and a name), and big
// enough to tap: the 48x24 track sits inside a 44px-tall button.
//
//   <Switch checked={quiz.enabled} onChange={on => setQuiz({ ...quiz, enabled: on })} label={t('...')} />

// 1. React and React hooks
import React from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';

// 7. Styles
import { mixins } from '../../../../styles/app/theme';

const Track = styled.button`
  flex-shrink: 0;
  width: 48px;
  height: 44px;
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;
  position: relative;

  /* Only with the keyboard on it: at the top level the ring was drawn all the time */
  &:focus-visible {
    ${mixins.focusRing}
  }

  /* the track */
  &::before {
    content: '';
    position: absolute;
    left: 0;
    top: 10px;
    width: 48px;
    height: 24px;
    border-radius: 12px;
    background-color: ${({ theme, $checked }) => ($checked ? theme.colors.primary.main : theme.colors.neutral.fill.soft)};
    transition: background-color ${({ theme }) => theme.transitions.base};
  }

  /* the knob */
  &::after {
    content: '';
    position: absolute;
    top: 12px;
    left: ${({ $checked }) => ($checked ? '26px' : '2px')};
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background-color: ${({ theme }) => theme.colors.neutral.white};
    transition: left ${({ theme }) => theme.transitions.base};
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }

  @media (prefers-reduced-motion: reduce) {
    &::before,
    &::after {
      transition: none;
    }
  }
`;

function Switch({ checked = false, onChange, label, disabled = false, ...rest }) {
  return (
    <Track
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      $checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      {...rest}
    />
  );
}

Switch.propTypes = {
  checked: PropTypes.bool,
  onChange: PropTypes.func.isRequired,
  // What the switch turns on, for screen readers (the visible text beside it)
  label: PropTypes.string.isRequired,
  disabled: PropTypes.bool
};

export default Switch;
