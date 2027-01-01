// client/src/components/app/HR/Payroll.js
// Payroll (HR): a pay period's hours taken per person by pay code, downloaded as a spreadsheet,
// and the period closed once it is sent. A correction to a closed period shows in the next,
// marked as a change. The app is not a payroll: it hands payroll the hours.

// 1. React and React hooks
import React, { useCallback, useEffect, useState } from 'react';

// 3. Third-party libraries
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { errorMessage } from '../../../i18n/errors';
import { formatDay, formatNumber, plantToday } from '../../../i18n/format';
import { downloadCsv } from '../../../utils/csv';

// 6. Custom hooks
import { useNotifications } from '../../../hooks/useNotifications';

// 7. Common components
import { Badge, Button, ButtonGroup, Content, DashboardSection, FormGroup, Input, InputLabel, PageContainer, PageTitle, SecondaryText, Table, Td, Th } from '../common';

function Payroll() {
  const { t } = useTranslation('hr');
  const { showNotification } = useNotifications();
  const [day, setDay] = useState(plantToday());
  const [sent, setSent] = useState(null);

  const load = useCallback(() => {
    api.hr.payroll(day).then(res => setSent(res.data)).catch(() => setSent(null));
  }, [day]);
  useEffect(() => { load(); }, [load]);

  const download = () => {
    const rows = [[t('payroll.columns.name'), t('payroll.columns.badge'), t('payroll.columns.payCode'), t('payroll.columns.hours'), t('payroll.columns.change')],
      ...sent.rows.map(row => [row.name, row.badge, row.payCode, row.hours, row.change ? t('payroll.yes') : ''])];
    downloadCsv(`payroll-${sent.period.start}.csv`, rows);
  };
  const close = async () => {
    try {
      await api.hr.closePayroll(day);
      showNotification({ type: 'success', message: t('payroll.closedNow') });
      load();
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'hr:failed') });
    }
  };

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('payroll.title')}</PageTitle>
        <FormGroup>
          <InputLabel htmlFor="pay-day">{t('payroll.day')}</InputLabel>
          <Input id="pay-day" type="date" value={day} onChange={e => setDay(e.target.value)} />
        </FormGroup>
        {sent && (
          <DashboardSection data-testid="payroll-period">
            <p>
              {t('payroll.period', { from: formatDay(sent.period.start), to: formatDay(sent.period.end) })}{' '}
              {sent.closed && <Badge $variant="neutral">{t('payroll.closed')}</Badge>}
            </p>
            {sent.rows.length === 0 ? <SecondaryText as="p">{t('payroll.none')}</SecondaryText> : (
              <Table>
                <thead><tr><Th>{t('payroll.columns.name')}</Th><Th>{t('payroll.columns.payCode')}</Th><Th>{t('payroll.columns.hours')}</Th><Th>{t('payroll.columns.change')}</Th></tr></thead>
                <tbody>
                  {sent.rows.map((row, at) => <tr key={at}><Td>{row.name}</Td><Td>{row.payCode}</Td><Td>{formatNumber(row.hours)}</Td><Td>{row.change ? t('payroll.yes') : ''}</Td></tr>)}
                </tbody>
              </Table>
            )}
            <ButtonGroup>
              <Button type="button" $variant="outline" disabled={!sent.rows.length} onClick={download}>{t('payroll.download')}</Button>
              {!sent.closed && <Button type="button" onClick={close}>{t('payroll.close')}</Button>}
            </ButtonGroup>
          </DashboardSection>
        )}
      </Content>
    </PageContainer>
  );
}

export default Payroll;
