// client/src/components/app/RBAC/RoleLevels.js
// What a role holds, set as a level for each area ("Lines and calls: Fix") and a few single
// ticks (a signature, a decision someone else must not make, a page that names people).
// A level holds its own permissions and those of the levels before it; the areas and levels
// are the server's (server/modules, sent with the plant's settings). Levels only show and
// set permissions: the role still holds permissions, and an area whose permissions are not
// exactly one level shows "Custom" until a level is picked. Only the areas of the core and
// of the modules that are on are shown (the permissions the server offers).

// 1. React and React hooks
import React, { useMemo } from 'react';

// 2. PropTypes
import PropTypes from 'prop-types';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 6. Custom hooks
import { usePlantSettings } from '../../../hooks';

// 7. Common components
import { Select, SimpleCheckbox, HelperText } from '../common';

const Rows = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const Row = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing[1]} ${({ theme }) => theme.spacing[3]};
  padding: ${({ theme }) => theme.spacing[2]} 0;
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};

  label {
    flex: 1 1 12rem;
    font-size: ${({ theme }) => theme.typography.fontSizes.sm};
    color: ${({ theme }) => theme.colors.neutral.text.primary};
  }

  select {
    flex: 0 1 14rem;
    min-width: 0;
  }
`;

const AlsoTitle = styled.h3`
  margin: ${({ theme }) => theme.spacing[4]} 0 ${({ theme }) => theme.spacing[1]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const NONE = '';
const CUSTOM = 'custom';

/**
 * The rows of the role form.
 * @param {Object[]} permissions - the permissions a role can be given ({ _id, key, name })
 * @param {string[]} selected - the ids the role holds
 * @param {(ids: string[]) => void} onChange - the ids it holds after a change
 */
function RoleLevels({ permissions, selected, onChange, disabled }) {
  const { t } = useTranslation('admin');
  const { roleAreas, aloneTicks } = usePlantSettings();

  const idOf = useMemo(() => new Map(permissions.map(p => [p.key, p._id])), [permissions]);
  const nameOf = useMemo(() => new Map(permissions.map(p => [p.key, p.name])), [permissions]);

  // Each area with, for each level, the ids it holds (its own and those before it); an area
  // none of whose permissions is offered (its module is off) is left out
  const areas = useMemo(() => roleAreas.map((area) => {
    let upTo = [];
    const levels = area.levels.map((level) => {
      upTo = [...upTo, ...level.permissions.map(key => idOf.get(key)).filter(Boolean)];
      return { key: level.key, ids: upTo };
    });
    return { key: area.key, levels, ids: levels[levels.length - 1]?.ids || [] };
  }).filter(area => area.ids.length > 0), [roleAreas, idOf]);

  const held = useMemo(() => new Set(selected.map(String)), [selected]);

  const levelOf = (area) => {
    const holds = area.ids.filter(id => held.has(String(id)));
    if (!holds.length) return NONE;
    const exact = area.levels.find(level => level.ids.length === holds.length && level.ids.every(id => held.has(String(id))));
    return exact ? exact.key : CUSTOM;
  };

  const pick = (area, levelKey) => {
    // Custom is what the role holds now: picking it again changes nothing
    if (levelKey === CUSTOM) return;
    const level = area.levels.find(one => one.key === levelKey);
    const others = selected.filter(id => !area.ids.some(one => String(one) === String(id)));
    onChange([...others, ...(level ? level.ids : [])]);
  };

  const tick = (id, on) => onChange(on ? [...selected, id] : selected.filter(one => String(one) !== String(id)));

  const ticks = aloneTicks.filter(key => idOf.has(key));

  return (
    <div data-testid="role-levels">
      <Rows>
        {areas.map((area) => {
          const value = levelOf(area);
          const id = `role-area-${area.key}`;
          return (
            <Row key={area.key}>
              <label htmlFor={id}>{t(`roleManagement.areas.${area.key}`)}</label>
              <Select id={id} value={value} onChange={e => pick(area, e.target.value)} disabled={disabled}>
                <option value={NONE}>{t('roleManagement.levelNone')}</option>
                {area.levels.map(level => (
                  <option key={level.key} value={level.key}>{t(`roleManagement.levels.${area.key}.${level.key}`)}</option>
                ))}
                {/* Shown only while the role holds something that is no level */}
                {value === CUSTOM && <option value={CUSTOM}>{t('roleManagement.levelCustom')}</option>}
              </Select>
            </Row>
          );
        })}
      </Rows>
      {ticks.length > 0 && (
        <>
          <AlsoTitle>{t('roleManagement.also')}</AlsoTitle>
          <HelperText>{t('roleManagement.alsoHelp')}</HelperText>
          {ticks.map(key => (
            <SimpleCheckbox key={key}>
              <input
                type="checkbox"
                checked={held.has(String(idOf.get(key)))}
                onChange={e => tick(idOf.get(key), e.target.checked)}
                disabled={disabled}
              />
              {t(`roleManagement.alone.${key}`, { defaultValue: nameOf.get(key) })}
            </SimpleCheckbox>
          ))}
        </>
      )}
    </div>
  );
}

RoleLevels.propTypes = {
  permissions: PropTypes.arrayOf(PropTypes.shape({ _id: PropTypes.string, key: PropTypes.string, name: PropTypes.string })).isRequired,
  selected: PropTypes.arrayOf(PropTypes.string).isRequired,
  onChange: PropTypes.func.isRequired,
  disabled: PropTypes.bool
};

RoleLevels.defaultProps = { disabled: false };

export default RoleLevels;
