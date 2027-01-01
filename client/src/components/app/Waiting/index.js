// client/src/components/app/Waiting/index.js
// "Waiting for me", from the user menu: what is this person's to do, from whatever is
// switched on and whatever their role may do (the server's services/waitingService.js).
// Each part leads to the page where the thing is done; a part with nothing in it is left out.

// 1. React and React hooks
import React from 'react';

// 2. React Router
import { Link } from 'react-router-dom';

// 3. Third-party libraries
import { useTranslation } from 'react-i18next';

// 5. API and utilities
import { formatDate, formatDay } from '../../../i18n/format';

// 6. Custom hooks
import { useLocalName, useWaiting } from '../../../hooks';

// 7. Common components
import { Badge, Content, DashboardSection, EmptyState, LoadingSpinner, PageContainer, PageTitle, SecondaryText, SectionTitle, StatusCard, StatusCardDetail, StatusCardHeader, StatusCardTitle } from '../common';

function Waiting() {
  const { t } = useTranslation('issues');
  const localName = useLocalName();
  const { waiting, loading } = useWaiting();

  if (loading || !waiting) return <PageContainer><Content><PageTitle>{t('waiting.title')}</PageTitle><LoadingSpinner /></Content></PageContainer>;
  const { calls, actions, checks, holds, documents, purchases, leave, notices } = waiting;

  // One part of the page: its heading with a count, its rows, and where they are worked
  const part = (key, rows, to, row) => rows.length > 0 && (
    <DashboardSection data-testid={`waiting-${key}`}>
      <SectionTitle>{t(`waiting.parts.${key}`, { count: rows.length })}</SectionTitle>
      {rows.map(one => (
        <StatusCard key={one._id} data-waiting={one._id}>
          {row(one)}
        </StatusCard>
      ))}
      <Link to={to}>{t(`waiting.open.${key}`)}</Link>
    </DashboardSection>
  );
  const call = one => (
    <>
      <StatusCardHeader>
        <StatusCardTitle as="h3">{one.line ? `${localName(one.line, 'name')}: ` : ''}{one.description}</StatusCardTitle>
        {one.urgent && <Badge $variant="error">{t('waiting.urgent')}</Badge>}
      </StatusCardHeader>
      <SecondaryText>{t('waiting.since', { when: formatDate(one.createdAt, 'dateTime') })}{one.asksFor ? `, ${t('waiting.asksFor', { who: one.asksFor })}` : ''}</SecondaryText>
    </>
  );
  const action = one => (
    <>
      <StatusCardHeader>
        <StatusCardTitle as="h3">{one.what}</StatusCardTitle>
        {one.overdue && <Badge $variant="error">{t('waiting.late')}</Badge>}
      </StatusCardHeader>
      {(one.due?.date || one.about) && <SecondaryText>{[one.due?.date && t('waiting.dueOn', { day: formatDay(one.due.date) }), one.about].filter(Boolean).join(', ')}</SecondaryText>}
    </>
  );
  const check = one => (
    <>
      <StatusCardHeader>
        <StatusCardTitle as="h3">{one.name}{one.place ? `, ${one.place}` : ''}</StatusCardTitle>
        {one.missed && !one.due && <Badge $variant="warning">{t('waiting.notDone')}</Badge>}
      </StatusCardHeader>
      {one.startedAt && <StatusCardDetail>{t('waiting.startedAt', { when: formatDate(one.startedAt, 'dateTime') })}</StatusCardDetail>}
    </>
  );
  const document = one => (
    <StatusCardHeader>
      <StatusCardTitle as="h3">{t('waiting.documentSays', { title: one.title, version: one.version })}</StatusCardTitle>
    </StatusCardHeader>
  );
  const purchase = one => (
    <StatusCardHeader>
      <StatusCardTitle as="h3">{t('waiting.purchaseSays', { number: one.number, what: one.says })}</StatusCardTitle>
    </StatusCardHeader>
  );
  const timeOff = one => (
    <StatusCardHeader>
      <StatusCardTitle as="h3">{t('waiting.leaveSays', { name: one.name, from: formatDay(one.from) })}</StatusCardTitle>
    </StatusCardHeader>
  );
  const hold = one => (
    <StatusCardHeader>
      <StatusCardTitle as="h3">{one.line ? `${localName(one.line, 'name')}: ` : ''}{one.description}</StatusCardTitle>
    </StatusCardHeader>
  );

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('waiting.title')}</PageTitle>
        {waiting.total === 0 && <EmptyState titleAs="h2" title={t('waiting.none')} message={t('waiting.noneHelp')} />}
        {calls && part('asked', calls.asked, '/dashboard', call)}
        {calls && part('myCalls', calls.mine, '/dashboard', call)}
        {part('passedUp', actions.passedUp, '/actions', action)}
        {part('actions', actions.mine, '/actions', action)}
        {checks && part('checksDue', checks.due, '/checks', check)}
        {checks && part('checksOpen', checks.open, '/checks', check)}
        {holds && part('holds', holds.needAnswer, '/quality', hold)}
        {documents && part('documents', documents.toRead, '/document-control', document)}
        {purchases?.toApprove && part('purchasesToApprove', purchases.toApprove, '/purchase-requests', purchase)}
        {purchases?.toOrder && part('purchasesToOrder', purchases.toOrder, '/purchase-requests', purchase)}
        {leave && part('leaveToAnswer', leave.toAnswer, '/hr', timeOff)}
        {notices.unread > 0 && (
          <DashboardSection data-testid="waiting-notices">
            <Link to="/notices">{t('waiting.unread', { count: notices.unread })}</Link>
          </DashboardSection>
        )}
      </Content>
    </PageContainer>
  );
}

export default Waiting;
