// client/src/components/app/Timeline/index.js - Production Line Timeline Page

import React, { useMemo, useCallback, useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { formatDate } from '../../../i18n/format';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { usePlantTerms, useLocalName, useViews } from '../../../hooks';
import {
  PageContainer,
  Content,
  PageTitle,
  MessageBanner,
  CollapsibleFilterBar,
  FilterBar,
  FilterGroup,
  FilterLabel,
  FilterInput,
  FilterSelect,
  SearchableFilterSelect,
  Button,
  ViewBar
} from '../common';
import { hasPermission } from '../../../utils/permissions';
import LoadingSpinner from '../common/LoadingSpinner/LoadingSpinner';
import EmptyState from '../common/EmptyState/EmptyState';
import Pagination from '../common/Pagination/Pagination';
import TimelineEventCard from './TimelineEventCard';
import IssueEventDetails from './IssueEventDetails';
import TimelineSummaryStats from './TimelineSummaryStats';
import TimelineEventTypeToggles from './TimelineEventTypeToggles';
import { useTimelineData } from '../../../hooks/useTimelineData';
import { getShiftForTime, formatInEST } from '../../../utils/timezone/timezoneUtils';
import { SHIFT_KEYS, SHIFTS, shiftLabel } from '../../../constants/facility';

// By shift key ('first', ...), which is what getShiftForTime returns.
// A function, because the plant's shift hours load after login.

// Filters a link can set: /timeline?line=&from=&to=&search=&shift=
function Timeline({ user }) {
  const { t } = useTranslation('reports');
  const localName = useLocalName();
  const terms = usePlantTerms();
  // The page's filters live in its address (useTimelineData): it opens the way the person
  // left it, and keeps their views
  const views = useViews('/timeline');
  // The issue entry whose details are open
  const [openEvent, setOpenEvent] = useState(null);
  const closeEvent = useCallback(() => setOpenEvent(null), []);
  const {
    filterState,
    updateFilter,
    toggleEventType,
    lines,
    linesLoading,
    events,
    summary,
    pagination,
    loading,
    error
  } = useTimelineData();

  // Line options for dropdown
  const lineOptions = useMemo(() =>
    lines.map(m => ({ value: m._id, label: localName(m, 'name') })),
    [lines, localName]
  );

  // The timeline is one line's story: open on the first line instead of an empty page.
  // A link (?line=) still picks its own.
  useEffect(() => {
    // (once the page is open the way the person left it, which may name a line)
    // (or a line it no longer has: a view kept on a line since retired, or a link mistyped)
    const known = lineOptions.some(option => option.value === filterState.lineId);
    if (views.ready && !linesLoading && lineOptions.length > 0 && !known) updateFilter('lineId', lineOptions[0].value);
  }, [views.ready, linesLoading, filterState.lineId, lineOptions, updateFilter]);

  // Current line index for prev/next navigation
  const currentLineIdx = useMemo(() => {
    if (!filterState.lineId || !lineOptions.length) return -1;
    return lineOptions.findIndex(m => m.value === filterState.lineId);
  }, [filterState.lineId, lineOptions]);

  const goToPrevLine = useCallback(() => {
    if (currentLineIdx > 0) {
      updateFilter('lineId', lineOptions[currentLineIdx - 1].value);
    }
  }, [currentLineIdx, lineOptions, updateFilter]);

  const goToNextLine = useCallback(() => {
    if (currentLineIdx >= 0 && currentLineIdx < lineOptions.length - 1) {
      updateFilter('lineId', lineOptions[currentLineIdx + 1].value);
    }
  }, [currentLineIdx, lineOptions, updateFilter]);

  // Count active filters for the CollapsibleFilterBar badge
  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filterState.shift !== 'all') count++;
    if (filterState.actor) count++;
    if (filterState.search) count++;
    return count;
  }, [filterState]);

  // Group events by shift for visual separators
  const groupedEvents = useMemo(() => {
    if (!events.length) return [];

    const groups = [];
    let currentShift = null;
    let currentDate = null;

    for (const event of events) {
      const eventShift = getShiftForTime(event.timestamp);
      const eventDate = formatInEST(event.timestamp, 'YYYY-MM-DD');

      if (eventShift !== currentShift || eventDate !== currentDate) {
        currentShift = eventShift;
        currentDate = eventDate;
        groups.push({
          shift: eventShift,
          date: eventDate,
          dateLabel: formatDate(event.timestamp, 'fullDate'),
          // Between shifts (a plant that does not run around the clock) there is no shift to name
          shiftLabel: shiftLabel(eventShift) || t('common:shifts.none'),
          events: []
        });
      }

      groups[groups.length - 1].events.push(event);
    }

    return groups;
  }, [events, t]);

  const hasPrev = currentLineIdx > 0;
  const hasNext = currentLineIdx >= 0 && currentLineIdx < lineOptions.length - 1;

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('timeline.title', { line: terms.line })}</PageTitle>

        {/* The page as the person left it, and their own saved views of it */}
        <ViewBar page="/timeline" views={views} user={user} />

        {/* Line selector with prev/next nav */}
        <LineSelectRow>
          <LineNavGroup>
            <NavButton onClick={goToPrevLine} disabled={!hasPrev} title={t('timeline.previous', { line: terms.lower.line })}>
              <ChevronLeft size={18} />
            </NavButton>
            <FilterGroup style={{ flex: 1, minWidth: 200 }}>
              <FilterLabel>{terms.line}</FilterLabel>
              <SearchableFilterSelect
                value={filterState.lineId}
                onChange={(e) => updateFilter('lineId', e.target.value)}
                options={lineOptions}
                placeholder={linesLoading ? t('common:actions.loading') : t('timeline.selectLine', { line: terms.lower.line })}
                disabled={linesLoading}
              />
            </FilterGroup>
            <NavButton onClick={goToNextLine} disabled={!hasNext} title={t('timeline.next', { line: terms.lower.line })}>
              <ChevronRight size={18} />
            </NavButton>
            {filterState.lineId && lineOptions.length > 0 && (
              <LineCounter>
                {currentLineIdx + 1} / {lineOptions.length}
              </LineCounter>
            )}
          </LineNavGroup>
          <FilterGroup style={{ minWidth: 140 }}>
            <FilterLabel>{t('timeline.startDate')}</FilterLabel>
            <FilterInput
              type="date"
              value={filterState.startDate}
              onChange={(e) => updateFilter('startDate', e.target.value)}
            />
          </FilterGroup>
          <FilterGroup style={{ minWidth: 140 }}>
            <FilterLabel>{t('timeline.endDate')}</FilterLabel>
            <FilterInput
              type="date"
              value={filterState.endDate}
              onChange={(e) => updateFilter('endDate', e.target.value)}
            />
          </FilterGroup>
        </LineSelectRow>

        {/* Additional filters - collapsible */}
        {filterState.lineId && (
          <CollapsibleFilterBar title={t('timeline.moreFilters')} activeFilterCount={activeFilterCount}>
            <FilterBar>
              <FilterGroup>
                <FilterLabel>{t('timeline.shift')}</FilterLabel>
                <FilterSelect
                  value={filterState.shift}
                  onChange={(e) => updateFilter('shift', e.target.value)}
                >
                  <option value="all">{t('timeline.allShifts')}</option>
                  {/* By the shift's key, as a link from Issue Analytics sets it */}
                  {SHIFT_KEYS.map(key => (
                    <option key={key} value={key}>{SHIFTS[key].name}</option>
                  ))}
                </FilterSelect>
              </FilterGroup>
              <FilterGroup>
                <FilterLabel>{t('timeline.search')}</FilterLabel>
                <FilterInput
                  type="text"
                  aria-label={t('timeline.searchEvents')}
                  placeholder={t('timeline.searchEvents')}
                  value={filterState.search}
                  onChange={(e) => updateFilter('search', e.target.value)}
                />
              </FilterGroup>
            </FilterBar>
          </CollapsibleFilterBar>
        )}

        {/* Content area */}
        {!linesLoading && lines.length === 0 ? (
          <EmptyState
            title={t('issues:board.noLinesYet', { lines: terms.lower.lines })}
            message={t('timeline.noLines', { line: terms.lower.line })}
          >
            {hasPermission(user, 'MANAGE_LINES') && (
              <Button as={Link} to="/assets/lines" $variant="primary">
                <Plus size={16} /> {t('issues:board.addFirstLine', { line: terms.lower.line })}
              </Button>
            )}
          </EmptyState>
        ) : !filterState.lineId ? (
          <EmptyState message={t('timeline.selectToView', { line: terms.lower.line })} />
        ) : loading ? (
          <LoadingSpinner message={t('timeline.loadingTimeline')} />
        ) : error ? (
          <MessageBanner $variant="error">{error}</MessageBanner>
        ) : (
          <>
            {/* Event type toggles */}
            <TimelineEventTypeToggles
              activeTypes={filterState.eventTypes}
              onToggle={toggleEventType}
              counts={summary}
            />

            {/* Summary stats */}
            <TimelineSummaryStats summary={summary} searching={Boolean(filterState.search)} />

            {/* Timeline events */}
            {events.length === 0 ? (
              <EmptyState message={t('timeline.noEventsFoundForThe')} />
            ) : (
              <TimelineList>
                {groupedEvents.map((group) => (
                  <ShiftGroup key={`${group.date}-${group.shift}`}>
                    <ShiftDivider>
                      <ShiftLine />
                      <ShiftLabel>
                        {group.dateLabel} &mdash; {group.shiftLabel}
                        <ShiftCount>{t('timeline.events', { count: group.events.length })}</ShiftCount>
                      </ShiftLabel>
                      <ShiftLine />
                    </ShiftDivider>
                    {group.events.map(event => (
                      <TimelineEventCard key={event._id} event={event} onOpen={setOpenEvent} />
                    ))}
                  </ShiftGroup>
                ))}
              </TimelineList>
            )}

            {/* Pagination */}
            {pagination.totalPages > 1 && (
              <Pagination
                currentPage={pagination.page}
                totalPages={pagination.totalPages}
                totalItems={pagination.total}
                itemsPerPage={pagination.limit}
                onPageChange={(newPage) => updateFilter('page', newPage)}
                itemName="events"
              />
            )}
          </>
        )}
      </Content>
      <IssueEventDetails event={openEvent} onClose={closeEvent} />
    </PageContainer>
  );
}

Timeline.propTypes = {
  user: PropTypes.object
};

// (its filters are its address: a new link while it is open, another line or other dates
// from the demo tour, or a saved view, moves it)
export default Timeline;

// ==================== STYLED COMPONENTS ====================

const LineSelectRow = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[3]};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  flex-wrap: wrap;
  align-items: flex-end;
`;

const LineNavGroup = styled.div`
  display: flex;
  align-items: flex-end;
  gap: ${({ theme }) => theme.spacing[2]};
  flex: 1;
  max-width: 420px;
`;

const NavButton = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background: ${({ theme }) => theme.colors.neutral.background.light};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.fast};
  flex-shrink: 0;

  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.colors.neutral.background.light};
    border-color: ${({ theme }) => theme.colors.primary.main};
    color: ${({ theme }) => theme.colors.primary.text};
  }

  &:disabled {
    opacity: 0.35;
    cursor: not-allowed;
  }
`;

const LineCounter = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  white-space: nowrap;
  padding-bottom: ${({ theme }) => theme.spacing[2]};
`;

const TimelineList = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing[4]};
`;

const ShiftGroup = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing[4]};
`;

const ShiftDivider = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[3]};
  margin-bottom: ${({ theme }) => theme.spacing[3]};
`;

const ShiftLine = styled.div`
  flex: 1;
  height: 1px;
  background: ${({ theme }) => theme.colors.neutral.border.main};
`;

const ShiftLabel = styled.span`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  white-space: nowrap;
`;

const ShiftCount = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.regular};
  color: ${({ theme }) => theme.colors.neutral.text.hint};
`;
