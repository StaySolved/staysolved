// client/src/components/app/ResolutionManagement/components/ActiveStatus.js
// How a row of any of the page's lists shows whether it is offered: its name greyed when
// it is not, a badge, and the button that deactivates or activates it. A deactivated
// problem or option stays in the list and in the history of the issues that used it.

import React from 'react';

import PropTypes from 'prop-types';

import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

import { CheckCircle, XCircle, ToggleLeft, ToggleRight } from 'lucide-react';

import { MgmtActionButton as ActionButton } from '../../common';

const Badge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  background-color: ${({ theme, $isActive }) =>
    $isActive ? theme.colors.status.success + '20' : theme.colors.neutral.background.dark};
  color: ${({ theme, $isActive }) =>
    $isActive ? theme.colors.status.success : theme.colors.neutral.text.secondary};
`;

// The row's name: greyed while it is deactivated
export const ActiveLabel = styled.span`
  color: ${({ theme, $isActive }) =>
    $isActive ? theme.colors.neutral.text.primary : theme.colors.neutral.text.secondary};
`;

/**
 * @param {boolean} isActive
 * @param {string} [context] - 'problem' where the word's gender differs in a language
 *   (Spanish: "Inactivo" for a problem, "Inactiva" for an option)
 */
export function ActiveBadge({ isActive, context }) {
  const { t } = useTranslation('setup');
  return (
    <Badge $isActive={isActive}>
      {isActive ? <CheckCircle size={12} /> : <XCircle size={12} />}
      {isActive ? t('resolutionManagement.active2', { context }) : t('resolutionManagement.inactive', { context })}
    </Badge>
  );
}

ActiveBadge.propTypes = {
  isActive: PropTypes.bool,
  context: PropTypes.string
};

export function ActiveToggle({ isActive, onToggle }) {
  const { t } = useTranslation('setup');
  return (
    <ActionButton onClick={onToggle} $variant="secondary">
      {isActive ? <ToggleRight size={14} /> : <ToggleLeft size={14} />}
      {isActive ? t('resolutionManagement.deactivate') : t('resolutionManagement.activate')}
    </ActionButton>
  );
}

ActiveToggle.propTypes = {
  isActive: PropTypes.bool,
  onToggle: PropTypes.func.isRequired
};
