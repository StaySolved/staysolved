// client/src/components/app/UserManagement.js

import React, { useState, useEffect, useCallback, useRef } from 'react';
import styled, { useTheme } from 'styled-components';
import { api, ApiError } from '../../utils/apiClient';
import { hasPermission } from '../../utils/permissions';
import { mixins } from '../../styles/app/theme';
import validationRules from '../../utils/validationRules';
import { formatDay } from '../../i18n/format';
import { User, X, Plus, UserPlus, Trash2, UserX, ChevronLeft, ChevronRight, Settings, Lock, Unlock, RefreshCw, Edit2, Eye, EyeOff, FileUp } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  PageContainer,
  Content,
  PageTitle,
  Button,
  ErrorMessage,
  SuccessMessage,
  Section,
  Input,
  Form,
  FormSection,
  InputLabel,
  EmptyState,
  ConfirmationModal,
  ElectronicSignatureModal,
  ModalBackground,
  ModalContent,
  ModalHeader,
  ModalTitle,
  CloseButton,
  DashboardContainer,
  MainContent,
  FormListGrid,
  StickyFormCard,
  ListCard,
  ListCardHeader,
  ListCardTitle,
  CountBadge,
  FormHeader,
  FormTitle,
  FormContent,
  ControlsBar,
  SubmitButton,
  MgmtSearchIcon as SearchIcon,
  MgmtHelpText as HelpText,
  PaginationButton,
  Select,
  Spin,
  LanguageOptions
} from './common';
import useDebounce from '../../hooks/useDebounce';
import { useLanguage, useCrews, usePersonChoices, useFormSetup, useFillTime } from '../../hooks';
import CrewOrShiftSelect from './Crews/CrewOrShiftSelect';
import PersonFields, { personFieldsOf, personFieldsChanged, personFieldsToSend } from './People/PersonFields';
import TradesList from './People/TradesList';
import ReportToNobody from './People/ReportToNobody';
import HandOn from './People/HandOn';
import PeopleFromFile from './People/PeopleFromFile';

const CardBody = styled.div`
  padding: ${({ theme }) => theme.spacing[4]};
`;

// Styled section matching dashboard style
const StyledSection = styled(Section)`
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  padding: ${({ theme }) => theme.spacing[4]};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  box-shadow: ${({ theme }) => theme.shadows.sm};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
  }
`;

const UserList = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[3]};
`;

const UserCard = styled.div`
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  padding: ${({ theme }) => theme.spacing[4]};
  box-shadow: ${({ theme }) => theme.shadows.sm};
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[4]};
  transition: all ${({ theme }) => theme.transitions.base};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border};
  border-left: ${({ $isLocked, theme }) => 
    $isLocked ? `4px solid ${theme.colors.status.error}` : 'none'};

  &:hover {
    transform: translateY(-1px);
    box-shadow: ${({ theme }) => theme.shadows.md};
  }

  @media (max-width: ${({ theme }) => theme.breakpoints.md}) {
    grid-template-columns: 1fr;
    gap: ${({ theme }) => theme.spacing[3]};
    padding: ${({ theme }) => theme.spacing[3]};
    text-align: center;
  }
`;

const UserAvatar = styled.div`
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background-color: ${({ theme }) => theme.colors.primary.main};
  ${mixins.flexCenter};
  color: ${({ theme }) => theme.colors.primary.contrast};

  @media (max-width: ${({ theme }) => theme.breakpoints.md}) {
    margin: 0 auto;
  }
`;

const UserInfo = styled.div`
  ${mixins.flexColumn};
  gap: ${({ theme }) => theme.spacing[1]};

  @media (max-width: ${({ theme }) => theme.breakpoints.md}) {
    align-items: center;
  }
`;

const UserName = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

const UserEmail = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const UserRole = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.primary.text};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
`;

const LoadingContainer = styled.div`
  ${mixins.flexCenter};
  padding: ${({ theme }) => theme.spacing[6]};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  background-color: ${({ theme }) => theme.colors.neutral.background};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.lg};

  padding: ${({ theme }) => theme.spacing[4]};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[6]};
    font-size: ${({ theme }) => theme.typography.fontSizes.lg};
  }
`;

const StyledEmptyState = styled(EmptyState)`
  padding: ${({ theme }) => theme.spacing[8]};
`;

// Search and filter components
const SearchFilterContainer = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[3]};
  flex-direction: column;
  
  @media (min-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: row;
    align-items: center;
  }
`;

const SearchInputWrapper = styled.div`
  position: relative;
  flex: 1;
`;

const SearchInput = styled(Input)`
  padding-left: ${({ theme }) => theme.spacing[10]};
  padding-right: ${({ theme }) => theme.spacing[8]};
  height: 40px;
`;

const ClearButton = styled.button`
  position: absolute;
  right: ${({ theme }) => theme.spacing[2]};
  top: 50%;
  transform: translateY(-50%);
  background: none;
  border: none;
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: ${({ theme }) => theme.spacing[1]};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  transition: all ${({ theme }) => theme.transitions.base};

  &:hover {
    color: ${({ theme }) => theme.colors.neutral.text.primary};
    background-color: ${({ theme }) => theme.colors.neutral.background};
  }
`;

const SearchLoadingIndicator = styled(RefreshCw)`
  position: absolute;
  right: ${({ theme }) => theme.spacing[8]};
  top: 50%;
  transform: translateY(-50%);
  color: ${({ theme }) => theme.colors.primary.text};
  animation: spin 1s linear infinite;

  @keyframes spin {
    0% { transform: translateY(-50%) rotate(0deg); }
    100% { transform: translateY(-50%) rotate(360deg); }
  }
`;

// Pagination components
const PaginationContainer = styled.div`
  ${mixins.flexCenter};
  gap: ${({ theme }) => theme.spacing[2]};
  margin-top: ${({ theme }) => theme.spacing[4]};
  flex-wrap: wrap;
`;

const PageInfo = styled.div`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  margin: 0 ${({ theme }) => theme.spacing[2]};
`;


// Role and status badges
const RoleStatusBadge = styled.div`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
  border-radius: ${({ theme }) => theme.borderRadius.full};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  text-transform: uppercase;
  letter-spacing: 0.025em;
  
  ${({ $status, theme }) => $status === 'assigned' ? `
    background-color: ${theme.colors.status.success}15;
    color: ${theme.colors.status.success};
  ` : `
    background-color: ${theme.colors.status.warning}15;
    color: ${theme.colors.status.warning};
  `}
`;

const LockStatusBadge = styled(RoleStatusBadge)`
  background-color: ${({ theme }) => `${theme.colors.status.error}15`};
  color: ${({ theme }) => theme.colors.status.error};
`;

// RBAC Link button
const RBACButton = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  background-color: ${({ theme }) => theme.colors.primary.main};
  color: ${({ theme }) => theme.colors.primary.contrast};
  text-decoration: none;
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  cursor: pointer;
  transition: all ${({ theme }) => theme.transitions.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  height: 40px;

  &:hover {
    background-color: ${({ theme }) => theme.colors.primary.dark};
    transform: translateY(-1px);
  }
`;

// Notice box for info messages
const NoticeBox = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme }) => theme.colors.primary.main}08;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  border: 1px solid ${({ theme }) => theme.colors.primary.main}20;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
`;

// Controls bar matching dashboard style

// User actions container
const UserActions = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
  align-items: center;

  @media (max-width: ${({ theme }) => theme.breakpoints.md}) {
    justify-content: center;
    flex-wrap: wrap;
    width: 100%;
    
    & > * {
      flex: 1;
      min-width: 100px;
    }
  }
`;


const ModalFormGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const ModalActions = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-top: ${({ theme }) => theme.spacing[2]};
  padding-top: ${({ theme }) => theme.spacing[4]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

const PasswordInputWrapper = styled.div`
  position: relative;
`;

const PasswordToggle = styled.button`
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  background: none;
  border: none;
  cursor: pointer;
  padding: 4px;
  display: flex;
  align-items: center;
  color: ${({ theme }) => theme.colors.neutral.text.secondary};

  &:hover {
    color: ${({ theme }) => theme.colors.neutral.text.primary};
  }
`;

const CheckboxRow = styled.label`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  cursor: pointer;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  padding: ${({ theme }) => theme.spacing[2]} 0;
`;


function UserManagement() {
  const theme = useTheme();
  const { t } = useTranslation('admin');
  // The language fields show once the app offers more than one language
  const { canChoose: offersLanguages } = useLanguage();
  // Updated pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage] = useState(10);
  const [totalUsers, setTotalUsers] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [allUsers, setAllUsers] = useState([]);
  
  // Search state with debouncing
  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearchTerm = useDebounce(searchTerm, 300); // 300ms delay

  // Get current user from context/props to check permissions
  const [currentUser, setCurrentUser] = useState(null);
  
  // Separate loading states
  const [loading, setLoading] = useState(true);
  const [searchLoading, setSearchLoading] = useState(false);
  const [fetchError, setFetchError] = useState('');

  // Fetch current user info on component mount
  useEffect(() => {
    const fetchCurrentUser = async () => {
      try {
        const response = await api.auth.me();
        setCurrentUser(response.user || response.data?.user);
      } catch (error) {
        console.error('Failed to fetch current user:', error);
      }
    };
    fetchCurrentUser();
  }, []);

  // Fetch users function - now uses debouncedSearchTerm
  const fetchUsers = useCallback(async () => {
    try {
      // Only show main loading for initial load, not during search
      if (!debouncedSearchTerm && currentPage === 1 && allUsers.length === 0) {
        setLoading(true);
      } else if (debouncedSearchTerm) {
        setSearchLoading(true);
      }
      
      setFetchError('');
      
      const params = {
        page: currentPage,
        limit: itemsPerPage,
        sort: 'name',
        order: 'asc'
      };
      
      if (debouncedSearchTerm) {
        params.search = debouncedSearchTerm;
      }
      
      const response = await api.users.getAll(params);
      // The list was read again, after a save or on the way in: so is who reports to nobody
      setPeopleSaved(count => count + 1);
      
      // Handle response (same as current code)
      if (response?.data?.users) {
        setAllUsers(response.data.users);
        setTotalUsers(response.data.pagination.totalUsers);
        setTotalPages(response.data.pagination.totalPages);
      } else if (response?.users) {
        setAllUsers(response.users);
        setTotalUsers(response.pagination?.totalUsers || response.users.length);
        setTotalPages(response.pagination?.totalPages || 1);
      }
      
    } catch (err) {
      console.error('Error fetching users:', err);
      setFetchError(err instanceof ApiError ? 
        err.message : 
        t('userManagement.errorFetchingUsersPleaseTry')
      );
    } finally {
      setLoading(false);
      setSearchLoading(false);
    }
  }, [currentPage, itemsPerPage, debouncedSearchTerm, allUsers.length, t]);

  // Fetch users when component mounts or dependencies change
  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  // Reset to first page when search changes
  useEffect(() => {
    if (debouncedSearchTerm) {
      setCurrentPage(1);
    }
  }, [debouncedSearchTerm]);
  
  // User creation form state
  const [newUser, setNewUser] = useState({
    name: '',
    email: '',
    password: '',
    language: '',
    roleId: '',
    // The crew they are in, or the shift they usually work: one at most
    crew: '',
    shift: '',
    // Their trades, areas and lines, who they report to and who stands in for them
    person: personFieldsOf()
  });
  const crews = useCrews();
  const { choices: personChoices, reload: reloadPersonChoices } = usePersonChoices();
  // The plant's own fields on the person form (Plant Settings > Forms)
  const personForm = useFormSetup('person');
  // How long each of the two forms takes to fill
  const newFill = useFillTime();
  const editFill = useFillTime();
  // Counts the saves of people, so the note about who reports to nobody is read again
  const [peopleSaved, setPeopleSaved] = useState(0);
  // Roles to give a new person straight away (only for someone who may assign roles):
  // without one they can't sign in, and it used to take a second screen
  const [assignableRoles, setAssignableRoles] = useState([]);
  useEffect(() => {
    if (!currentUser || !hasPermission(currentUser, 'ASSIGN_ROLES') || !hasPermission(currentUser, 'MANAGE_ROLES')) return;
    api.rbac.hierarchy.getRolesForDropdown()
      .then(res => setAssignableRoles(res.data?.roles || []))
      .catch(() => setAssignableRoles([]));
  }, [currentUser]);
  
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Edit user modal state
  const [editingUser, setEditingUser] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', email: '', resetPassword: false, newPassword: '' });
  const [editLoading, setEditLoading] = useState(false);
  const [editError, setEditError] = useState('');
  const [showEditPassword, setShowEditPassword] = useState(false);

  // Electronic signature state (admin password reset requires re-authentication)
  const [signatureModal, setSignatureModal] = useState({ isOpen: false, error: '' });

  // Confirmation dialog state (replaces window.confirm)
  const [confirmDialog, setConfirmDialog] = useState(null);
  // Removing a person: what they hold, and who takes it (the confirm button reads the ref)
  const [handOn, setHandOn] = useState({ holds: null, to: '' });
  const handToRef = useRef('');
  // The window that brings people in from a spreadsheet
  const [fromFile, setFromFile] = useState(false);

  const resetForm = () => {
    newFill.reset();
    setNewUser({
      name: '',
      email: '',
      password: '',
      language: '',
      roleId: '',
      crew: '',
      shift: '',
      person: personFieldsOf()
    });
    setError('');
  };

  // Stable handler for search input
  const handleSearchChange = useCallback((e) => {
    setSearchTerm(e.target.value);
  }, []);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setNewUser(prev => ({
      ...prev,
      [name]: value
    }));
    setError('');
  };

  // Form validation
  const validateForm = () => {
    try {
      const nameError = validationRules.name(newUser.name);
      // A person on record with no sign-in needs a name and nothing else
      if (newUser.signInWith === 'none') {
        if (nameError) setError(nameError);
        return !nameError;
      }
      // With an email and a password, or (no email) a badge number and a PIN
      const byBadge = newUser.signInWith === 'badge';
      const emailError = byBadge
        ? (/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,29}$/.test((newUser.badgeNumber || '').trim()) ? null : t('userManagement.badgeInvalid'))
        : validationRules.email(newUser.email);
      const passwordError = byBadge
        ? (/^\d{4,8}$/.test(newUser.password) ? null : t('userManagement.pinInvalid'))
        : validationRules.password(newUser.password);

      if (nameError || emailError || passwordError) {
        setError(nameError || emailError || passwordError);
        return false;
      }
      return true;
    } catch (err) {
      console.error('Validation error:', err);
      setError(t('userManagement.validationFailedPleaseCheckYour'));
      return false;
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!validateForm()) {
      return;
    }

    setIsSubmitting(true);
    const noSignIn = newUser.signInWith === 'none';

    try {
      const created = await api.auth.register({
        name: newUser.name.trim(),
        // A temp, a contractor, an outside firm: on record, with nothing to sign in with
        ...(noSignIn ? { noSignIn: true } : {
          ...(newUser.signInWith === 'badge'
            ? { badgeNumber: newUser.badgeNumber.trim() }
            : { email: newUser.email.trim().toLowerCase() }),
          password: newUser.password,
          ...(newUser.language && { language: newUser.language })
        }),
        ...(newUser.endsOn && { endsOn: newUser.endsOn }),
        ...(newUser.crew ? { crew: newUser.crew } : newUser.shift && { shift: newUser.shift }),
        ...personFieldsToSend(newUser.person, personForm.fields),
        fillSeconds: newFill.seconds()
      });

      // Their role, in the same step
      const createdId = created.data?.user?.id || created.data?.user?._id || created.user?.id;
      let roleProblem = '';
      if (newUser.roleId && createdId && !noSignIn) {
        try {
          await api.rbac.users.assignRole(createdId, { roleId: newUser.roleId, isPrimary: true });
        } catch (roleError) {
          roleProblem = roleError instanceof ApiError ? roleError.message : t('userManagement.roleNotAssigned');
        }
      }

      setSuccess(newUser.roleId && !roleProblem ? t('userManagement.userCreatedWithRole') : t('userManagement.userCreatedSuccessfully'));
      if (roleProblem) setError(t('userManagement.createdButNoRole', { reason: roleProblem }));
      resetForm();
      
      // Refresh users list
      await fetchUsers();
      
      setTimeout(() => setSuccess(''), 5000);
    } catch (err) {
      console.error('User creation error:', err);
      setError(err instanceof ApiError ? 
        err.message : 
        t('userManagement.anErrorOccurredWhileCreating')
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteUser = async (userId, userName) => {
    // What they hold is asked first, so the window can say it and ask who takes it
    handToRef.current = '';
    let holds = null;
    try {
      holds = (await api.users.openWork(userId)).data || null;
    } catch {
      holds = null;
    }
    setHandOn({ holds, to: '', userId });
    setConfirmDialog({
      title: t('userManagement.deleteUser'),
      message: t('userManagement.areYouSureYouWant', { userName }),
      itemName: userName,
      variant: 'danger',
      confirmText: t('userManagement.delete'),
      onConfirm: async () => {
        setConfirmDialog(null);
        setError('');
        setSuccess('');

        try {
          const removed = await api.users.delete(userId, handToRef.current);
          const takenBy = removed.data?.handedOn?.to?.name;
          setSuccess(takenBy ? t('userManagement.userDeletedHandedOn', { name: takenBy }) : t('userManagement.userDeletedSuccessfully'));
          await fetchUsers();

          if (allUsers.length === 1 && currentPage > 1) {
            setCurrentPage(currentPage - 1);
          }

          setTimeout(() => setSuccess(''), 3000);
        } catch (err) {
          console.error('Error deleting user:', err);
          setError(err instanceof ApiError ? err.message : t('userManagement.errorDeletingUserPleaseTry'));
        }
      }
    });
  };

  // Erase: for when someone asks to be forgotten. Their reports and fixes stay, under a
  // placeholder name; contact details, Merlin's notes and activity go
  const handleEraseUser = (userId, userName) => {
    setConfirmDialog({
      title: t('userManagement.eraseTitle'),
      message: t('userManagement.eraseMessage', { userName }),
      itemName: userName,
      variant: 'danger',
      confirmText: t('userManagement.erase'),
      onConfirm: async () => {
        setConfirmDialog(null);
        setError('');
        setSuccess('');
        try {
          await api.users.anonymise(userId);
          setSuccess(t('userManagement.erased', { userName }));
          await fetchUsers();
          setTimeout(() => setSuccess(''), 3000);
        } catch (err) {
          setError(err instanceof ApiError ? err.message : t('userManagement.errorDeletingUserPleaseTry'));
        }
      }
    });
  };

  const handlePageChange = (newPage) => {
    if (newPage >= 1 && newPage <= totalPages) {
      setCurrentPage(newPage);
      // fetchUsers will be called automatically via useEffect
    }
  };

  // Helper to format role display for dynamic RBAC with robust error handling
  const formatRoleDisplay = (user) => {
    try {
      if (user.roleStatus === 'unassigned') {
        return t('userManagement.noRoleAssigned');
      }
      
      // Handle both string and object cases
      let primaryRole = t('userManagement.unknownRole');
      
      if (user.primaryRole) {
        primaryRole = typeof user.primaryRole === 'object' 
          ? (user.primaryRole.name || user.primaryRole.key || t('userManagement.unknownRole'))
          : user.primaryRole;
      } else if (user.role) {
        primaryRole = typeof user.role === 'object'
          ? (user.role.name || user.role.key || t('userManagement.unknownRole'))
          : user.role;
      }
      
      if (primaryRole && primaryRole !== 'No Role' && primaryRole !== 'Unknown Role') {
        const additional = user.additionalRoles?.length || 0;
        return additional > 0 
          ? t('userManagement.more', { primaryRole, additional })
          : primaryRole;
      }
      
      return t('userManagement.unknownRole');
    } catch (error) {
      console.error('Error formatting role display:', error);
      return t('userManagement.errorLoadingRole');
    }
  };

  // Check if current user has RBAC permissions
  const canAccessRBAC = currentUser && (
    hasPermission(currentUser, 'MANAGE_ROLES') || 
    hasPermission(currentUser, 'MANAGE_PERMISSIONS')
  );

  // Check if current user can manage users (for unlock functionality)
  const canManageUsers = currentUser && hasPermission(currentUser, 'MANAGE_USERS');

  // Helper function to check if user account is locked
  const isUserLocked = (user) => {
    if (!user.lockUntil) return false;
    const lockUntil = new Date(user.lockUntil);
    const now = new Date();
    return lockUntil > now;
  };

  // Helper function to get lock time remaining
  const getLockTimeRemaining = (user) => {
    if (!isUserLocked(user)) return null;
    const lockUntil = new Date(user.lockUntil);
    const now = new Date();
    const minutes = Math.ceil((lockUntil - now) / (1000 * 60));
    return minutes;
  };

  // Handle unlock user account
  const handleUnlockUser = (userId, userName) => {
    setConfirmDialog({
      title: t('userManagement.unlockAccount'),
      message: t('userManagement.areYouSureYouWant2', { userName }),
      itemName: userName,
      variant: 'warning',
      confirmText: t('userManagement.unlock'),
      onConfirm: async () => {
        setConfirmDialog(null);
        setError('');
        setSuccess('');

        try {
          const response = await api.auth.unlockAccount({ userId });

          if (response.data?.user?.wasLocked) {
            setSuccess(t('userManagement.accountForHasBeenUnlocked', { userName }));
          } else {
            setSuccess(t('userManagement.accountForWasNotLocked', { userName }));
          }

          await fetchUsers();
          setTimeout(() => setSuccess(''), 5000);
        } catch (err) {
          console.error('Error unlocking user account:', err);
          setError(err instanceof ApiError ? err.message : t('userManagement.errorUnlockingUserAccountPlease'));
        }
      }
    });
  };

  // Handle edit user modal
  const openEditModal = (user) => {
    editFill.reset();
    setEditingUser(user);
    setEditForm({
      name: user.name || '',
      email: user.email || '',
      resetPassword: false,
      newPassword: '',
      reset2FA: false,
      isDisplayAccount: !!user.isDisplayAccount,
      requiresTwoFactor: !!user.requiresTwoFactor,
      shift: user.shift || '',
      crew: user.crew?.id || '',
      person: personFieldsOf(user),
      endsOn: user.endsOn || '',
      language: user.language || ''
    });
    setEditError('');
    setShowEditPassword(false);
  };

  const closeEditModal = () => {
    setEditingUser(null);
    setEditForm({ name: '', email: '', resetPassword: false, newPassword: '', reset2FA: false, isDisplayAccount: false, shift: '', crew: '', person: personFieldsOf(), endsOn: '', language: '' });
    setEditError('');
    setShowEditPassword(false);
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    setEditError('');

    // Validate name and email
    const nameError = validationRules.name(editForm.name);
    if (nameError) { setEditError(nameError); return; }

    // Badge users have no email, and get a PIN instead of a password
    const byBadge = !editingUser.email && Boolean(editingUser.badgeNumber);
    const emailError = byBadge ? null : validationRules.email(editForm.email);
    if (emailError) { setEditError(emailError); return; }

    // Validate password if resetting
    if (editForm.resetPassword) {
      const passwordError = byBadge
        ? (/^\d{4,8}$/.test(editForm.newPassword) ? null : t('userManagement.pinInvalid'))
        : validationRules.strongPassword(editForm.newPassword);
      if (passwordError) { setEditError(passwordError); return; }

      // Admin password reset needs an electronic signature; saveEdit runs on confirm
      setSignatureModal({ isOpen: true, error: '' });
      return;
    }

    await saveEdit();
  };

  const saveEdit = async (sigFields = null) => {
    setEditLoading(true);

    try {
      // Update user details if changed
      const nameChanged = editForm.name.trim() !== editingUser.name;
      const emailChanged = editForm.email.trim().toLowerCase() !== editingUser.email;
      const displayChanged = !!editForm.isDisplayAccount !== !!editingUser.isDisplayAccount;
      const shiftChanged = editForm.shift !== (editingUser.shift || '') || (editForm.crew || '') !== (editingUser.crew?.id || '')
        || personFieldsChanged(editForm.person, personFieldsOf(editingUser));
      const languageChanged = (editForm.language || '') !== (editingUser.language || '');

      // A badge user, and a person on record with no sign-in, have no email to send
      const byBadge = !editingUser.email && (Boolean(editingUser.badgeNumber) || editingUser.noSignIn);
      const twoFactorChanged = !!editForm.requiresTwoFactor !== !!editingUser.requiresTwoFactor;
      const endChanged = (editForm.endsOn || '') !== (editingUser.endsOn || '');
      if (nameChanged || (emailChanged && !byBadge) || displayChanged || shiftChanged || languageChanged || twoFactorChanged || endChanged) {
        await api.users.update(editingUser._id, {
          name: editForm.name.trim(),
          ...(!byBadge && { email: editForm.email.trim().toLowerCase() }),
          ...(endChanged && { endsOn: editForm.endsOn || '' }),
          requiresTwoFactor: !!editForm.requiresTwoFactor,
          isDisplayAccount: !!editForm.isDisplayAccount,
          // A crew, or a shift, or neither: a person in a crew has no shift of their own
          ...(editForm.crew ? { crew: editForm.crew } : { crew: '', shift: editForm.shift }),
          ...personFieldsToSend(editForm.person, personForm.fields),
          fillSeconds: editFill.seconds(),
          ...(languageChanged && { language: editForm.language })
        });
      }

      // Reset password if requested
      if (editForm.resetPassword && editForm.newPassword) {
        await api.auth.adminResetPassword({
          userId: editingUser._id,
          newPassword: editForm.newPassword,
          ...(!editingUser.email && editingUser.badgeNumber && { pin: true }),
          ...sigFields
        });
      }

      // Reset 2FA if requested
      if (editForm.reset2FA) {
        await api.auth.adminReset2FA({ userId: editingUser._id });
      }

      setSignatureModal({ isOpen: false, error: '' });
      closeEditModal();
      await fetchUsers();

      const actions = [];
      if (nameChanged || (emailChanged && !byBadge) || shiftChanged || languageChanged || endChanged) actions.push(t('userManagement.detailsUpdated'));
      if (editForm.resetPassword) actions.push(t('userManagement.passwordReset'));
      if (editForm.reset2FA) actions.push(t('userManagement.twoFactorReset'));
      setSuccess(t(editForm.resetPassword && !byBadge ? 'userManagement.savedMustChange' : 'userManagement.saved', { name: editingUser.name, changes: actions.join(', ') }));
      setTimeout(() => setSuccess(''), 5000);
    } catch (err) {
      console.error('Error updating user:', err);
      const message = err instanceof ApiError ? err.message : t('userManagement.failedToUpdateUserPlease');
      if (sigFields) {
        setSignatureModal(prev => ({ ...prev, error: message }));
      } else {
        setEditError(message);
      }
    } finally {
      setEditLoading(false);
    }
  };

  if (loading) {
    return (
      <PageContainer>
        <Content>
          <PageTitle>{t('userManagement.userManagement')}</PageTitle>
          <DashboardContainer>
            <LoadingContainer>
              <Spin><RefreshCw size={20} /></Spin>
              {t('userManagement.loadingUsers')}
            </LoadingContainer>
          </DashboardContainer>
        </Content>
      </PageContainer>
    );
  }

  // Use allUsers directly instead of getCurrentUsers
  const users = allUsers;

  return (
    <PageContainer>
      <Content>
        <PageTitle>{t('userManagement.userManagement')}</PageTitle>
        
        {(error || fetchError) && (
          <ErrorMessage>{error || fetchError}</ErrorMessage>
        )}
        {success && <SuccessMessage>{success}</SuccessMessage>}

        <DashboardContainer>
          <MainContent>
            <StyledSection>
              {/* For whoever sets the plant up: the people who report to nobody */}
              <ReportToNobody refreshKey={peopleSaved} />
              <FormListGrid $formPosition="left">
                {/* Form Section */}
                <StickyFormCard>
                  <FormHeader>
                    <FormTitle>
                      <UserPlus size={20} />
                      {t('userManagement.createNewUser')}
                    </FormTitle>
                    {/* Many at once: a spreadsheet, one row for each person */}
                    <Button type="button" $variant="ghost" $size="sm" onClick={() => setFromFile(true)}>
                      <FileUp size={14} aria-hidden="true" /> {t('peopleFile.open')}
                    </Button>
                  </FormHeader>
                  <FormContent>
                    <Form onSubmit={handleCreateUser} {...newFill.watch}>
                      {/* Role assignment notice */}
                      <NoticeBox>
                        <strong>{t('userManagement.roleAssignment')}</strong> {t('userManagement.afterCreatingTheUserAssign')}
                      </NoticeBox>

                      <FormSection>
                        <InputLabel htmlFor="name">{t('userManagement.name')}</InputLabel>
                        <Input
                          id="name"
                          type="text"
                          name="name"
                          placeholder={t('userManagement.enterUserSName')}
                          value={newUser.name}
                          onChange={handleInputChange}
                          disabled={isSubmitting}
                          data-testid="user-name-input"
                          required
                        />
                      </FormSection>
                      
                      <FormSection>
                        <InputLabel htmlFor="signInWith">{t('userManagement.signsInWith')}</InputLabel>
                        <Select id="signInWith" name="signInWith" value={newUser.signInWith || 'email'} onChange={handleInputChange} disabled={isSubmitting}>
                          <option value="email">{t('userManagement.signInEmail')}</option>
                          <option value="badge">{t('userManagement.signInBadge')}</option>
                          <option value="none">{t('userManagement.signInNone')}</option>
                        </Select>
                        {newUser.signInWith === 'none' && <HelpText>{t('userManagement.signInNoneHelp')}</HelpText>}
                      </FormSection>

                      {newUser.signInWith === 'none' ? null : newUser.signInWith === 'badge' ? (
                        <FormSection>
                          <InputLabel htmlFor="badgeNumber">{t('userManagement.badgeNumber')}</InputLabel>
                          <Input
                            id="badgeNumber"
                            name="badgeNumber"
                            placeholder={t('userManagement.badgePlaceholder')}
                            value={newUser.badgeNumber || ''}
                            onChange={handleInputChange}
                            disabled={isSubmitting}
                            required
                          />
                          <HelpText>{t('userManagement.badgeHelp')}</HelpText>
                        </FormSection>
                      ) : (
                        <FormSection>
                          <InputLabel htmlFor="email">{t('userManagement.email')}</InputLabel>
                          <Input
                            id="email"
                            type="email"
                            name="email"
                            placeholder={t('userManagement.enterEmailAddress')}
                            value={newUser.email}
                            onChange={handleInputChange}
                            disabled={isSubmitting}
                            data-testid="user-email-input"
                            required
                          />
                        </FormSection>
                      )}
                      
                      {newUser.signInWith !== 'none' && (
                      <FormSection>
                        <InputLabel htmlFor="password">{newUser.signInWith === 'badge' ? t('userManagement.pin') : t('userManagement.password')}</InputLabel>
                        <Input
                          id="password"
                          type="password"
                          name="password"
                          inputMode={newUser.signInWith === 'badge' ? 'numeric' : undefined}
                          placeholder={newUser.signInWith === 'badge' ? t('userManagement.enterPin') : t('userManagement.enterPassword')}
                          value={newUser.password}
                          onChange={handleInputChange}
                          disabled={isSubmitting}
                          data-testid="user-password-input"
                          required
                        />
                        <HelpText>{newUser.signInWith === 'badge' ? t('userManagement.pinMustBe') : t('userManagement.passwordMustBeAtLeast')}</HelpText>
                      </FormSection>
                      )}

                      {assignableRoles.length > 0 && newUser.signInWith !== 'none' && (
                        <FormSection>
                          <InputLabel htmlFor="roleId">{t('userManagement.role')}</InputLabel>
                          <Select id="roleId" name="roleId" value={newUser.roleId} onChange={handleInputChange} disabled={isSubmitting}>
                            <option value="">{t('userManagement.noRoleYet')}</option>
                            {assignableRoles.map(role => <option key={role._id} value={role._id}>{role.name}</option>)}
                          </Select>
                          <HelpText>{t('userManagement.roleHelp')}</HelpText>
                        </FormSection>
                      )}

                      <FormSection>
                        <InputLabel htmlFor="crew-or-shift">{crews.length ? t('userManagement.crewOrShift') : t('userManagement.shift')}</InputLabel>
                        <CrewOrShiftSelect
                          id="crew-or-shift"
                          crews={crews}
                          crew={newUser.crew}
                          shift={newUser.shift}
                          onChange={when => setNewUser(prev => ({ ...prev, ...when }))}
                          disabled={isSubmitting}
                        />
                        <HelpText>{crews.length ? t('userManagement.crewOrShiftHelp') : t('userManagement.theShiftThisPersonUsually')}</HelpText>
                      </FormSection>

                      <FormSection>
                        <InputLabel htmlFor="endsOn">{t('userManagement.lastDay')}</InputLabel>
                        <Input id="endsOn" type="date" name="endsOn" value={newUser.endsOn || ''} onChange={handleInputChange} disabled={isSubmitting} />
                        <HelpText>{t('userManagement.lastDayHelp')}</HelpText>
                      </FormSection>

                      <PersonFields
                        idPrefix="new"
                        choices={personChoices}
                        value={newUser.person}
                        onChange={person => setNewUser(prev => ({ ...prev, person }))}
                        disabled={isSubmitting}
                      />

                      {offersLanguages && newUser.signInWith !== 'none' && (
                        <FormSection>
                          <InputLabel htmlFor="language">{t('common:language.label')}</InputLabel>
                          <Select
                            id="language"
                            name="language"
                            value={newUser.language}
                            onChange={handleInputChange}
                            disabled={isSubmitting}
                          >
                            <LanguageOptions withPlantDefault />
                          </Select>
                          <HelpText>{t('common:language.personHelp')}</HelpText>
                        </FormSection>
                      )}
                      
                      <SubmitButton 
                        type="submit" 
                        disabled={isSubmitting}
                        data-testid="create-user-button"
                      >
                        {isSubmitting ? (
                          <>
                            <Spin><RefreshCw size={16} /></Spin>
                            {t('userManagement.creating')}
                          </>
                        ) : (
                          <>
                            <Plus size={16} />
                            {t('userManagement.createUser')}
                          </>
                        )}
                      </SubmitButton>
                    </Form>
                  </FormContent>
                </StickyFormCard>

                {/* List Section */}
                <ListCard>
                  <ListCardHeader>
                    <ListCardTitle>
                      <User size={20} />
                      {t('userManagement.userDirectory')}
                      <CountBadge>
                        {debouncedSearchTerm ? t('userManagement.totalMatching', { count: totalUsers, search: debouncedSearchTerm }) : t('userManagement.totalCount', { count: totalUsers })}
                      </CountBadge>
                    </ListCardTitle>
                  </ListCardHeader>
                  
                  {/* Search and Actions Bar */}
                  <ControlsBar>
                    <SearchFilterContainer>
                      <SearchInputWrapper>
                        <SearchIcon size={20} />
                        <SearchInput
                          type="text"
                          aria-label={t('userManagement.searchByName')}
                          placeholder={t('userManagement.searchByName')}
                          value={searchTerm}
                          onChange={handleSearchChange}
                          data-testid="user-search-input"
                          autoComplete="off"
                          spellCheck="false"
                        />
                        {searchLoading && (
                          <SearchLoadingIndicator size={16} />
                        )}
                        {searchTerm && !searchLoading && (
                          <ClearButton 
                            onClick={() => setSearchTerm('')}
                            data-testid="clear-search-button"
                          >
                            <X size={16} />
                          </ClearButton>
                        )}
                      </SearchInputWrapper>
                      
                      {/* Only show RBAC link if user has proper permissions */}
                      {canAccessRBAC && (
                        <RBACButton to="/rbac" data-testid="rbac-link">
                          <Settings size={16} />
                          {t('userManagement.manageRolesPermissions')}
                        </RBACButton>
                      )}
                    </SearchFilterContainer>
                  </ControlsBar>
                  
                  <CardBody>
                    {users && users.length > 0 ? (
                      <>
                        <UserList>
                          {users.map(user => {
                            const isLocked = isUserLocked(user);
                            const lockTimeRemaining = getLockTimeRemaining(user);
                            
                            return (
                              <UserCard 
                                key={user._id}
                                data-testid={`user-card-${user._id}`}
                                $isLocked={isLocked}
                              >
                                <UserAvatar>
                                  <User size={24} color="white" />
                                </UserAvatar>
                                
                                <UserInfo>
                                  <UserName>{user.name}</UserName>
                                  <UserEmail>
                                    {user.noSignIn ? t('userManagement.noSignIn') : user.email || t('userManagement.badgeLabel', { badge: user.badgeNumber })}
                                    {user.endsOn && ` · ${user.ended ? t('userManagement.ended', { date: formatDay(user.endsOn, 'longDate') }) : t('userManagement.ends', { date: formatDay(user.endsOn, 'longDate') })}`}
                                  </UserEmail>
                                  
                                  {/* Dynamic role information */}
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
                                    {/* A person on record with no sign-in holds no role: nothing is missing */}
                                    {!user.noSignIn && (
                                      <>
                                        <UserRole>{formatRoleDisplay(user)}</UserRole>
                                        <RoleStatusBadge $status={user.roleStatus}>
                                          {user.roleStatus === 'assigned' ? t('userManagement.assigned') : t('userManagement.unassigned')}
                                        </RoleStatusBadge>
                                      </>
                                    )}
                                  </div>
                                  
                                  {/* Lock status display */}
                                  {isLocked && (
                                    <div style={{ marginTop: '8px' }}>
                                      <LockStatusBadge>
                                        <Lock size={12} />
                                        {t('userManagement.lockedMinRemaining', { lockTimeRemaining })}
                                      </LockStatusBadge>
                                    </div>
                                  )}
                                  
                                  {/* Role assignment link only for users with RBAC permissions */}
                                  {user.roleStatus === 'unassigned' && canAccessRBAC && !user.noSignIn && (
                                    <RBACButton 
                                      to={`/rbac/users/${user._id}/roles`}
                                      style={{ marginTop: '8px', fontSize: '12px', padding: '4px 8px' }}
                                    >
                                      <Settings size={12} />
                                      {t('userManagement.assignRole')}
                                    </RBACButton>
                                  )}
                                </UserInfo>
                                
                                <UserActions>
                                  {/* Unlock button for locked accounts */}
                                  {isLocked && canManageUsers && (
                                    <Button
                                      $variant="warning"
                                      $size="sm"
                                      onClick={() => handleUnlockUser(user._id, user.name)}
                                      data-testid={`unlock-user-${user._id}`}
                                      title={t('userManagement.unlockAccountMinutesRemaining', { lockTimeRemaining })}
                                    >
                                      <Unlock size={16} />
                                      {t('userManagement.unlock')}
                                    </Button>
                                  )}

                                  {canManageUsers && (
                                    <Button
                                      $size="sm"
                                      onClick={() => openEditModal(user)}
                                      data-testid={`edit-user-${user._id}`}
                                      title={t('userManagement.editUserDetailsOrReset')}
                                    >
                                      <Edit2 size={16} />
                                      {t('userManagement.edit')}
                                    </Button>
                                  )}

                                  <Button
                                    $variant="danger"
                                    $size="sm"
                                    onClick={() => handleDeleteUser(user._id, user.name)}
                                    data-testid={`delete-user-${user._id}`}
                                  >
                                    <Trash2 size={16} />
                                    {t('userManagement.delete')}
                                  </Button>
                                  <Button
                                    $variant="outline"
                                    $size="sm"
                                    onClick={() => handleEraseUser(user._id, user.name)}
                                    title={t('userManagement.eraseHint')}
                                  >
                                    <UserX size={16} aria-hidden="true" />
                                    {t('userManagement.erase')}
                                  </Button>
                                </UserActions>
                              </UserCard>
                            );
                          })}
                        </UserList>
                        
                        {/* Pagination */}
                        {totalPages > 1 && (
                          <PaginationContainer data-testid="pagination-container">
                            {debouncedSearchTerm && (
                              <Button
                                onClick={() => {
                                  setSearchTerm('');
                                  setCurrentPage(1);
                                }}
                                style={{ marginRight: '10px' }}
                                data-testid="reset-filters-button"
                              >
                                {t('userManagement.clearSearch')}
                              </Button>
                            )}
                            
                            <PaginationButton
                              onClick={() => handlePageChange(currentPage - 1)}
                              disabled={currentPage === 1}
                              data-testid="prev-page-button"
                              aria-label={t('common:pagination.previous')}
                            >
                              <ChevronLeft size={18} aria-hidden="true" />
                            </PaginationButton>
                            
                            {Array.from({ length: totalPages }, (_, i) => i + 1)
                              .filter(page => 
                                page === 1 || 
                                page === totalPages || 
                                Math.abs(page - currentPage) <= 1
                              )
                              .map((page, index, array) => {
                                if (index > 0 && page - array[index - 1] > 1) {
                                  return (
                                    <React.Fragment key={`ellipsis-${page}`}>
                                      <PageInfo>...</PageInfo>
                                      <PaginationButton
                                        $active={page === currentPage}
                                        onClick={() => handlePageChange(page)}
                                        disabled={page === currentPage}
                                        data-testid={`page-button-${page}`}
                                      >
                                        {page}
                                      </PaginationButton>
                                    </React.Fragment>
                                  );
                                }
                                return (
                                  <PaginationButton
                                    key={`page-${page}`}
                                    $active={page === currentPage}
                                    onClick={() => handlePageChange(page)}
                                    disabled={page === currentPage}
                                    data-testid={`page-button-${page}`}
                                  >
                                    {page}
                                  </PaginationButton>
                                );
                              })}
                            
                            <PaginationButton
                              onClick={() => handlePageChange(currentPage + 1)}
                              disabled={currentPage === totalPages}
                              data-testid="next-page-button"
                              aria-label={t('common:pagination.next')}
                            >
                              <ChevronRight size={18} aria-hidden="true" />
                            </PaginationButton>
                            
                            <PageInfo>
                              {t('userManagement.pageOf', { currentPage, totalPages })}
                            </PageInfo>
                          </PaginationContainer>
                        )}
                      </>
                    ) : (
                      <StyledEmptyState>
                        <User size={48} color={theme.colors.neutral.text.secondary} />
                        <div>{t('userManagement.noUsersAvailable')}</div>
                        <div style={{ fontSize: '14px', color: theme.colors.neutral.text.hint, marginTop: '8px' }}>
                          {t('userManagement.createUsersHereThenAssign')}
                        </div>
                      </StyledEmptyState>
                    )}
                  </CardBody>
                </ListCard>
              </FormListGrid>
              {/* The plant's trades, picked on the forms above */}
              <TradesList onChanged={reloadPersonChoices} />
            </StyledSection>
          </MainContent>
        </DashboardContainer>
      </Content>

      {/* People from a file. The list is read again when the window closes, so a new person's
          first PIN stays on screen until whoever brought the file in has it. */}
      <PeopleFromFile
        isOpen={fromFile}
        onClose={() => { setFromFile(false); fetchUsers(); reloadPersonChoices(); }}
      />

      {/* Edit User Modal */}
      {editingUser && (
        <ModalBackground onClick={closeEditModal}>
          <ModalContent onClick={(e) => e.stopPropagation()} style={{ maxWidth: '480px' }}>
            <ModalHeader>
              <ModalTitle>{t('userManagement.editUser')}</ModalTitle>
              <CloseButton onClick={closeEditModal}>
                <X size={20} />
              </CloseButton>
            </ModalHeader>

            <form onSubmit={handleEditSubmit} {...editFill.watch}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', padding: '20px' }}>
                {editError && <ErrorMessage>{editError}</ErrorMessage>}

                <ModalFormGroup>
                  <InputLabel htmlFor="edit-name">{t('userManagement.name')}</InputLabel>
                  <Input
                    id="edit-name"
                    type="text"
                    value={editForm.name}
                    onChange={(e) => setEditForm(prev => ({ ...prev, name: e.target.value }))}
                    disabled={editLoading}
                    required
                  />
                </ModalFormGroup>

                {editingUser.noSignIn ? (
                  <HelpText>{t('userManagement.signInNoneHelp')}</HelpText>
                ) : !editingUser.email && editingUser.badgeNumber ? (
                  <ModalFormGroup>
                    <InputLabel htmlFor="edit-badge">{t('userManagement.badgeNumber')}</InputLabel>
                    <Input id="edit-badge" value={editingUser.badgeNumber} disabled readOnly />
                  </ModalFormGroup>
                ) : (
                  <ModalFormGroup>
                    <InputLabel htmlFor="edit-email">{t('userManagement.email')}</InputLabel>
                    <Input
                      id="edit-email"
                      type="email"
                      value={editForm.email}
                      onChange={(e) => setEditForm(prev => ({ ...prev, email: e.target.value }))}
                      disabled={editLoading}
                      required
                    />
                  </ModalFormGroup>
                )}

                <ModalFormGroup>
                  <InputLabel htmlFor="edit-shift">{crews.length ? t('userManagement.crewOrShift') : t('userManagement.shift')}</InputLabel>
                  <CrewOrShiftSelect
                    id="edit-shift"
                    crews={crews}
                    crew={editForm.crew || ''}
                    shift={editForm.shift || ''}
                    onChange={when => setEditForm(prev => ({ ...prev, ...when }))}
                    disabled={editLoading}
                  />
                  <HelpText>{crews.length ? t('userManagement.crewOrShiftHelp') : t('userManagement.theShiftThisPersonUsually')}</HelpText>
                </ModalFormGroup>

                <PersonFields
                  idPrefix="edit"
                  choices={personChoices}
                  value={editForm.person}
                  onChange={person => setEditForm(prev => ({ ...prev, person }))}
                  personId={editingUser._id}
                  disabled={editLoading}
                />

                <ModalFormGroup>
                  <InputLabel htmlFor="edit-ends-on">{t('userManagement.lastDay')}</InputLabel>
                  <Input id="edit-ends-on" type="date" value={editForm.endsOn || ''} onChange={e => setEditForm(prev => ({ ...prev, endsOn: e.target.value }))} disabled={editLoading} />
                  <HelpText>{t('userManagement.lastDayHelp')}</HelpText>
                </ModalFormGroup>

                {offersLanguages && !editingUser.noSignIn && (
                  <ModalFormGroup>
                    <InputLabel htmlFor="edit-language">{t('common:language.label')}</InputLabel>
                    <Select
                      id="edit-language"
                      value={editForm.language || ''}
                      onChange={(e) => setEditForm(prev => ({ ...prev, language: e.target.value }))}
                      disabled={editLoading}
                    >
                      <LanguageOptions withPlantDefault />
                    </Select>
                    <HelpText>{t('common:language.personHelp')}</HelpText>
                  </ModalFormGroup>
                )}

                {/* Passwords, two-factor and wall displays are for people who sign in */}
                {!editingUser.noSignIn && (
                <>
                <CheckboxRow>
                  <input
                    type="checkbox"
                    checked={editForm.resetPassword}
                    onChange={(e) => setEditForm(prev => ({
                      ...prev,
                      resetPassword: e.target.checked,
                      newPassword: e.target.checked ? prev.newPassword : ''
                    }))}
                    disabled={editLoading}
                  />
                  {!editingUser.email && editingUser.badgeNumber ? t('userManagement.resetPin') : t('userManagement.resetPassword')}
                </CheckboxRow>

                {editForm.resetPassword && (
                  <ModalFormGroup>
                    <InputLabel htmlFor="edit-new-password">{t('userManagement.newPassword')}</InputLabel>
                    <PasswordInputWrapper>
                      <Input
                        id="edit-new-password"
                        type={showEditPassword ? 'text' : 'password'}
                        value={editForm.newPassword}
                        onChange={(e) => setEditForm(prev => ({ ...prev, newPassword: e.target.value }))}
                        placeholder={t('userManagement.enterTemporaryPassword')}
                        disabled={editLoading}
                        required
                      />
                      <PasswordToggle
                        type="button"
                        tabIndex={-1}
                        onClick={() => setShowEditPassword(prev => !prev)}
                      >
                        {showEditPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </PasswordToggle>
                    </PasswordInputWrapper>
                    <HelpText>
                      {t('userManagement.userWillBeRequiredTo')}
                    </HelpText>
                  </ModalFormGroup>
                )}

                <CheckboxRow>
                  <input
                    type="checkbox"
                    checked={editForm.reset2FA}
                    onChange={(e) => setEditForm(prev => ({
                      ...prev,
                      reset2FA: e.target.checked
                    }))}
                    disabled={editLoading}
                  />
                  {t('userManagement.resetTwoFactorAuthentication')}
                </CheckboxRow>

                {editForm.reset2FA && (
                  <HelpText style={{ marginTop: '-8px', marginBottom: '12px' }}>
                    {t('userManagement.userWillNeedToSet')}
                  </HelpText>
                )}

                <CheckboxRow>
                  <input
                    type="checkbox"
                    checked={editForm.requiresTwoFactor || false}
                    onChange={(e) => setEditForm(prev => ({ ...prev, requiresTwoFactor: e.target.checked }))}
                    disabled={editLoading}
                  />
                  {t('userManagement.requireTwoFactor')}
                </CheckboxRow>

                <CheckboxRow>
                  <input
                    type="checkbox"
                    checked={editForm.isDisplayAccount || false}
                    onChange={(e) => setEditForm(prev => ({
                      ...prev,
                      isDisplayAccount: e.target.checked
                    }))}
                    disabled={editLoading}
                  />
                  {t('userManagement.displayKioskAccount')}
                </CheckboxRow>

                {editForm.isDisplayAccount && (
                  <HelpText style={{ marginTop: '-8px', marginBottom: '12px' }}>
                    {t('userManagement.displayAccountsAreExemptFrom')}
                  </HelpText>
                )}
                </>
                )}

                <ModalActions>
                  <Button
                    type="button"
                    onClick={closeEditModal}
                    disabled={editLoading}
                    style={{ flex: 1 }}
                  >
                    {t('userManagement.cancel')}
                  </Button>
                  <Button
                    type="submit"
                    disabled={editLoading}
                    style={{ flex: 1 }}
                  >
                    {editLoading ? (
                      <>
                        <Spin><RefreshCw size={16} /></Spin>
                        {t('userManagement.saving')}
                      </>
                    ) : (
                      t('userManagement.saveChanges')
                    )}
                  </Button>
                </ModalActions>
              </div>
            </form>
          </ModalContent>
        </ModalBackground>
      )}

      {/* Confirmation Modal for delete/unlock */}
      <ConfirmationModal
        isOpen={!!confirmDialog}
        onClose={() => setConfirmDialog(null)}
        onConfirm={confirmDialog?.onConfirm || (() => {})}
        title={confirmDialog?.title || ''}
        message={confirmDialog?.message || ''}
        itemName={confirmDialog?.itemName || ''}
        variant={confirmDialog?.variant || 'danger'}
        confirmText={confirmDialog?.confirmText || t('userManagement.confirm')}
      >
        {/* Removing a person who holds something: who takes it, in the same step */}
        {confirmDialog && handOn.holds && (
          <HandOn
            holds={handOn.holds}
            people={personChoices.people.filter(person => person._id !== handOn.userId)}
            value={handOn.to}
            onChange={(to) => { handToRef.current = to; setHandOn(prev => ({ ...prev, to })); }}
          />
        )}
      </ConfirmationModal>

      <ElectronicSignatureModal
        isOpen={signatureModal.isOpen}
        onClose={() => setSignatureModal({ isOpen: false, error: '' })}
        onConfirm={saveEdit}
        title={t('userManagement.confirmPasswordReset')}
        description={editingUser?.name ? t('userManagement.resetNeedsAuth', { name: editingUser.name }) : t('userManagement.resetNeedsAuthThis')}
        isLoading={editLoading}
        error={signatureModal.error}
      />
    </PageContainer>
  );
}

export default UserManagement;