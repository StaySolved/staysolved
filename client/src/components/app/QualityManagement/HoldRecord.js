// client/src/components/app/QualityManagement/HoldRecord.js
// One hold's whole record on one page, to read or to print (/quality/holds/:id): what is on
// hold and where it came from, who placed it and when, the clean point, how much and where,
// each disposition with who said it (a concession with its limit), and each step checked
// again. It records; it stops nothing.

// 1. React and React hooks
import React, { useEffect, useState } from 'react';

// 2. React Router
import { useParams } from 'react-router-dom';

// 3. Third-party libraries
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Printer } from 'lucide-react';

// 5. API and utilities
import { api } from '../../../utils/apiClient';
import { formatDate, formatDay } from '../../../i18n/format';

// 6. Custom hooks
import { useList } from '../../../hooks/useList';

// 7. Common components
import { Button, Content, DashboardSection, EmptyState, LoadingSpinner, PageContainer, PageTitle, SectionTitle, SecondaryText } from '../common';
import { useHoldWords } from './HoldWhere';

const Facts = styled.dl`
  display: grid;
  grid-template-columns: minmax(8rem, max-content) 1fr;
  gap: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[3]}`};
  margin: 0;

  dt { font-weight: ${({ theme }) => theme.typography.fontWeights.bold}; }
  dd { margin: 0; overflow-wrap: anywhere; }
`;

const List = styled.ul`
  margin: 0;
  padding-left: ${({ theme }) => theme.spacing[5]};
`;

const NoPrint = styled.div`
  @media print { display: none; }
`;

function HoldRecord() {
  const { id } = useParams();
  const { t } = useTranslation('quality');
  const dispositions = useList('dispositions');
  const holdWords = useHoldWords();
  const [row, setRow] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    api.quality.hold(id).then((res) => { if (!active) return; if (res?.data?.issue) setRow(res.data.issue); else setFailed(true); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [id]);

  if (failed) return <PageContainer><Content><EmptyState titleAs="h1" title={t('holdRecord.notFound')} message="" /></Content></PageContainer>;
  if (!row) return <PageContainer><Content><LoadingSpinner /></Content></PageContainer>;
  const hold = row.qualityHold || {};
  const details = hold.holdDetails || {};
  const words = holdWords(hold);
  const when = value => (value ? formatDate(value, 'dateTime') : '');
  const fact = (label, value) => (value ? <React.Fragment key={label}><dt>{label}</dt><dd>{value}</dd></React.Fragment> : null);

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('holdRecord.title', { what: row.description })}</PageTitle>
        <NoPrint>
          <Button type="button" $variant="outline" $size="sm" onClick={() => window.print()}>
            <Printer size={16} aria-hidden="true" /> {t('holdRecord.print')}
          </Button>
        </NoPrint>

        <DashboardSection data-testid="hold-facts">
          <SectionTitle>{t('holdRecord.what')}</SectionTitle>
          <Facts>
            {fact(t('holdRecord.said'), row.description)}
            {fact(t('holdRecord.source'), t(`placeHold.sources.${hold.source || 'issue'}`))}
            {fact(t('holdRecord.line'), row.line?.name)}
            {fact(t('holdRecord.products'), (hold.affectedProductNames || []).join(', '))}
            {fact(t('holdRecord.onHold'), hold.productOnHold === 'no' ? t('holdRecord.notOnHold', { why: hold.notOnHoldReason || '' }) : hold.productOnHold === 'yes' ? t('holdRecord.yes') : t('holdRecord.notAnswered'))}
            {fact(t('holdRecord.placed'), details.holdPlacedAt && t('holdRecord.by', { when: when(details.holdPlacedAt), name: details.holdPlacedBy?.name || '' }))}
            {fact(t('holdRecord.tag'), details.holdTagNumber)}
            {fact(t('holdRecord.cleanPoint'), hold.cleanPointDescription)}
            {fact(t('holdRecord.quantity'), words.quantity)}
            {fact(t('holdRecord.where'), words.places || details.location)}
          </Facts>
        </DashboardSection>

        <DashboardSection data-testid="hold-dispositions">
          <SectionTitle>{t('holdRecord.dispositions')}</SectionTitle>
          {!(hold.productDispositions || []).length ? <SecondaryText as="p">{t('holdRecord.noDispositions')}</SecondaryText> : (
            <List>
              {hold.productDispositions.flatMap(product => product.dispositions.map((one, index) => (
                <li key={`${product.productName}-${index}`} data-disposition>
                  {t('holdRecord.disposition', { product: product.productName, what: dispositions.nameOf(one.status), amount: one.quantity })}
                  {one.concession?.limit ? ` ${t('holdRecord.concession', { limit: one.concession.limit })}` : ''}
                  {one.concession?.until ? ` ${t('holdRecord.until', { day: formatDay(one.concession.until) })}` : ''}
                  {one.notes ? ` ${one.notes}` : ''}
                  {' '}<SecondaryText as="span">{t('holdRecord.by', { when: when(one.dispositionedAt), name: one.dispositionedBy?.name || '' })}</SecondaryText>
                </li>
              )))}
            </List>
          )}
        </DashboardSection>

        {(hold.rechecks || []).length > 0 && (
          <DashboardSection data-testid="hold-rechecks">
            <SectionTitle>{t('holdRecord.rechecks')}</SectionTitle>
            <List>
              {hold.rechecks.map(step => (
                <li key={step._id} data-recheck>
                  {step.done
                    ? (step.bad
                      ? t('holdRecord.recheckDoneBad', { what: dispositions.nameOf(step.status), amount: step.quantity, good: step.good, bad: step.bad, badWhat: dispositions.nameOf(step.badStatus) })
                      : t('holdRecord.recheckDone', { what: dispositions.nameOf(step.status), amount: step.quantity, good: step.good }))
                    : t('holdRecord.recheckWaiting', { what: dispositions.nameOf(step.status), amount: step.quantity })}
                  {step.done && <>{' '}<SecondaryText as="span">{t('holdRecord.by', { when: when(step.at), name: step.by?.name || '' })}</SecondaryText></>}
                </li>
              ))}
            </List>
          </DashboardSection>
        )}
      </Content>
    </PageContainer>
  );
}

export default HoldRecord;
