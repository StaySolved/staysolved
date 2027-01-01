// client/src/components/app/DashboardContainer.js

import React from 'react';
import { useSearchParams } from 'react-router-dom';
import PropTypes from 'prop-types';
import Dashboard from './Dashboard';
import WallDashboard from './WallDashboard';

/**
 * Dashboard Container Component
 * 
 * Entry point for all dashboard views. Determines which dashboard layout
 * to render based on URL parameters while sharing the same data layer.
 * 
 * Layouts:
 * - /dashboard → Normal interactive dashboard
 * - /dashboard?display=wall → Wall-mounted display dashboard (&area=<id>: one area's lines)
 */
function DashboardContainer({ user, setUser }) {
  const [searchParams] = useSearchParams();
  const displayMode = searchParams.get('display');
  
  // Determine which layout to render
  const isWallDisplay = displayMode === 'wall';
  
  if (isWallDisplay) {
    // (?area=<id> narrows the wall display to one area's lines)
    return <WallDashboard user={user} area={searchParams.get('area') || ''} />;
  }
  
  return <Dashboard user={user} setUser={setUser} />;
}

DashboardContainer.propTypes = {
  user: PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    email: PropTypes.string.isRequired,
    permissions: PropTypes.array,
    primaryRole: PropTypes.oneOfType([
      PropTypes.string,
      PropTypes.shape({
        id: PropTypes.string,
        name: PropTypes.string,
        key: PropTypes.string,
        level: PropTypes.number
      })
    ]),
    role: PropTypes.string
  }).isRequired,
  setUser: PropTypes.func.isRequired
};

export default DashboardContainer;