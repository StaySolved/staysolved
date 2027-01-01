// client/src/components/app/MerlinSettingsPanel.js
// Settings panel for managing Merlin Knowledge entries and LLM configuration.
// Rendered inside the Merlin page when the gear icon is toggled.

import React, { useState, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import { api } from '../../utils/apiClient';
import styled, { keyframes } from 'styled-components';
import { useTranslation } from 'react-i18next';
import {
  Button,
  IconActionButton,
  SectionHeader,
  DashboardSectionTitle,
  SecondaryText,
  ListItemCard,
  ListContainer,
  Badge,
  LoadingContainer,
  InlineSpinner,
  ErrorMessage,
  Input,
  Select,
  FormActions,
  ConfirmationModal,
  InfoBox,
  InfoBoxContent
} from './common/index';
import TextArea from './common/Input/TextArea';
import {
  ChevronDown,
  ChevronRight,
  Plus,
  Save,
  Trash2,
  Settings,
  Eye,
  EyeOff,
  X,
  Key,
  BookOpen,
  Cpu,
  CheckCircle,
  XCircle,
  RefreshCw,
  Zap,
  FileText,
  Upload,
  Pencil
} from 'lucide-react';
import DocumentUploadModal from './DocumentControl/components/DocumentUploadModal';
import i18n from '../../i18n';
import { errorMessage } from '../../i18n/errors';
import { formatDate } from '../../i18n/format';
import { pressable } from '../../utils/pressable';

const AI_PROVIDERS = ['openai', 'anthropic', 'google'];

// ============================================================================
// Styled components specific to this panel
// ============================================================================

const PanelContainer = styled.div`
  flex: 1;
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border};
  background-color: ${({ theme }) => theme.colors.neutral.background};
  overflow-y: auto;
  max-height: 300px;

  @media (min-width: ${({ theme }) => theme.breakpoints.lg}) {
    max-width: 500px;
    border-left: 1px solid ${({ theme }) => theme.colors.neutral.border};
    border-top: none;
    max-height: none;
  }
`;

const PanelContent = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};
`;

const CategoryGroup = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing[3]};
`;

const CategoryHeader = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  cursor: pointer;
  padding: ${({ theme }) => theme.spacing[2]};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  transition: background-color 0.15s;

  &:hover {
    background-color: ${({ theme }) => theme.colors.neutral.background.light};
  }
`;

const EntryCard = styled(ListItemCard)`
  margin-bottom: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[2]} ${({ theme }) => theme.spacing[3]};
  cursor: pointer;
  transition: box-shadow 0.15s;

  &:hover {
    box-shadow: 0 1px 4px ${({ theme }) => theme.colors.neutral.border};
  }
`;

const EntryHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const EntryTitleRow = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  flex: 1;
  min-width: 0;
`;

const EntryTitle = styled.span`
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const EntryPreview = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin-top: 4px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const EntryActions = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
  flex-shrink: 0;
`;


const EditOverlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 1200;
  background: rgba(0, 0, 0, 0.4);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
`;

const EditModal = styled.div`
  background: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.lg};
  width: 100%;
  max-width: 720px;
  max-height: 85vh;
  display: flex;
  flex-direction: column;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.15);
`;

const EditModalHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: ${({ theme }) => `${theme.spacing[3]} ${theme.spacing[4]}`};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border};
  flex-shrink: 0;
`;

const EditModalTitle = styled.span`
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const EditModalBody = styled.div`
  padding: ${({ theme }) => theme.spacing[4]};
  overflow-y: auto;
  flex: 1;
`;

const EditModalFooter = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: ${({ theme }) => `${theme.spacing[3]} ${theme.spacing[4]}`};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border};
  flex-shrink: 0;
`;

const FieldRow = styled.div`
  margin-bottom: ${({ theme }) => theme.spacing[2]};
`;

const FieldLabel = styled.label`
  display: block;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.textSecondary};
  margin-bottom: ${({ theme }) => theme.spacing[1]};
`;

const RolesContainer = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[1]};
`;

const RoleChip = styled.button`
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 12px;
  border: 1px solid ${({ theme, $active }) =>
    $active ? theme.colors.primary.main : theme.colors.neutral.border};
  background-color: ${({ theme, $active }) =>
    $active ? theme.colors.primary.light + '30' : 'transparent'};
  color: ${({ theme, $active }) =>
    $active ? theme.colors.primary.text : theme.colors.neutral.textSecondary};
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  cursor: pointer;
  transition: all 0.15s;

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary.main};
  }
`;

const NewEntryForm = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  margin-bottom: ${({ theme }) => theme.spacing[3]};
`;

const CharCount = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme, $over }) => $over ? theme.colors.status.error : theme.colors.neutral.textSecondary};
  float: right;
`;

const PanelHeader = styled(SectionHeader)`
  padding: 12px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  margin: 0;
  display: flex;
  justify-content: space-between;
  align-items: center;
`;

const CloseIcon = styled(X)`
  cursor: pointer;
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  transition: color 0.15s;
  flex-shrink: 0;
`;

const CancelButton = styled(Button)`
  font-size: 12px;
  padding: 4px 10px;
  background: ${({ theme }) => theme.colors.neutral.background.dark};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
`;

// ============================================================================
// Tab navigation
// ============================================================================

const TabBar = styled.div`
  display: flex;
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border};
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
`;

const Tab = styled.button`
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing[1]};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme, $active }) =>
    $active ? theme.typography.fontWeights.semibold : theme.typography.fontWeights.medium};
  color: ${({ theme, $active }) =>
    $active ? theme.colors.primary.text : theme.colors.neutral.text.secondary};
  background: none;
  border: none;
  border-bottom: 2px solid ${({ theme, $active }) =>
    $active ? theme.colors.primary.main : 'transparent'};
  cursor: pointer;
  transition: all 0.15s;

  &:hover {
    color: ${({ theme }) => theme.colors.primary.text};
    background-color: ${({ theme }) => theme.colors.neutral.background.main};
  }
`;

// ============================================================================
// LLM Config styled components
// ============================================================================

const spin = keyframes`
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
`;

const SpinningIcon = styled(RefreshCw)`
  animation: ${spin} 1s linear infinite;
`;

const ProviderCard = styled.div`
  background-color: ${({ theme }) => theme.colors.neutral.background.light};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  padding: ${({ theme }) => theme.spacing[3]};
  margin-bottom: ${({ theme }) => theme.spacing[3]};
`;

const ProviderHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: ${({ theme }) => theme.spacing[2]};
`;

const ProviderName = styled.span`
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  text-transform: capitalize;
`;

const StatusDot = styled.span`
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background-color: ${({ theme, $active }) =>
    $active ? theme.colors.status.success : theme.colors.neutral.border};
  margin-right: ${({ theme }) => theme.spacing[1]};
`;

const MaskedKey = styled.code`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  background: ${({ theme }) => theme.colors.neutral.background.main};
  padding: 2px 6px;
  border-radius: 3px;
`;

const KeyInputRow = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-top: ${({ theme }) => theme.spacing[2]};
`;

const TestResult = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  margin-top: ${({ theme }) => theme.spacing[1]};
  padding: 4px 8px;
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  background-color: ${({ theme, $success }) =>
    $success ? theme.colors.status.success + '15' : theme.colors.status.error + '15'};
  color: ${({ theme, $success }) =>
    $success ? theme.colors.status.success : theme.colors.status.error};
`;

const ModelAssignmentRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[2]} 0`};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border};

  &:last-child {
    border-bottom: none;
  }
`;

const RoleLabel = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  min-width: 100px;
`;

const ModelSelect = styled(Select)`
  flex: 1;
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  padding: 4px 8px;
`;

const PricingHint = styled.span`
  font-size: 10px;
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  flex-shrink: 0;
  min-width: 80px;
  text-align: right;
`;

const SectionTitle = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  margin-bottom: ${({ theme }) => theme.spacing[2]};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[1]};
`;

// ============================================================================
// Knowledge Documents styled components
// ============================================================================

const DocCard = styled(ListItemCard)`
  margin-bottom: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => theme.spacing[3]};
`;

const DocHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const DocInfo = styled.div`
  flex: 1;
  min-width: 0;
`;

const DocTitle = styled.div`
  font-weight: ${({ theme }) => theme.typography.fontWeights.semibold};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const DocMeta = styled.div`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  margin-top: 2px;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const StatusBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 8px;
  border-radius: 12px;
  font-size: 11px;
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  background-color: ${({ theme, $status }) => {
    if ($status === 'completed') return theme.colors.status.success + '20';
    if ($status === 'processing') return theme.colors.status.warning + '20';
    if ($status === 'failed') return theme.colors.status.error + '20';
    return theme.colors.neutral.background.main;
  }};
  color: ${({ theme, $status }) => {
    if ($status === 'completed') return theme.colors.status.success;
    if ($status === 'processing') return theme.colors.status.warning;
    if ($status === 'failed') return theme.colors.status.error;
    return theme.colors.neutral.text.secondary;
  }};
`;

// ============================================================================
// Constants
// ============================================================================

const CATEGORIES = ['operations', 'organization', 'diagnostics', 'guidelines'];

const CATEGORY_LABELS = {
  get operations() { return i18n.t('admin:merlinSettingsPanel.operations'); },
  get organization() { return i18n.t('admin:merlinSettingsPanel.organization'); },
  get diagnostics() { return i18n.t('admin:merlinSettingsPanel.diagnostics'); },
  get guidelines() { return i18n.t('admin:merlinSettingsPanel.guidelines'); }
};

const CATEGORY_VARIANTS = {
  operations: 'info',
  organization: 'default',
  diagnostics: 'warning',
  guidelines: 'success'
};

const ROLE_LABELS = {
  get orchestrator() { return i18n.t('admin:merlinSettingsPanel.orchestrator'); },
  get data_retrieval() { return i18n.t('admin:merlinSettingsPanel.dataRetrieval'); },
  get analysis() { return i18n.t('admin:merlinSettingsPanel.analysis'); },
  get statistical() { return i18n.t('admin:merlinSettingsPanel.statistical'); },
  get document_rag() { return i18n.t('admin:merlinSettingsPanel.documentRag'); },
  get context_summary() { return i18n.t('admin:merlinSettingsPanel.contextSummary'); },
  get resolution() { return i18n.t('admin:merlinSettingsPanel.resolution'); },
  get intent_analysis() { return i18n.t('admin:merlinSettingsPanel.intentAnalysis'); },
  get cognitive() { return i18n.t('admin:merlinSettingsPanel.cognitive'); },
  get vision_processing() { return i18n.t('admin:merlinSettingsPanel.visionProcessing'); },
  get embedding() { return i18n.t('admin:merlinSettingsPanel.embedding'); }
};

// ============================================================================
// Component
// ============================================================================

function MerlinSettingsPanel({ onClose }) {
  const { t } = useTranslation('admin');
  const [activeTab, setActiveTab] = useState('knowledge');

  // ---- Knowledge tab state ----
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expandedCategories, setExpandedCategories] = useState({});
  const [editingEntry, setEditingEntry] = useState(null); // entry being edited in modal
  const [savingId, setSavingId] = useState(null);
  const [showNewForm, setShowNewForm] = useState(false);
  const [newEntry, setNewEntry] = useState({ key: '', title: '', content: '', category: 'operations', includeFor: [] });
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [allRoles, setAllRoles] = useState([]);

  // ---- Documents tab state ----
  const [knowledgeDocs, setKnowledgeDocs] = useState([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [docsError, setDocsError] = useState('');
  const [showDocUpload, setShowDocUpload] = useState(false);
  const [confirmDeleteDoc, setConfirmDeleteDoc] = useState(null);

  // ---- LLM Config tab state ----
  const [llmConfig, setLlmConfig] = useState(null);
  const [llmLoading, setLlmLoading] = useState(false);
  const [llmError, setLlmError] = useState('');
  const [editingProvider, setEditingProvider] = useState(null);
  const [newApiKey, setNewApiKey] = useState('');
  const [savingProvider, setSavingProvider] = useState(null);
  const [testResult, setTestResult] = useState({});
  const [testingProvider, setTestingProvider] = useState(null);
  const [modelAssignments, setModelAssignments] = useState({});
  const [savingModels, setSavingModels] = useState(false);
  const [modelsChanged, setModelsChanged] = useState(false);

  // Fetch dynamic roles from RBAC
  useEffect(() => {
    const fetchRoles = async () => {
      try {
        const response = await api.rbac.roles.getAll();
        const roles = response.data?.roles || response.data || [];
        const roleKeys = roles
          .filter(r => r.isActive !== false)
          .map(r => r.key)
          .filter(Boolean)
          .sort();
        setAllRoles(roleKeys);
      } catch (err) {
        console.error('Failed to load roles:', err);
        // Fallback — don't break the panel
        setAllRoles([]);
      }
    };
    fetchRoles();
  }, []);

  // Load entries
  const fetchEntries = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.ai.knowledge.getAll();
      const list = response.data?.entries || [];
      setEntries(list);
      // Auto-expand first category if nothing is expanded
      if (Object.keys(expandedCategories).length === 0 && list.length > 0) {
        const firstCat = list[0]?.category;
        if (firstCat) setExpandedCategories({ [firstCat]: true });
      }
    } catch (err) {
      console.error('Failed to load knowledge entries:', err);
      setError(t('merlinSettingsPanel.failedToLoadKnowledgeEntries'));
    } finally {
      setLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    fetchEntries();
  }, [fetchEntries]);

  // ---- LLM Config data fetching ----
  const fetchLLMConfig = useCallback(async () => {
    setLlmLoading(true);
    setLlmError('');
    try {
      const response = await api.ai.llmConfig.get();
      const data = response.data;
      setLlmConfig(data);
      if (data?.modelAssignments) {
        setModelAssignments({ ...data.modelAssignments });
      }
    } catch (err) {
      console.error('Failed to load LLM config:', err);
      setLlmError(t('merlinSettingsPanel.failedToLoadLlmConfiguration'));
    } finally {
      setLlmLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (activeTab === 'llm') {
      fetchLLMConfig();
    }
  }, [activeTab, fetchLLMConfig]);

  // ---- Documents tab data fetching ----
  const fetchKnowledgeDocs = useCallback(async () => {
    setDocsLoading(true);
    setDocsError('');
    try {
      const response = await api.ai.knowledge.documents.list();
      const docs = response.data?.data || response.data || [];
      setKnowledgeDocs(Array.isArray(docs) ? docs : []);
    } catch (err) {
      console.error('Failed to load knowledge documents:', err);
      setDocsError(t('merlinSettingsPanel.failedToLoadKnowledgeDocuments'));
    } finally {
      setDocsLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (activeTab === 'documents') {
      fetchKnowledgeDocs();
    }
  }, [activeTab, fetchKnowledgeDocs]);

  // Poll status for processing documents
  useEffect(() => {
    if (activeTab !== 'documents') return;
    const processingDocs = knowledgeDocs.filter(
      d => d.processingStatus === 'pending' || d.processingStatus === 'processing'
    );
    if (processingDocs.length === 0) return;

    const interval = setInterval(async () => {
      try {
        const updates = await Promise.all(
          processingDocs.map(d => api.ai.knowledge.documents.getStatus(d._id))
        );
        setKnowledgeDocs(prev => prev.map(doc => {
          const update = updates.find(u => {
            const data = u.data?.data || u.data;
            return data?._id === doc._id;
          });
          if (!update) return doc;
          const data = update.data?.data || update.data;
          return { ...doc, ...data };
        }));
      } catch (err) {
        // Silently continue polling
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [activeTab, knowledgeDocs]);

  const handleDeleteDoc = async (docId) => {
    try {
      await api.ai.knowledge.documents.delete(docId);
      setConfirmDeleteDoc(null);
      await fetchKnowledgeDocs();
    } catch (err) {
      setDocsError(errorMessage(err, 'admin:merlinSettingsPanel.failedToDeleteDocument'));
    }
  };

  const handleReprocessDoc = async (docId) => {
    try {
      await api.ai.knowledge.documents.reprocess(docId);
      await fetchKnowledgeDocs();
    } catch (err) {
      setDocsError(errorMessage(err, 'admin:merlinSettingsPanel.failedToReprocessDocument'));
    }
  };

  const handleSaveProvider = async (provider) => {
    if (!newApiKey.trim()) return;
    setSavingProvider(provider);
    try {
      await api.ai.llmConfig.updateProvider(provider, { apiKey: newApiKey.trim() });
      setNewApiKey('');
      setEditingProvider(null);
      setTestResult({});
      await fetchLLMConfig();
    } catch (err) {
      setLlmError(t('merlinSettingsPanel.failedToSaveKey', { provider, message: err.message }));
    } finally {
      setSavingProvider(null);
    }
  };

  const handleTestProvider = async (provider) => {
    setTestingProvider(provider);
    setTestResult(prev => ({ ...prev, [provider]: null }));
    try {
      const keyToTest = editingProvider === provider && newApiKey.trim() ? newApiKey.trim() : undefined;
      const response = await api.ai.llmConfig.testProvider(provider, keyToTest ? { apiKey: keyToTest } : {});
      const result = response.data;
      setTestResult(prev => ({ ...prev, [provider]: result }));
    } catch (err) {
      setTestResult(prev => ({ ...prev, [provider]: { success: false, error: err.message } }));
    } finally {
      setTestingProvider(null);
    }
  };

  const handleModelChange = (role, model) => {
    setModelAssignments(prev => ({ ...prev, [role]: model }));
    setModelsChanged(true);
  };

  const handleSaveModels = async () => {
    setSavingModels(true);
    try {
      await api.ai.llmConfig.updateModels(modelAssignments);
      setModelsChanged(false);
      await fetchLLMConfig();
    } catch (err) {
      setLlmError(t('merlinSettingsPanel.failedToSaveModelAssignments', { message: err.message }));
    } finally {
      setSavingModels(false);
    }
  };

  // Group entries by category
  const grouped = CATEGORIES.reduce((acc, cat) => {
    acc[cat] = entries.filter(e => e.category === cat).sort((a, b) => a.order - b.order);
    return acc;
  }, {});

  // Toggle category
  const toggleCategory = (cat) => {
    setExpandedCategories(prev => ({ ...prev, [cat]: !prev[cat] }));
  };

  // Open entry in edit modal (clone so edits don't touch list until save)
  const openEditModal = (entry) => {
    setEditingEntry({ ...entry });
  };

  // Update field on the modal's local copy
  const updateEditField = (field, value) => {
    setEditingEntry(prev => prev ? { ...prev, [field]: value } : prev);
  };

  // Toggle role on the modal's local copy
  const toggleEditRole = (role) => {
    setEditingEntry(prev => {
      if (!prev) return prev;
      const current = prev.includeFor || [];
      const updated = current.includes(role)
        ? current.filter(r => r !== role)
        : [...current, role];
      return { ...prev, includeFor: updated };
    });
  };

  // Save entry from edit modal
  const saveEntry = async (entry) => {
    setSavingId(entry._id);
    try {
      await api.ai.knowledge.update(entry._id, {
        title: entry.title,
        content: entry.content,
        category: entry.category,
        isActive: entry.isActive,
        includeFor: entry.includeFor,
        order: entry.order
      });
      setEditingEntry(null);
      await fetchEntries();
    } catch (err) {
      console.error('Failed to save entry:', err);
      setError(t('merlinSettingsPanel.failedToSave', { title: entry.title }));
    } finally {
      setSavingId(null);
    }
  };

  // Delete entry (soft delete)
  const deleteEntry = async (id) => {
    try {
      await api.ai.knowledge.delete(id);
      setConfirmDelete(null);
      await fetchEntries();
    } catch (err) {
      console.error('Failed to delete entry:', err);
      setError(t('merlinSettingsPanel.failedToDeleteEntry'));
    }
  };

  // Toggle active (optimistic update on the list)
  const toggleActive = async (entry) => {
    setEntries(prev => prev.map(e => e._id === entry._id ? { ...e, isActive: !e.isActive } : e));
    try {
      await api.ai.knowledge.update(entry._id, { isActive: !entry.isActive });
    } catch (err) {
      console.error('Failed to toggle active:', err);
      setEntries(prev => prev.map(e => e._id === entry._id ? { ...e, isActive: entry.isActive } : e));
    }
  };

  // Create new entry
  const createEntry = async () => {
    if (!newEntry.key || !newEntry.title || !newEntry.content) {
      setError(t('merlinSettingsPanel.keyTitleAndContentAre'));
      return;
    }
    try {
      await api.ai.knowledge.create(newEntry);
      setShowNewForm(false);
      setNewEntry({ key: '', title: '', content: '', category: 'operations', includeFor: [] });
      await fetchEntries();
    } catch (err) {
      console.error('Failed to create entry:', err);
      setError(errorMessage(err, 'admin:merlinSettingsPanel.failedToCreateEntry'));
    }
  };

  // Toggle new entry role
  const toggleNewRole = (role) => {
    setNewEntry(prev => ({
      ...prev,
      includeFor: prev.includeFor.includes(role)
        ? prev.includeFor.filter(r => r !== role)
        : [...prev.includeFor, role]
    }));
  };

  // Build available chat models list (non-embedding) for dropdowns
  const availableChatModels = (llmConfig?.availableModels || []).filter(m => !m.isEmbedding);
  const availableEmbeddingModels = (llmConfig?.availableModels || []).filter(m => m.isEmbedding);

  const renderKnowledgeTab = () => (
    <PanelContent>
      {error && <ErrorMessage style={{ marginBottom: '12px' }}>{error}</ErrorMessage>}

      {loading ? (
        <LoadingContainer>
          <InlineSpinner />
         {t('merlinSettingsPanel.loadingKnowledgeEntries')}
        </LoadingContainer>
      ) : (
        <>
          {/* Action buttons */}
          <FormActions style={{ marginBottom: '12px', justifyContent: 'flex-start', gap: '8px' }}>
            <IconActionButton
              onClick={() => setShowNewForm(!showNewForm)}
              title={t('merlinSettingsPanel.addEntry')}
            >
              <Plus size={14} />
            </IconActionButton>
          </FormActions>

          {/* New Entry Form */}
          {showNewForm && (
            <NewEntryForm>
              <SecondaryText $bold style={{ marginBottom: '8px' }}>{t('merlinSettingsPanel.newKnowledgeEntry')}</SecondaryText>
              <FieldRow>
                <FieldLabel>{t('merlinSettingsPanel.keyUniqueIdentifier')}</FieldLabel>
                <Input
                  value={newEntry.key}
                  onChange={e => setNewEntry(prev => ({ ...prev, key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') }))}
                  placeholder={t('merlinSettingsPanel.eGWrapperTroubleshooting')}
                  style={{ fontSize: '13px' }}
                />
              </FieldRow>
              <FieldRow>
                <FieldLabel>{t('merlinSettingsPanel.title')}</FieldLabel>
                <Input
                  value={newEntry.title}
                  onChange={e => setNewEntry(prev => ({ ...prev, title: e.target.value }))}
                  placeholder={t('merlinSettingsPanel.eGWrapperTroubleshootingGuide')}
                  style={{ fontSize: '13px' }}
                />
              </FieldRow>
              <FieldRow>
                <FieldLabel>{t('merlinSettingsPanel.category')}</FieldLabel>
                <Select
                  value={newEntry.category}
                  onChange={e => setNewEntry(prev => ({ ...prev, category: e.target.value }))}
                  style={{ fontSize: '13px' }}
                >
                  {CATEGORIES.map(cat => (
                    <option key={cat} value={cat}>{CATEGORY_LABELS[cat]}</option>
                  ))}
                </Select>
              </FieldRow>
              <FieldRow>
                <FieldLabel>
                 {t('merlinSettingsPanel.content')}
                  <CharCount $over={newEntry.content.length > 10000}>
                    {newEntry.content.length}/10000
                  </CharCount>
                </FieldLabel>
                <TextArea
                  value={newEntry.content}
                  onChange={e => setNewEntry(prev => ({ ...prev, content: e.target.value }))}
                  placeholder={t('merlinSettingsPanel.enterKnowledgeContent')}
                  rows={6}
                  style={{ fontSize: '13px' }}
                />
              </FieldRow>
              <FieldRow>
                <FieldLabel>{t('merlinSettingsPanel.includeForRolesEmptyAll')}</FieldLabel>
                <RolesContainer>
                  {allRoles.map(role => (
                    <RoleChip
                      key={role}
                      $active={newEntry.includeFor.includes(role)}
                      onClick={() => toggleNewRole(role)}
                    >
                      {role.replace(/_/g, ' ')}
                    </RoleChip>
                  ))}
                </RolesContainer>
              </FieldRow>
              <FormActions style={{ justifyContent: 'flex-end', gap: '8px' }}>
                <CancelButton onClick={() => setShowNewForm(false)}>
                 {t('merlinSettingsPanel.cancel')}
                </CancelButton>
                <Button onClick={createEntry} style={{ fontSize: '12px', padding: '4px 10px' }}>
                  <Plus size={14} /> {t('merlinSettingsPanel.create')}
                </Button>
              </FormActions>
            </NewEntryForm>
          )}

          {/* Category groups */}
          <ListContainer>
            {CATEGORIES.map(cat => {
              const catEntries = grouped[cat];
              if (catEntries.length === 0) return null;

              return (
                <CategoryGroup key={cat}>
                  <CategoryHeader {...pressable(() => toggleCategory(cat))}>
                    {expandedCategories[cat] ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                    <SecondaryText $bold>{CATEGORY_LABELS[cat]}</SecondaryText>
                    <Badge $variant={CATEGORY_VARIANTS[cat]}>{catEntries.length}</Badge>
                  </CategoryHeader>

                  {expandedCategories[cat] && catEntries.map(entry => (
                    <EntryCard key={entry._id} onClick={() => openEditModal(entry)}>
                      <EntryHeader>
                        <EntryTitleRow>
                          <Pencil size={12} style={{ flexShrink: 0, opacity: 0.4 }} />
                          <EntryTitle style={{ opacity: entry.isActive ? 1 : 0.5 }}>
                            {entry.title}
                          </EntryTitle>
                        </EntryTitleRow>
                        <EntryActions>
                          <IconActionButton
                            onClick={(e) => { e.stopPropagation(); toggleActive(entry); }}
                            title={entry.isActive ? t('merlinSettingsPanel.activeClickToDisable') : t('merlinSettingsPanel.disabledClickToEnable')}
                          >
                            {entry.isActive ? <Eye size={14} /> : <EyeOff size={14} />}
                          </IconActionButton>
                          <IconActionButton
                            $variant="danger"
                            onClick={(e) => { e.stopPropagation(); setConfirmDelete(entry); }}
                            title={t('merlinSettingsPanel.deleteEntry')}
                          >
                            <Trash2 size={14} />
                          </IconActionButton>
                        </EntryActions>
                      </EntryHeader>
                      <EntryPreview>
                        {entry.content?.substring(0, 120)}{entry.content?.length > 120 ? '...' : ''}
                      </EntryPreview>
                    </EntryCard>
                  ))}
                </CategoryGroup>
              );
            })}
          </ListContainer>
        </>
      )}
    </PanelContent>
  );

  const renderDocumentsTab = () => (
    <PanelContent>
      {docsError && <ErrorMessage style={{ marginBottom: '12px' }}>{docsError}</ErrorMessage>}

      {docsLoading ? (
        <LoadingContainer>
          <InlineSpinner />
         {t('merlinSettingsPanel.loadingKnowledgeDocuments')}
        </LoadingContainer>
      ) : (
        <>
          <FormActions style={{ marginBottom: '12px', justifyContent: 'flex-start', gap: '8px' }}>
            <Button
              onClick={() => setShowDocUpload(true)}
              style={{ fontSize: '12px', padding: '4px 12px' }}
            >
              <Upload size={14} /> {t('merlinSettingsPanel.uploadDocument')}
            </Button>
          </FormActions>

          {knowledgeDocs.length === 0 ? (
            <SecondaryText style={{ textAlign: 'center', padding: '24px 0' }}>
             {t('merlinSettingsPanel.noKnowledgeDocumentsUploadedYet')}
            </SecondaryText>
          ) : (
            <ListContainer>
              {knowledgeDocs.map(doc => (
                <DocCard key={doc._id}>
                  <DocHeader>
                    <DocInfo>
                      <DocTitle>
                        <FileText size={14} style={{ marginRight: '6px', verticalAlign: 'text-bottom' }} />
                        {doc.title}
                      </DocTitle>
                      <DocMeta>
                        <span>{doc.category}</span>
                        {doc.totalPages > 0 && <span>{t('merlinSettingsPanel.pages', { totalPages: doc.totalPages })}</span>}
                        {doc.chunkCount > 0 && <span>{t('merlinSettingsPanel.chunks', { chunkCount: doc.chunkCount })}</span>}
                        <StatusBadge $status={doc.processingStatus}>
                          {doc.processingStatus === 'processing' && <SpinningIcon size={10} />}
                          {doc.processingStatus === 'completed' && <CheckCircle size={10} />}
                          {doc.processingStatus === 'failed' && <XCircle size={10} />}
                          {doc.processingStatus}
                        </StatusBadge>
                      </DocMeta>
                    </DocInfo>
                    <EntryActions>
                      <IconActionButton
                        onClick={() => handleReprocessDoc(doc._id)}
                        title={t('merlinSettingsPanel.reprocessDocument')}
                      >
                        <RefreshCw size={14} />
                      </IconActionButton>
                      <IconActionButton
                        $variant="danger"
                        onClick={() => setConfirmDeleteDoc(doc)}
                        title={t('merlinSettingsPanel.deleteDocument')}
                      >
                        <Trash2 size={14} />
                      </IconActionButton>
                    </EntryActions>
                  </DocHeader>
                  {doc.processingStatus === 'failed' && doc.processingError && (
                    <ErrorMessage style={{ fontSize: '11px', marginTop: '6px', padding: '4px 8px' }}>
                      {doc.processingError}
                    </ErrorMessage>
                  )}
                </DocCard>
              ))}
            </ListContainer>
          )}

          <SecondaryText style={{ fontSize: '10px', marginTop: '8px' }}>
           {t('merlinSettingsPanel.uploadedDocumentsAreProcessedText')}
          </SecondaryText>
        </>
      )}

      {showDocUpload && (
        <DocumentUploadModal
          isOpen={showDocUpload}
          onClose={() => setShowDocUpload(false)}
          uploadFn={(formData) => api.ai.knowledge.documents.upload(formData)}
          onSuccess={fetchKnowledgeDocs}
        />
      )}
    </PanelContent>
  );

  const renderLLMConfigTab = () => (
    <PanelContent>
      {llmError && <ErrorMessage style={{ marginBottom: '12px' }}>{llmError}</ErrorMessage>}

      {llmLoading ? (
        <LoadingContainer>
          <InlineSpinner />
         {t('merlinSettingsPanel.loadingLlmConfiguration')}
        </LoadingContainer>
      ) : llmConfig ? (
        <>
          {/* Merlin on the plant's own AI server (AI_BASE_URL): say so before the keys and
              model choices, which are not used then */}
          {llmConfig.localAI && (
            <InfoBox $variant={llmConfig.localAI.problem ? 'warning' : 'info'} role="status" style={{ marginBottom: '12px' }}>
              <Cpu size={18} aria-hidden="true" />
              <InfoBoxContent>
                <strong>{t('merlinSettingsPanel.localAITitle')}</strong>
                <span>
                  {llmConfig.localAI.problem
                    ? t('merlinSettingsPanel.localAIProblem', { problem: llmConfig.localAI.problem })
                    : t('merlinSettingsPanel.localAIText', { address: llmConfig.localAI.address, model: llmConfig.localAI.model })}
                </span>
              </InfoBoxContent>
            </InfoBox>
          )}

          {/* API Keys Section */}
          <SectionTitle><Key size={14} /> {t('merlinSettingsPanel.apiKeys')}</SectionTitle>

          {AI_PROVIDERS.map(provider => {
            const info = llmConfig.providers?.[provider] || {};
            const providerDisplayNames = { openai: t('merlinSettingsPanel.openai'), anthropic: t('merlinSettingsPanel.anthropic'), google: t('merlinSettingsPanel.googleGemini') };
            return (
              <ProviderCard key={provider}>
                <ProviderHeader>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <StatusDot $active={info.isConfigured} />
                    <ProviderName>{providerDisplayNames[provider]}</ProviderName>
                  </div>
                  <div style={{ display: 'flex', gap: '4px' }}>
                    <IconActionButton
                      onClick={() => handleTestProvider(provider)}
                      title={t('merlinSettingsPanel.testConnection')}
                      disabled={testingProvider === provider}
                    >
                      {testingProvider === provider ? <SpinningIcon size={14} /> : <Zap size={14} />}
                    </IconActionButton>
                    <IconActionButton
                      onClick={() => {
                        if (editingProvider === provider) {
                          setEditingProvider(null);
                          setNewApiKey('');
                        } else {
                          setEditingProvider(provider);
                          setNewApiKey('');
                        }
                      }}
                      title={editingProvider === provider ? t('merlinSettingsPanel.cancel') : t('merlinSettingsPanel.updateKey')}
                    >
                      {editingProvider === provider ? <X size={14} /> : <Key size={14} />}
                    </IconActionButton>
                  </div>
                </ProviderHeader>

                {info.maskedKey && (
                  <div style={{ marginBottom: '4px' }}>
                    <MaskedKey>{info.maskedKey}</MaskedKey>
                    {info.source && (
                      <SecondaryText style={{ fontSize: '10px', marginLeft: '6px' }}>
                        ({info.source})
                      </SecondaryText>
                    )}
                  </div>
                )}

                {!info.isConfigured && !editingProvider && (
                  <SecondaryText style={{ fontSize: '12px' }}>
                   {t('merlinSettingsPanel.notConfiguredClick')} <Key size={10} /> {t('merlinSettingsPanel.toAddAKey')}
                  </SecondaryText>
                )}

                {editingProvider === provider && (
                  <KeyInputRow>
                    <Input
                      type="password"
                      value={newApiKey}
                      onChange={e => setNewApiKey(e.target.value)}
                      placeholder={t('merlinSettingsPanel.enterApiKey', { provider: providerDisplayNames[provider] })}
                      style={{ fontSize: '12px', flex: 1 }}
                    />
                    <Button
                      onClick={() => handleSaveProvider(provider)}
                      disabled={savingProvider === provider || !newApiKey.trim()}
                      style={{ fontSize: '12px', padding: '4px 10px', whiteSpace: 'nowrap' }}
                    >
                      {savingProvider === provider ? <InlineSpinner /> : <Save size={14} />}
                      {t('merlinSettingsPanel.save')}
                    </Button>
                  </KeyInputRow>
                )}

                {testResult[provider] && (
                  <TestResult $success={testResult[provider].success}>
                    {testResult[provider].success ? (
                      <><CheckCircle size={12} /> {t('merlinSettingsPanel.connectionSuccessful')}</>
                    ) : (
                      <><XCircle size={12} /> {testResult[provider].error || t('merlinSettingsPanel.connectionFailed')}</>
                    )}
                  </TestResult>
                )}
              </ProviderCard>
            );
          })}

          {/* Model Assignments Section */}
          <SectionTitle style={{ marginTop: '16px' }}><Cpu size={14} /> {t('merlinSettingsPanel.modelAssignments')}</SectionTitle>

          <ProviderCard>
            {Object.entries(modelAssignments).map(([role, currentModel]) => {
              const isEmbedding = role === 'embedding';
              const modelList = isEmbedding ? availableEmbeddingModels : availableChatModels;
              const pricing = (llmConfig.availableModels || []).find(m => m.id === currentModel)?.pricing;

              return (
                <ModelAssignmentRow key={role}>
                  <RoleLabel>{ROLE_LABELS[role] || role}</RoleLabel>
                  {isEmbedding ? (
                    <ModelSelect value={currentModel} disabled>
                      {modelList.map(m => (
                        <option key={m.id} value={m.id}>
                          {m.id} ({m.provider})
                        </option>
                      ))}
                    </ModelSelect>
                  ) : (
                    // Any model of a provider with a key: the known ones are suggestions, so a
                    // newer model can be typed in when a provider retires one
                    <>
                      <ModelSelect
                        as="input"
                        list={`models-${role}`}
                        value={currentModel}
                        onChange={e => handleModelChange(role, e.target.value.trim())}
                        aria-label={ROLE_LABELS[role] || role}
                      />
                      <datalist id={`models-${role}`}>
                        {modelList.map(m => <option key={m.id} value={m.id}>{m.provider}</option>)}
                      </datalist>
                    </>
                  )}
                  <PricingHint>
                    {pricing ? `$${pricing.input}/${pricing.output}` : ''}
                  </PricingHint>
                </ModelAssignmentRow>
              );
            })}

            <FormActions style={{ justifyContent: 'flex-end', marginTop: '12px' }}>
              <Button
                onClick={handleSaveModels}
                disabled={savingModels || !modelsChanged}
                style={{ fontSize: '12px', padding: '4px 12px' }}
              >
                <Save size={14} />
                {savingModels ? t('merlinSettingsPanel.saving') : t('merlinSettingsPanel.saveAssignments')}
              </Button>
            </FormActions>

            <SecondaryText style={{ fontSize: '10px', marginTop: '8px' }}>
             {t('merlinSettingsPanel.pricingShownAsInputOutput')}
            </SecondaryText>
          </ProviderCard>
        </>
      ) : (
        <SecondaryText>{t('merlinSettingsPanel.noConfigurationAvailable')}</SecondaryText>
      )}
    </PanelContent>
  );

  return (
    <PanelContainer>
      <PanelHeader>
        <DashboardSectionTitle>
          <Settings size={20} />
         {t('merlinSettingsPanel.merlinSettings')}
        </DashboardSectionTitle>
        <CloseIcon
          size={18}
          onClick={onClose}
          title={t('merlinSettingsPanel.backToInsights')}
        />
      </PanelHeader>

      <TabBar>
        <Tab $active={activeTab === 'knowledge'} onClick={() => setActiveTab('knowledge')}>
          <BookOpen size={14} /> {t('merlinSettingsPanel.knowledge')}
        </Tab>
        <Tab $active={activeTab === 'documents'} onClick={() => setActiveTab('documents')}>
          <FileText size={14} /> {t('merlinSettingsPanel.documents')}
        </Tab>
        <Tab $active={activeTab === 'llm'} onClick={() => setActiveTab('llm')}>
          <Cpu size={14} /> {t('merlinSettingsPanel.llmConfig')}
        </Tab>
      </TabBar>

      {activeTab === 'knowledge' && renderKnowledgeTab()}
      {activeTab === 'documents' && renderDocumentsTab()}
      {activeTab === 'llm' && renderLLMConfigTab()}

      {/* Knowledge entry edit modal */}
      {editingEntry && (
        <EditOverlay onClick={() => setEditingEntry(null)}>
          <EditModal onClick={(e) => e.stopPropagation()}>
            <EditModalHeader>
              <EditModalTitle>
                <Pencil size={16} />
               {t('merlinSettingsPanel.editKnowledgeEntry')}
              </EditModalTitle>
              <IconActionButton onClick={() => setEditingEntry(null)} title={t('merlinSettingsPanel.close')}>
                <X size={18} />
              </IconActionButton>
            </EditModalHeader>
            <EditModalBody>
              <FieldRow>
                <FieldLabel>{t('merlinSettingsPanel.title')}</FieldLabel>
                <Input
                  value={editingEntry.title}
                  onChange={e => updateEditField('title', e.target.value)}
                  style={{ fontSize: '14px' }}
                />
              </FieldRow>
              <FieldRow>
                <FieldLabel>{t('merlinSettingsPanel.category')}</FieldLabel>
                <Select
                  value={editingEntry.category}
                  onChange={e => updateEditField('category', e.target.value)}
                  style={{ fontSize: '13px' }}
                >
                  {CATEGORIES.map(cat => (
                    <option key={cat} value={cat}>{CATEGORY_LABELS[cat]}</option>
                  ))}
                </Select>
              </FieldRow>
              <FieldRow>
                <FieldLabel>
                 {t('merlinSettingsPanel.content')}
                  <CharCount $over={editingEntry.content?.length > 10000}>
                    {editingEntry.content?.length || 0}/10000
                  </CharCount>
                </FieldLabel>
                <TextArea
                  value={editingEntry.content || ''}
                  onChange={e => updateEditField('content', e.target.value)}
                  rows={16}
                  style={{ fontSize: '13px', fontFamily: 'monospace', lineHeight: '1.6' }}
                />
              </FieldRow>
              <FieldRow>
                <FieldLabel>{t('merlinSettingsPanel.includeForRolesEmptyAll')}</FieldLabel>
                <RolesContainer>
                  {allRoles.map(role => (
                    <RoleChip
                      key={role}
                      $active={(editingEntry.includeFor || []).includes(role)}
                      onClick={() => toggleEditRole(role)}
                    >
                      {role.replace(/_/g, ' ')}
                    </RoleChip>
                  ))}
                </RolesContainer>
              </FieldRow>
              <FieldRow>
                <FieldLabel>{t('merlinSettingsPanel.orderLowerInjectedFirst')}</FieldLabel>
                <Input
                  type="number"
                  value={editingEntry.order || 0}
                  onChange={e => updateEditField('order', parseInt(e.target.value) || 0)}
                  style={{ fontSize: '13px', width: '80px' }}
                />
              </FieldRow>
            </EditModalBody>
            <EditModalFooter>
              <SecondaryText style={{ fontSize: '11px' }}>
                {t('merlinSettingsPanel.keyUpdated', { key: editingEntry.key, date: editingEntry.updatedAt ? formatDate(editingEntry.updatedAt, 'date') : '—' })}
              </SecondaryText>
              <div style={{ display: 'flex', gap: '8px' }}>
                <CancelButton onClick={() => setEditingEntry(null)}>
                 {t('merlinSettingsPanel.cancel')}
                </CancelButton>
                <Button
                  onClick={() => saveEntry(editingEntry)}
                  disabled={savingId === editingEntry._id}
                  style={{ fontSize: '12px', padding: '6px 16px' }}
                >
                  <Save size={14} />
                  {savingId === editingEntry._id ? t('merlinSettingsPanel.saving') : t('merlinSettingsPanel.save')}
                </Button>
              </div>
            </EditModalFooter>
          </EditModal>
        </EditOverlay>
      )}

      {/* Delete confirmation modal (knowledge entries) */}
      {confirmDelete && (
        <ConfirmationModal
          isOpen={!!confirmDelete}
          title={t('merlinSettingsPanel.deleteKnowledgeEntry')}
          message={t('merlinSettingsPanel.areYouSureYouWant', { title: confirmDelete.title })}
          onConfirm={() => deleteEntry(confirmDelete._id)}
          onClose={() => setConfirmDelete(null)}
          confirmText={t('merlinSettingsPanel.delete')}
          variant="danger"
        />
      )}

      {/* Delete confirmation modal (knowledge documents) */}
      {confirmDeleteDoc && (
        <ConfirmationModal
          isOpen={!!confirmDeleteDoc}
          title={t('merlinSettingsPanel.deleteKnowledgeDocument')}
          message={t('merlinSettingsPanel.areYouSureYouWant2', { title: confirmDeleteDoc.title })}
          onConfirm={() => handleDeleteDoc(confirmDeleteDoc._id)}
          onClose={() => setConfirmDeleteDoc(null)}
          confirmText={t('merlinSettingsPanel.delete')}
          variant="danger"
        />
      )}
    </PanelContainer>
  );
}

MerlinSettingsPanel.propTypes = {
  onClose: PropTypes.func
};

export default MerlinSettingsPanel;
