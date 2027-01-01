// client/src/components/app/HR/WhoIsOff.js
// Who is off (HR), this week and next, by crew, trade and area: approved time off and
// unplanned leave, the leave type said only where the type lets it or the person may see
// absences; and, for whoever may see balances, absence by month.

// 1. React and React hooks
import React, { useEffect, useMemo, useState } from 'react';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { hasPermission } from '../../../utils/permissions';
import { formatDay, formatNumber, plantDayOffset, plantToday } from '../../../i18n/format';

// 6. Custom hooks
import { useList } from '../../../hooks/useList';

// 7. Common components
import { Content, DashboardSection, PageContainer, PageTitle, SecondaryText, SectionTitle, Select } from '../common';

const BY = ['crew', 'trades', 'areas'];

function WhoIsOff({ user }) {
  const { t } = useTranslation('hr');
  const types = useList('leave_types');
  const [off, setOff] = useState(null);
  const [by, setBy] = useState('crew');
  const [months, setMonths] = useState([]);

  useEffect(() => {
    api.hr.off(plantToday(), plantDayOffset(13)).then(res => setOff(res.data?.off || [])).catch(() => setOff([]));
    if (hasPermission(user, 'VIEW_LEAVE_BALANCES')) api.hr.byMonth(12).then(res => setMonths(res.data?.months || [])).catch(() => {});
  }, [user]);

  const groups = useMemo(() => {
    const out = new Map();
    for (const one of off || []) {
      const keys = by === 'crew' ? [one.crew || t('off.noGroup')] : (one[by]?.length ? one[by] : [t('off.noGroup')]);
      for (const key of keys) out.set(key, [...(out.get(key) || []), one]);
    }
    return [...out.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [off, by, t]);

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('off.title')}</PageTitle>
        <Select aria-label={t('off.by')} value={by} onChange={e => setBy(e.target.value)}>
          {BY.map(one => <option key={one} value={one}>{t(`off.byWhat.${one}`)}</option>)}
        </Select>
        <DashboardSection data-testid="who-is-off">
          {off && off.length === 0 && <SecondaryText as="p">{t('off.nobody')}</SecondaryText>}
          {groups.map(([group, rows]) => (
            <div key={group}>
              <SectionTitle>{group}</SectionTitle>
              <ul>{rows.map((one, at) => <li key={at}>{`${formatDay(one.day)}: ${one.name} · ${one.says || t('off.off')}`}</li>)}</ul>
            </div>
          ))}
        </DashboardSection>
        {months.length > 0 && (
          <DashboardSection data-testid="absence-by-month">
            <SectionTitle>{t('off.byMonth')}</SectionTitle>
            <ul>
              {months.map(one => (
                <li key={one.month}>
                  {`${one.month}: ${t('hours', { hours: formatNumber(Math.round(one.minutes / 6) / 10) })}`}
                  {Object.keys(one.byType || {}).length > 0 && ` (${Object.entries(one.byType).map(([type, minutes]) => `${types.nameOf(type)} ${formatNumber(Math.round(minutes / 6) / 10)}`).join(', ')})`}
                </li>
              ))}
            </ul>
          </DashboardSection>
        )}
      </Content>
    </PageContainer>
  );
}

WhoIsOff.propTypes = {
  user: PropTypes.object
};

export default WhoIsOff;
