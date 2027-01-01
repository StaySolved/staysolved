// client/src/components/app/LineDashboard/LineDashboard.js

import React, { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import PropTypes from 'prop-types';
import styled from 'styled-components';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Factory, Plus, Settings2, ExternalLink, ChevronDown, ChevronRight } from 'lucide-react';
import { usePlantTerms, useLocalName } from '../../../hooks';
import { DEMO_URL } from '../../../constants/app';
import LineDetailsModal from '../LineDetailsModal';
import { 
  ErrorMessage, 
  DashboardContainer,
  ButtonGroup,
  Button,
  Grid,
  LoadingSpinner,
  EmptyState,
  ConnectionStatus
} from '../common';
import LineCard from './components/LineCard';
import MyLinesToday from './components/MyLinesToday';
import { hasPermission } from '../../../utils/permissions';
import { linesByArea, foldsQuietAreas } from '../../../utils/boardAreas';
import SettingsWindow from '../SetupSheets/SettingsWindow';
import { LineGuidesSection } from '../LineGuides';
import { LineSignalsSection } from '../PLCMonitoring';
import Modal from '../common/Modal/Modal';
import websocketClient from '../../../utils/websocketClient';
import { mixins } from '../../../styles/app/theme';

const Legend = styled.p`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[4]}`};
  margin: 0 0 ${({ theme }) => theme.spacing[3]};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};

  span {
    display: inline-flex;
    align-items: center;
    gap: ${({ theme }) => theme.spacing[2]};
  }
`;

const Swatch = styled.span`
  width: 14px;
  height: 14px;
  border-radius: 3px;
  background: ${({ theme, $status }) => ({
    open: theme.colors.status.error,
    in_progress: theme.colors.status.warning,
    long_term_action: theme.colors.status.info
  }[$status])};
`;

// An area's heading on the board: its name, how many of its lines have something open, and
// a tap to fold or unfold it. On a big board an area with nothing open starts folded
// (utils/boardAreas.js), so a plant with sixty lines sees the ones that need someone.
const AreaSection = styled.section`
  margin-bottom: ${({ theme }) => theme.spacing[4]};
`;

const AreaHeading = styled.h2`
  margin: 0 0 ${({ theme }) => theme.spacing[2]};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
`;

const AreaToggle = styled.button`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  width: 100%;
  min-height: 44px;
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background: ${({ theme }) => theme.colors.neutral.background.light};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  font: inherit;
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  text-align: left;
  cursor: pointer;

  &:focus-visible {
    ${mixins.focusRing}
  }
`;

const AreaCount = styled.span`
  margin-left: auto;
  font-weight: ${({ theme }) => theme.typography.fontWeights.normal};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

// Lines stay in name order unless this device chose otherwise: on a floor board, lines
// changing places whenever an issue comes in hides the one people look for
const SORT_KEY = 'staysolved.boardSort';
function savedSort() {
  try {
    return localStorage.getItem(SORT_KEY) === 'priority' ? 'priority' : 'name';
  } catch {
    return 'name';
  }
}

function LineDashboard({ 
  user = null, 
  lines = [], 
  loading = false,
  displayMode = 'normal', // 'normal' or 'wall'
  getConnectionStatus = null // Connection status function from useDashboardData
}) {
  const terms = usePlantTerms();
  const { t } = useTranslation('issues');
  const localName = useLocalName();
  const [dashboardState, setDashboardState] = useState({
    selectedLine: null,
    error: null,
    isLoading: false,
    sortBy: savedSort()
  });
  const chooseSort = useCallback((sortBy) => {
    try { localStorage.setItem(SORT_KEY, sortBy); } catch { /* a private window keeps it for now only */ }
    setDashboardState(prev => ({ ...prev, sortBy }));
  }, []);

  const [parameterModalLine, setParameterModalLine] = useState(null);
  const [docsModalLine, setDocsModalLine] = useState(null);
  const [signalsModalLine, setSignalsModalLine] = useState(null);
  const [localLines, setLocalLines] = useState(lines);
  const refreshTimeoutRef = useRef();

  // Update local lines when props change
  useEffect(() => {
    setLocalLines(lines);
  }, [lines]);

  const canViewParameters = useMemo(() => 
    user && hasPermission(user, 'VIEW_PARAMETERS'),
    [user]
  );

  // Real-time updates for line dashboard
  useEffect(() => {
    const handleRealTimeUpdate = (update) => {
      switch (update.type) {
        case 'ISSUE_CREATED':
        case 'ISSUE_STATUS_UPDATED':
        case 'ISSUE_DELETED':
        case 'ISSUE_UPDATED':
        case 'ISSUE_RESOLVED':
          // Update issue counts for the affected line
          if (update.data.lineId) {
            setLocalLines(prev => prev.map(line => {
              if (line._id === update.data.lineId) {
                // Recalculate issue counts based on the update
                let updatedLine = { ...line };
                
                if (update.type === 'ISSUE_CREATED') {
                  updatedLine.openIssuesCount = (line.openIssuesCount || 0) + 1;
                } else if (update.type === 'ISSUE_DELETED') {
                  updatedLine.openIssuesCount = Math.max((line.openIssuesCount || 0) - 1, 0);
                } else if (update.type === 'ISSUE_STATUS_UPDATED' || update.type === 'ISSUE_RESOLVED') {
                  // For status updates, we'd need more specific logic
                  // For now, we'll trigger a refresh to get accurate counts
                  // This could be optimized by tracking the previous status
                }
                
                return updatedLine;
              }
              return line;
            }));
          }
          break;

        case 'LINE_CREATED':
          // Add new line to the list
          if (update.data.line && !localLines.some(m => m._id === update.data.line._id)) {
            setLocalLines(prev => [...prev, { ...update.data.line, openIssuesCount: 0 }]);
          }
          break;

        case 'LINE_DELETED':
          // Remove line from the list
          if (update.data.lineId) {
            setLocalLines(prev => prev.filter(line => line._id !== update.data.lineId));
          }
          break;

        case 'HELP_REQUEST_STATE_CHANGED':
        case 'HELP_REQUEST_TOGGLED':
          // Help request updates are handled by the parent Dashboard component
          // but we can show a brief visual indicator here if needed
          break;

        default:
          // Unknown update type - ignore
          break;
      }
    };

    // Subscribe to real-time updates
    websocketClient.on('realtime:update', handleRealTimeUpdate);

    return () => {
      websocketClient.off('realtime:update', handleRealTimeUpdate);
    };
  }, [localLines]);

  // A tap on one of a card's issues opens the window at that issue
  const handleLineClick = useCallback((line, issueId = null) => {
    setDashboardState(prev => ({ ...prev, selectedLine: line, focusIssueId: issueId }));
  }, []);

  // ?line=<id> opens that line's window once the lines are there (the demo tour's last step),
  // at the problem nobody is on yet where there is one: "Now fix one" opened on the report
  // form, with the problem to fix below a screen of buttons
  const [searchParams, setSearchParams] = useSearchParams();
  const openLineId = searchParams.get('line');
  useEffect(() => {
    if (!openLineId) return;
    const line = localLines.find(m => m._id === openLineId);
    if (!line) return;
    handleLineClick(line, line.openIssues?.[0]?._id || null);
    setSearchParams({}, { replace: true });
  }, [openLineId, localLines, handleLineClick, setSearchParams]);

  const handleModalClose = useCallback(() => {
    setDashboardState(prev => ({ ...prev, selectedLine: null }));
    if (refreshTimeoutRef.current) {
      clearTimeout(refreshTimeoutRef.current);
    }
  }, []);

  // The lines the person is on today, and whether the board shows only those
  const [myLines, setMyLines] = useState({ ids: [], only: false });

  const sortedLines = useMemo(() => {
    const sorted = myLines.only ? localLines.filter(line => myLines.ids.includes(String(line._id))) : [...localLines];
    
    switch (dashboardState.sortBy) {
      case 'name':
        return sorted.sort((a, b) => a.name.localeCompare(b.name));
      case 'priority':
      default:
        return sorted.sort((a, b) => {
          // What people said the line is doing: stopped first, then running badly
          const said = line => ({ stopped: 2, running_badly: 1 }[line.saidState] || 0);
          if (said(a) !== said(b)) return said(b) - said(a);

          return (b.priorityScore || 0) - (a.priorityScore || 0);
        });
    }
  }, [localLines, dashboardState.sortBy, myLines]);

  // The lines by area. On a big board an area with nothing open is folded until someone
  // unfolds it; one that was folded by hand stays so even when something opens in it (its
  // count says so).
  const [foldedByHand, setFoldedByHand] = useState({});
  // "My area first": the areas the person works in, and the ones their lines of today are in
  const myAreas = useMemo(() => [...new Set([
    ...(user?.areas || []).map(String),
    ...localLines.filter(line => myLines.ids.includes(String(line._id)) && line.area?._id).map(line => String(line.area._id))
  ])], [user, localLines, myLines.ids]);
  const areaGroups = useMemo(
    () => linesByArea(sortedLines, myAreas),
    [sortedLines, myAreas]
  );
  const foldQuiet = foldsQuietAreas(sortedLines);
  const isFolded = useCallback(
    group => (group.id in foldedByHand ? foldedByHand[group.id] : group.quiet && foldQuiet),
    [foldedByHand, foldQuiet]
  );
  const toggleArea = useCallback((group) => {
    setFoldedByHand(prev => ({ ...prev, [group.id]: !(group.id in prev ? prev[group.id] : group.quiet && foldQuiet) }));
  }, [foldQuiet]);

  if (loading && localLines.length === 0) {
    return (
      <DashboardContainer>
        <LoadingSpinner message={t('common:lineDashboard.loading', { lines: terms.lower.lines })} />
      </DashboardContainer>
    );
  }

  // First run: nothing to show yet, so say what to do next
  if (!loading && localLines.length === 0) {
    const canSetUpPlant = hasPermission(user, 'MANAGE_PLANT_SETTINGS');
    const canAddLines = hasPermission(user, 'MANAGE_LINES');
    return (
      <DashboardContainer>
        <EmptyState
          icon={Factory}
          title={t('board.noLinesYet', { lines: terms.lower.lines })}
          message={canAddLines
            ? t('board.noLinesAdmin', { lines: terms.lower.lines })
            : t('board.noLinesOther', { lines: terms.lower.lines })}
        >
          {canAddLines && (
            <Button as={Link} to="/assets/lines" $variant="primary">
              <Plus size={16} /> {t('board.addFirstLine', { line: terms.lower.line })}
            </Button>
          )}
          {canSetUpPlant && (
            <Button as={Link} to="/getting-started" $variant="outline">
              <Settings2 size={16} /> {t('board.setUpPlant')}
            </Button>
          )}
          {DEMO_URL && (
            <Button as="a" href={DEMO_URL} target="_blank" rel="noopener noreferrer" $variant="ghost">
              <ExternalLink size={16} /> {t('board.seeDemo')}
            </Button>
          )}
        </EmptyState>
      </DashboardContainer>
    );
  }

  return (
    <DashboardContainer>
      {/* Show status indicator in wall display mode */}
      {displayMode === 'wall' && getConnectionStatus && (
        <ConnectionStatus status={getConnectionStatus()} />
      )}

      {/* Which lines the person is on today (not on a wall display, which is nobody's) */}
      {displayMode !== 'wall' && user && !user.isDisplayAccount && (
        <MyLinesToday lines={localLines} only={myLines.only} onChange={setMyLines} />
      )}

      {/* Hide sort controls in wall display mode */}
      {displayMode !== 'wall' && (
        <ButtonGroup>
          <Button
            $variant="sort"
            $active={dashboardState.sortBy === 'priority'}
            aria-pressed={dashboardState.sortBy === 'priority'}
            onClick={() => chooseSort('priority')}
          >
            {t('board.sortByPriority')}
          </Button>
          <Button
            $variant="sort"
            $active={dashboardState.sortBy === 'name'}
            aria-pressed={dashboardState.sortBy === 'name'}
            onClick={() => chooseSort('name')}
          >
            {t('board.sortByName')}
          </Button>
        </ButtonGroup>
      )}

      {/* What the colours mean */}
      {displayMode !== 'wall' && (
        <Legend data-tour="board-legend">
          <span><Swatch $status="open" aria-hidden="true" />{t('board.legend.open')}</span>
          <span><Swatch $status="in_progress" aria-hidden="true" />{t('board.legend.inProgress')}</span>
          <span><Swatch $status="long_term_action" aria-hidden="true" />{t('board.legend.longTerm')}</span>
        </Legend>
      )}

      {dashboardState.error && (
        <ErrorMessage>{dashboardState.error}</ErrorMessage>
      )}

      {/* With no areas (or on the wall display): one grid. With areas: a grid under each. */}
      {areaGroups.map((group) => {
        const grouped = displayMode !== 'wall' && areaGroups.some(g => g.area);
        const folded = grouped && isFolded(group);
        const grid = (
          <Grid $minWidth={displayMode === 'wall' ? '320px' : '280px'} $fit data-testid="line-list">
            {group.lines.map((line) => {
              return (
                <LineCard
                  key={line._id}
                  line={line}
                  onClick={handleLineClick}
                  onDocsToggle={(m) => setDocsModalLine(m)}
                  onSignalsToggle={(m) => setSignalsModalLine(m)}
                  onParameterToggle={() => {
                    setParameterModalLine(line);
                  }}
                  user={user}
                  displayMode={displayMode}
                />
              );
            })}
          </Grid>
        );
        if (!grouped) return <React.Fragment key={group.id}>{grid}</React.Fragment>;
        return (
          <AreaSection key={group.id}>
            <AreaHeading>
              <AreaToggle type="button" aria-expanded={!folded} onClick={() => toggleArea(group)}>
                {folded ? <ChevronRight size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
                {group.area ? localName(group.area, 'name') : t('board.noArea')}
                <AreaCount>
                  {group.open > 0
                    ? t('board.areaOpen', { open: group.open, count: group.lines.length, lines: terms.lower.lines })
                    : t('board.areaQuiet', { count: group.lines.length, line: terms.lower.line, lines: terms.lower.lines })}
                </AreaCount>
              </AreaToggle>
            </AreaHeading>
            {!folded && grid}
          </AreaSection>
        );
      })}

      {dashboardState.selectedLine && (
        <LineDetailsModal
          isOpen={!!dashboardState.selectedLine}
          onClose={handleModalClose}
          line={dashboardState.selectedLine}
          focusIssueId={dashboardState.focusIssueId}
          user={user}
        />
      )}

      {parameterModalLine && canViewParameters && (
        <SettingsWindow
          onClose={() => setParameterModalLine(null)}
          line={parameterModalLine}
          user={user}
        />
      )}

      {docsModalLine && (
        <Modal.Background onClick={() => setDocsModalLine(null)}>
          <Modal.Content onClick={(e) => e.stopPropagation()}>
            <Modal.Header>
              <Modal.Title>{t('board.docsTitle', { name: localName(docsModalLine, 'name'), line: terms.line })}</Modal.Title>
              <Modal.CloseButton onClick={() => setDocsModalLine(null)}>×</Modal.CloseButton>
            </Modal.Header>
            <LineGuidesSection
              lineId={docsModalLine._id}
              lineName={docsModalLine.name}
            />
          </Modal.Content>
        </Modal.Background>
      )}

      {signalsModalLine && (
        <Modal.Background onClick={() => setSignalsModalLine(null)}>
          <Modal.Content onClick={(e) => e.stopPropagation()}>
            <Modal.Header>
              <Modal.Title>{t('board.signalsTitle', { name: localName(signalsModalLine, 'name') })}</Modal.Title>
              <Modal.CloseButton onClick={() => setSignalsModalLine(null)}>×</Modal.CloseButton>
            </Modal.Header>
            <LineSignalsSection
              lineId={signalsModalLine._id}
              lineName={signalsModalLine.name}
              user={user}
            />
          </Modal.Content>
        </Modal.Background>
      )}
    </DashboardContainer>
  );
}

LineDashboard.propTypes = {
  user: PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    permissions: PropTypes.array
  }),
  lines: PropTypes.arrayOf(PropTypes.shape({
    _id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    currentState: PropTypes.object,
    priorityScore: PropTypes.number,
    openIssueCount: PropTypes.number,
    inProgressIssueCount: PropTypes.number
  })),
  canManage: PropTypes.bool,
  loading: PropTypes.bool,
  displayMode: PropTypes.oneOf(['normal', 'wall']),
  getConnectionStatus: PropTypes.func
};

export default LineDashboard;
