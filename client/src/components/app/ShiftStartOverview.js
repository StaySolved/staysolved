// client/src/components/app/ShiftStartOverview.js
// On the Shift Report, under the handover note: what else is waiting as the shift starts.
// Preventive maintenance that is overdue or due today, today's changeovers and product on
// hold each had a page of their own, so a supervisor opened four pages to start a shift
//. A card shows only where the plant uses that module and the person
// may see it.

// 1. React and React hooks
import React from 'react';

// 2. React Router
import { Link } from 'react-router-dom';

// 3. Third-party libraries
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

// 4. Icons
import { ArrowRightLeft, Hourglass, PackageSearch, ShieldAlert, Wrench } from 'lucide-react';

// 5. API and utilities
import { formatDate, timeAgo } from '../../i18n/format';

// 6. Custom hooks
import { useList } from '../../hooks/useList';
import { useLocalName, useProblemName, useShiftStartOverview } from '../../hooks';

// 8. Components
import {
  Badge,
  Button,
  ContentGrid,
  DashboardSection,
  List,
  SectionCard,
  SectionCardContent,
  SectionCardHeader,
  SectionCardTitle,
  SectionTitle,
  SecondaryText
} from './common';

// The rows a card lists before it says "and N more"
const ROWS_SHOWN = 4;

const TitleWithIcon = styled(SectionCardTitle)`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const Row = styled.li`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  padding: ${({ theme }) => `${theme.spacing[2]} 0`};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  overflow-wrap: anywhere;
`;

const CardFooter = styled.div`
  margin-top: ${({ theme }) => theme.spacing[3]};

  @media print {
    display: none;
  }
`;

/** One card: a title with its count, a few rows, and the way to the full page */
function OverviewCard({ icon: Icon, title, count, countVariant, empty, rows, more, to, linkText }) {
  return (
    <SectionCard>
      <SectionCardHeader>
        <TitleWithIcon><Icon size={18} aria-hidden="true" /> {title}</TitleWithIcon>
        <Badge $variant={count ? countVariant : 'success'}>{count}</Badge>
      </SectionCardHeader>
      <SectionCardContent>
        {rows.length === 0 ? <SecondaryText>{empty}</SecondaryText> : (
          <List>
            {rows.map(row => (
              <Row key={row.key}>
                <span>{row.text}</span>
                {row.note && <SecondaryText as="span">{row.note}</SecondaryText>}
              </Row>
            ))}
          </List>
        )}
        {more && <SecondaryText>{more}</SecondaryText>}
        <CardFooter>
          <Button as={Link} to={to} $variant="outline" $size="sm">{linkText}</Button>
        </CardFooter>
      </SectionCardContent>
    </SectionCard>
  );
}

OverviewCard.propTypes = {
  icon: PropTypes.elementType.isRequired,
  title: PropTypes.string.isRequired,
  count: PropTypes.number.isRequired,
  countVariant: PropTypes.string.isRequired,
  empty: PropTypes.string.isRequired,
  rows: PropTypes.arrayOf(PropTypes.shape({ key: PropTypes.string, text: PropTypes.string, note: PropTypes.string })).isRequired,
  more: PropTypes.string,
  to: PropTypes.string.isRequired,
  linkText: PropTypes.string.isRequired
};

function ShiftStartOverview({ user }) {
  const { t } = useTranslation('reports');
  // What a wait is for, in the plant's words
  const waitKinds = useList('wait_kinds');
  const localName = useLocalName();
  const problemName = useProblemName();
  const { loading, shows, pm, changeovers, holds, temporaryFixes, waitingForParts } = useShiftStartOverview(user);

  const cards = [shows.pm, shows.changeovers, shows.quality, shows.temporary, shows.parts].filter(Boolean).length;
  if (!cards || loading) return null;

  const shown = list => list.slice(0, ROWS_SHOWN);
  const more = list => (list.length > ROWS_SHOWN ? t('startOfShift.more', { count: list.length - ROWS_SHOWN }) : undefined);

  const pmTasks = [
    ...pm.overdue.map(task => ({ ...task, note: t('startOfShift.overdue') })),
    ...pm.today.map(task => ({ ...task, note: t('startOfShift.dueToday') }))
  ];
  const lineOf = record => localName(record.lineId || record.line, 'name') || '';
  // A changeover keeps the toolings themselves, each with its name
  const toolingNames = kept => (kept || []).map(tooling => localName(tooling, 'name')).join(', ');

  return (
    <DashboardSection>
      <SectionTitle>{t('startOfShift.title')}</SectionTitle>
      {/* At most three across: a fourth card (temporary fixes) starts a second row */}
      <ContentGrid $columns={Math.min(cards, 3)}>
        {shows.pm && (
          <OverviewCard
            icon={Wrench}
            title={t('startOfShift.pm')}
            count={pmTasks.length}
            countVariant={pm.overdue.length ? 'error' : 'warning'}
            empty={t('startOfShift.pmNone')}
            rows={shown(pmTasks).map(task => ({ key: String(task._id), text: task.place?.name ? `${task.name}, ${task.place.name}` : task.name, note: task.note }))}
            more={more(pmTasks)}
            to="/pm"
            linkText={t('startOfShift.openPm')}
          />
        )}
        {shows.changeovers && (
          <OverviewCard
            icon={ArrowRightLeft}
            title={t('startOfShift.changeovers')}
            count={changeovers.length}
            countVariant="info"
            empty={t('startOfShift.changeoversNone')}
            rows={shown(changeovers).map(c => ({
              key: String(c._id),
              text: `${lineOf(c)}: ${toolingNames(c.fromToolings) || t('startOfShift.freshSetup')} → ${toolingNames(c.toToolings)}`,
              note: c.status === 'in_progress' ? t('startOfShift.inProgress') : formatDate(c.scheduledStart, 'time')
            }))}
            more={more(changeovers)}
            to="/changeovers"
            linkText={t('startOfShift.openChangeovers')}
          />
        )}
        {shows.quality && (
          <OverviewCard
            icon={ShieldAlert}
            title={t('startOfShift.holds')}
            count={holds.length}
            countVariant="warning"
            empty={t('startOfShift.holdsNone')}
            rows={shown(holds).map(issue => ({
              key: String(issue._id),
              text: `${lineOf(issue)}: ${problemName(issue.description)}`,
              note: timeAgo(issue.qualityHold?.holdDetails?.holdPlacedAt || issue.createdAt)
            }))}
            more={more(holds)}
            to="/quality"
            linkText={t('startOfShift.openHolds')}
          />
        )}
        {/* Only while one is in place: a fix someone marked temporary, until it is made permanent */}
        {shows.temporary && (
          <OverviewCard
            icon={Hourglass}
            title={t('startOfShift.temporaryFixes')}
            count={temporaryFixes.length}
            countVariant="warning"
            empty=""
            rows={shown(temporaryFixes).map(fix => ({
              key: String(fix._id),
              text: `${localName(fix.line, 'name')}: ${problemName(fix.problem)}${fix.needs ? `. ${t('startOfShift.needs', { needs: fix.needs })}` : ''}`,
              note: timeAgo(fix.fixedAt)
            }))}
            more={more(temporaryFixes)}
            to="/dashboard"
            linkText={t('startOfShift.openBoard')}
          />
        )}
        {/* Only while something waits: issues where work has stopped until a part arrives */}
        {shows.parts && (
          <OverviewCard
            icon={PackageSearch}
            title={t('startOfShift.waitingForParts')}
            count={waitingForParts.length}
            countVariant="warning"
            empty=""
            rows={shown(waitingForParts).map(wait => ({
              key: String(wait._id),
              text: `${localName(wait.line, 'name')}: ${problemName(wait.problem)}. ${t('startOfShift.waitingFor', { kind: waitKinds.nameOf(wait.kind || 'parts') })}${wait.note ? ` (${wait.note})` : ''}`,
              note: wait.since ? timeAgo(wait.since) : undefined
            }))}
            more={more(waitingForParts)}
            to="/dashboard"
            linkText={t('startOfShift.openBoard')}
          />
        )}
      </ContentGrid>
    </DashboardSection>
  );
}

ShiftStartOverview.propTypes = {
  user: PropTypes.object
};

export default ShiftStartOverview;
