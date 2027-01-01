// client/src/components/app/PlantSettings/ModuleGrants.js
// "Who uses it?": the window that follows switching a module on. A module that is on is
// held by nobody but an administrator until its permissions are given out, so this lists
// the plant's roles with the module's permissions, ticked where the role holds one already
// or where the starter role it was made from usually gets it (server/modules/), and gives
// them out in one signed step. "Not now" leaves the roles as they are.

// 1. React and React hooks
import React, { useState, useEffect, useCallback, useMemo } from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { errorMessage } from '../../../i18n/errors';

// 6. Custom hooks
import { useNotifications } from '../../../hooks/useNotifications';

// 7. Common components
import {
  Button, ErrorMessage, LoadingSpinner, MessageBanner, HelperText,
  CheckboxListContainer, CheckboxLabelHighlight, FormActions, useSignature
} from '../common';
import Modal from '../common/Modal/Modal';

// ==================== STYLED COMPONENTS ====================

const Body = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[3]};
`;

const Intro = styled.p`
  margin: 0;
  line-height: 1.5;
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const RoleGroup = styled.fieldset`
  margin: 0;
  padding: 0;
  border: 0;
  min-width: 0;
`;

const RoleName = styled.legend`
  padding: 0;
  margin-bottom: ${({ theme }) => theme.spacing[2]};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const PermissionList = styled(CheckboxListContainer)`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const PermissionText = styled.span`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[1]};
`;

const PermissionNote = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

// ==================== COMPONENT ====================

const sameSet = (a, b) => a.length === b.length && a.every(id => b.includes(id));

function ModuleGrants({ moduleKey, onClose }) {
  const { t } = useTranslation('admin');
  const sign = useSignature();
  const { showNotification } = useNotifications();
  const [state, setState] = useState({ loading: true, saving: false, error: '', data: null });
  // What is ticked, by role: { roleId: [permissionId] }
  const [ticked, setTicked] = useState({});

  useEffect(() => {
    let current = true;
    api.rbac.moduleGrants.get(moduleKey)
      .then((response) => {
        if (!current) return;
        const data = response.data;
        setTicked(Object.fromEntries(data.roles.map(role => [role._id, [...new Set([...role.holds, ...role.suggested])]])));
        setState({ loading: false, saving: false, error: '', data });
      })
      .catch((err) => {
        if (current) setState({ loading: false, saving: false, error: t('moduleGrants.loadFailed', { error: errorMessage(err) }), data: null });
      });
    return () => { current = false; };
  }, [moduleKey, t]);

  const moduleName = state.data
    ? t(`modules.${moduleKey}.label`, { defaultValue: state.data.module.name })
    : '';
  // An administrator's role holds everything already
  const roles = useMemo(() => (state.data ? state.data.roles.filter(role => !role.administrator) : []), [state.data]);
  // Only what differs from what a role holds is sent
  const changes = useMemo(
    () => roles.filter(role => !role.own && !sameSet(ticked[role._id] || [], role.holds))
      .map(role => ({ role: role._id, permissions: ticked[role._id] || [] })),
    [roles, ticked]
  );

  const toggle = useCallback((roleId, permissionId) => {
    setTicked(prev => ({
      ...prev,
      [roleId]: prev[roleId].includes(permissionId) ? prev[roleId].filter(id => id !== permissionId) : [...prev[roleId], permissionId]
    }));
  }, []);

  const handleSave = useCallback(async () => {
    const signature = await sign({ title: t('moduleGrants.signTitle'), description: t('moduleGrants.signText', { module: moduleName }) });
    if (!signature) return;
    setState(prev => ({ ...prev, saving: true, error: '' }));
    try {
      const response = await api.rbac.moduleGrants.save(moduleKey, { grants: changes, ...signature });
      showNotification({ type: 'success', message: t('moduleGrants.saved', { module: moduleName, count: response.data.changed }) });
      onClose();
    } catch (err) {
      setState(prev => ({ ...prev, saving: false, error: t('moduleGrants.saveFailed', { error: errorMessage(err) }) }));
    }
  }, [sign, t, moduleName, moduleKey, changes, showNotification, onClose]);

  return (
    <Modal.Background onClick={onClose}>
      <Modal.Content onClick={e => e.stopPropagation()}>
        <Modal.Header>
          <Modal.Title>{state.data ? t('moduleGrants.title', { module: moduleName }) : t('moduleGrants.titleLoading')}</Modal.Title>
          <Modal.CloseButton onClick={onClose} aria-label={t('moduleGrants.notNow')}>×</Modal.CloseButton>
        </Modal.Header>

        <Body>
          {state.loading && <LoadingSpinner />}
          {state.error && <ErrorMessage>{state.error}</ErrorMessage>}

          {state.data && (
            <>
              <Intro>{t('moduleGrants.intro', { module: moduleName })}</Intro>

              {roles.length === 0 && (
                <MessageBanner $variant="info">{t('moduleGrants.noRoles', { module: moduleName })}</MessageBanner>
              )}

              {roles.map(role => (
                <RoleGroup key={role._id} disabled={role.own || state.saving}>
                  <RoleName>{role.name}</RoleName>
                  {role.own && <HelperText>{t('moduleGrants.ownRole')}</HelperText>}
                  <PermissionList>
                    {state.data.permissions.map((permission) => {
                      const isTicked = (ticked[role._id] || []).includes(permission._id);
                      return (
                        <CheckboxLabelHighlight key={permission._id} $selected={isTicked}>
                          <input type="checkbox" checked={isTicked} onChange={() => toggle(role._id, permission._id)} />
                          <PermissionText>
                            <span>{permission.name}</span>
                            <PermissionNote>{permission.description}</PermissionNote>
                          </PermissionText>
                        </CheckboxLabelHighlight>
                      );
                    })}
                  </PermissionList>
                </RoleGroup>
              ))}
            </>
          )}

          <FormActions>
            <Button type="button" $variant="outline" onClick={onClose} disabled={state.saving}>
              {t('moduleGrants.notNow')}
            </Button>
            <Button type="button" $variant="primary" onClick={handleSave} disabled={state.saving || changes.length === 0}>
              {state.saving ? t('moduleGrants.saving') : t('moduleGrants.give')}
            </Button>
          </FormActions>
        </Body>
      </Modal.Content>
    </Modal.Background>
  );
}

ModuleGrants.propTypes = {
  moduleKey: PropTypes.string.isRequired,
  onClose: PropTypes.func.isRequired
};

export default ModuleGrants;
