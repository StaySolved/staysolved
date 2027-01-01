// client/src/utils/userShape.js
// The one place the signed-in person is shaped for the client (App.js keeps the result).

/**
 * The signed-in person as the client holds them, from what the server sends (sign-in and
 * /auth/me). Handles both string and object role formats from server. Only what is named
 * here reaches the app: a field the server starts to send must be added here, and to the
 * test beside this file.
 * @param {object} serverUser - User object from server
 * @returns {object|null} Processed user object or null
 */
export const processUserObject = (serverUser) => {
  if (!serverUser) return null;

  // Handle role information with robust type checking
  let primaryRole = 'No Role';
  let additionalRoles = [];
  let permissions = [];

  // Handle primaryRole (can be string or object)
  if (serverUser.primaryRole) {
    primaryRole = typeof serverUser.primaryRole === 'object' 
      ? (serverUser.primaryRole.name || serverUser.primaryRole.key || 'Unknown Role')
      : serverUser.primaryRole;
  } else if (serverUser.role) {
    primaryRole = typeof serverUser.role === 'object'
      ? (serverUser.role.name || serverUser.role.key || 'Unknown Role') 
      : serverUser.role;
  }

  // Handle additionalRoles (array of objects or strings)
  if (Array.isArray(serverUser.additionalRoles)) {
    additionalRoles = serverUser.additionalRoles.map(role => {
      if (typeof role === 'object') {
        return {
          id: role.id || role._id,
          name: role.name || role.key || 'Unknown Role',
          key: role.key,
        };
      }
      return { name: role };
    });
  }

  // Handle permissions (flat array from server)
  if (Array.isArray(serverUser.permissions)) {
    permissions = serverUser.permissions;
  }

  // Determine role status
  const roleStatus = (primaryRole && primaryRole !== 'No Role') ? 'assigned' : 'unassigned';

  const processedUser = {
    // Core user data
    id: serverUser.id || serverUser._id,
    name: serverUser.name,
    email: serverUser.email,
    // Empty = the plant's default language
    language: serverUser.language || '',
    isVerified: serverUser.isVerified,
    isActive: serverUser.isActive,
    
    // Role information (normalized)
    primaryRole,
    additionalRoles,
    permissions,
    roleStatus,
    
    // Legacy compatibility
    role: primaryRole,
    
    // Account metadata
    createdAt: serverUser.createdAt,
    updatedAt: serverUser.updatedAt,
    lastLoginAt: serverUser.lastLoginAt,
    loginCount: serverUser.loginCount || 0,
    passwordChangedAt: serverUser.passwordChangedAt || null,
    twoFactorEnabled: Boolean(serverUser.twoFactorEnabled),
    // A person with no email signs in with this and a PIN (the Profile shows it in the email's place)
    badgeNumber: serverUser.badgeNumber || '',
    // A wall display's account: never signed out for being idle. (This was left out here,
    // so the idle check in ActivityTrackingContext signed wall displays out all the same.)
    isDisplayAccount: Boolean(serverUser.isDisplayAccount),
    // The first-use tour was taken or turned down (components/app/Tour/AppTour.js)
    tourSeen: Boolean(serverUser.tourSeen),
    // Where their role lands when they sign in ('' for the usual place: utils/menus.js)
    startPage: (typeof serverUser.primaryRole === 'object' && serverUser.primaryRole?.startPage) || '',
    // The areas of the plant's tree they work in (the board shows those first)
    areas: Array.isArray(serverUser.areas) ? serverUser.areas.map(String) : [],
    // How they are told: each is on until they say no ("What I was told")
    tell: { app: serverUser.tell?.app !== false, email: serverUser.tell?.email !== false }
  };

  return processedUser;
};
