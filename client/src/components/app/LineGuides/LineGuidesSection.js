// client/src/components/app/LineGuides/LineGuidesSection.js
// Collapsible section showing line-specific docs inside LineDetailsModal
// Pulls from Document Control (AssetDocument) — both uploaded files and authored articles

import React, { useState, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import styled, { useTheme } from 'styled-components';
import { useTranslation } from 'react-i18next';
import {
  BookOpen,
  ChevronDown,
  FileText,
  Wrench,
  AlertTriangle,
  ClipboardList,
  Search,
  Eye,
  BookMarked
} from 'lucide-react';
import { api } from '../../../utils/apiClient';
import { unwrapResponse } from '../../../utils/unwrapResponse';
import { usePlantTerms } from '../../../hooks';
import {
  Badge,
  SecondaryText,
  EmptyState,
  InlineSpinner
} from '../common';
import AuthoredDocumentViewer from '../DocumentControl/components/AuthoredDocumentViewer';
import i18n from '../../../i18n';
import { errorMessage } from '../../../i18n/errors';
import { pressable } from '../../../utils/pressable';

// ==================== CONSTANTS ====================

// Map document categories to display config
const getCategoryConfig = (theme) => ({
  troubleshooting: {
    icon: AlertTriangle,
    label: i18n.t('assets:lineGuidesSection.troubleshooting'),
    color: theme.colors.status.warning,
    bgColor: theme.colors.status.warning + '20'
  },
  sop: {
    icon: ClipboardList,
    label: i18n.t('assets:lineGuidesSection.standardProcedures'),
    color: theme.colors.status.info,
    bgColor: theme.colors.status.info + '20'
  },
  work_instruction: {
    icon: ClipboardList,
    label: i18n.t('assets:lineGuidesSection.workInstructions'),
    color: theme.colors.status.info,
    bgColor: theme.colors.status.info + '20'
  },
  maintenance: {
    icon: Wrench,
    label: i18n.t('assets:lineGuidesSection.maintenance'),
    color: theme.colors.status.success,
    bgColor: theme.colors.status.success + '20'
  },
  manual: {
    icon: BookOpen,
    label: i18n.t('assets:lineGuidesSection.guides'),
    color: '#8b5cf6',
    bgColor: '#8b5cf620'
  },
  safety: {
    icon: AlertTriangle,
    label: i18n.t('assets:lineGuidesSection.safety'),
    color: theme.colors.status.error,
    bgColor: theme.colors.status.error + '20'
  },
  reference: {
    icon: BookMarked,
    label: i18n.t('assets:lineGuidesSection.reference'),
    color: theme.colors.neutral.text.secondary,
    bgColor: theme.colors.neutral.background.dark
  }
});

// Display order for category groups
const CATEGORY_ORDER = [
  'troubleshooting', 'sop', 'work_instruction', 'maintenance',
  'manual', 'safety', 'reference',
  'specification', 'pfmea', 'layout', 'policy', 'training', 'other'
];

// ==================== STYLED COMPONENTS ====================

const SectionContainer = styled.div`
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  overflow: hidden;
`;

const SectionHeader = styled.button`
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  background: ${({ theme, $isOpen }) =>
    $isOpen ? theme.colors.primary.main + '08' : theme.colors.neutral.background.light};
  border: none;
  cursor: pointer;
  transition: background ${({ theme }) => theme.transitions.base};

  &:hover {
    background: ${({ theme }) => theme.colors.primary.main}10;
  }
`;

const HeaderLeft = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const HeaderIcon = styled.div`
  width: 24px;
  height: 24px;
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  background: ${({ theme }) => theme.colors.primary.main}15;
  color: ${({ theme }) => theme.colors.primary.text};
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
`;

const HeaderTitle = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  white-space: nowrap;
`;

const HeaderRight = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const ArticleCount = styled(Badge)`
  font-size: ${({ theme }) => theme.typography.fontSizes.xs};
  padding: ${({ theme }) => `${theme.spacing[1]} ${theme.spacing[2]}`};
`;

const ChevronIcon = styled.div`
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  transition: transform ${({ theme }) => theme.transitions.base};
  transform: ${({ $isOpen }) => $isOpen ? 'rotate(180deg)' : 'rotate(0)'};
`;

const SectionContent = styled.div`
  display: ${({ $isOpen }) => $isOpen ? 'block' : 'none'};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

const SearchContainer = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  background: ${({ theme }) => theme.colors.neutral.background.main};
`;

const SearchInputWrapper = styled.div`
  position: relative;
`;

const SearchInput = styled.input`
  width: 100%;
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]} ${theme.spacing[2]} ${theme.spacing[8]}`};
  border: 1px solid ${({ theme }) => theme.colors.neutral.border.main};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};

  &:focus {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary.main};
    box-shadow: 0 0 0 2px ${({ theme }) => theme.colors.primary.main}20;
  }

  &::placeholder {
    color: ${({ theme }) => theme.colors.neutral.text.hint};
  }
`;

const SearchIconWrapper = styled(Search)`
  position: absolute;
  left: ${({ theme }) => theme.spacing[2]};
  top: 50%;
  transform: translateY(-50%);
  color: ${({ theme }) => theme.colors.neutral.text.hint};
  width: 16px;
  height: 16px;
`;

const ArticleTypeGroup = styled.div`
  padding: ${({ theme }) => theme.spacing[3]};

  &:not(:last-child) {
    border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  }
`;

const TypeHeader = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  margin-bottom: ${({ theme }) => theme.spacing[2]};
`;

const TypeIcon = styled.div`
  width: 24px;
  height: 24px;
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  background: ${({ $bgColor, theme }) => $bgColor || theme.colors.neutral.background.dark};
  color: ${({ $color, theme }) => $color || theme.colors.neutral.text.secondary};
  display: flex;
  align-items: center;
  justify-content: center;
`;

const TypeLabel = styled.span`
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
`;

const ArticleList = styled.ul`
  list-style: none;
  padding: 0;
  margin: 0;
`;

const ArticleItem = styled.li`
  margin-bottom: ${({ theme }) => theme.spacing[1]};
`;

const ArticleLink = styled.a`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[2]}`};
  border-radius: ${({ theme }) => theme.borderRadius.sm};
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  text-decoration: none;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  transition: all ${({ theme }) => theme.transitions.base};
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => theme.colors.neutral.background.main};
    color: ${({ theme }) => theme.colors.primary.text};
  }

  svg {
    flex-shrink: 0;
  }
`;

const ArticleTitle = styled.span`
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const LoadingContainer = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  padding: ${({ theme }) => theme.spacing[4]};
  gap: ${({ theme }) => theme.spacing[2]};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
`;

const EmptyContainer = styled.div`
  padding: ${({ theme }) => theme.spacing[4]};
`;

// ==================== COMPONENT ====================

function LineGuidesSection({ lineId, lineName }) {
  const { t } = useTranslation('assets');
  const terms = usePlantTerms();
  const theme = useTheme();
  const categoryConfig = getCategoryConfig(theme);

  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [documents, setDocuments] = useState([]);
  const [groupedDocs, setGroupedDocs] = useState({});
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState(null);
  const [error, setError] = useState(null);
  const [viewingDoc, setViewingDoc] = useState(null);

  // Fetch documents when section is opened
  useEffect(() => {
    if (isOpen && lineId && documents.length === 0 && !loading) {
      fetchDocuments();
    }
  }, [isOpen, lineId]); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchDocuments = async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await api.documents.getForLine(lineId);
      const data = unwrapResponse(response);
      setDocuments(data.documents || []);
      setGroupedDocs(data.grouped || {});
    } catch (err) {
      console.error('Failed to fetch machine documents:', err);
      setError(errorMessage(err, 'assets:lineGuidesSection.failedToLoadDocuments'));
    } finally {
      setLoading(false);
    }
  };

  // Debounced search
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults(null);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const response = await api.documents.searchForLine(lineId, searchQuery);
        const data = unwrapResponse(response);
        setSearchResults(data.documents || []);
      } catch (err) {
        console.error('Search error:', err);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery, lineId]);

  const handleDocClick = useCallback((doc) => {
    if (doc.contentType === 'authored') {
      setViewingDoc(doc);
    } else if (doc.file?.url) {
      window.open(doc.file.url, '_blank');
    }
  }, []);

  const toggleSection = () => {
    setIsOpen(!isOpen);
  };

  const totalCount = documents.length;
  const displayDocs = searchResults !== null ? searchResults : documents;

  // Group search results by category
  const displayGrouped = searchResults !== null
    ? searchResults.reduce((acc, doc) => {
        const cat = doc.category || 'other';
        if (!acc[cat]) acc[cat] = [];
        acc[cat].push(doc);
        return acc;
      }, {})
    : groupedDocs;

  const renderDocGroup = (category, docsList) => {
    const config = categoryConfig[category] || {
      icon: FileText,
      label: category.charAt(0).toUpperCase() + category.slice(1).replace(/_/g, ' '),
      color: theme.colors.neutral.text.secondary,
      bgColor: theme.colors.neutral.background.dark
    };
    const Icon = config.icon;

    return (
      <ArticleTypeGroup key={category}>
        <TypeHeader>
          <TypeIcon $color={config.color} $bgColor={config.bgColor}>
            <Icon size={14} />
          </TypeIcon>
          <TypeLabel>{config.label}</TypeLabel>
          <Badge $variant="neutral">{docsList.length}</Badge>
        </TypeHeader>
        <ArticleList>
          {docsList.map((doc) => (
            <ArticleItem key={doc._id}>
              <ArticleLink onClick={() => handleDocClick(doc)}>
                {doc.contentType === 'authored' ? <BookOpen size={14} /> : <FileText size={14} />}
                <ArticleTitle>{doc.title}</ArticleTitle>
                <Eye size={12} style={{ opacity: 0.5 }} />
              </ArticleLink>
            </ArticleItem>
          ))}
        </ArticleList>
      </ArticleTypeGroup>
    );
  };

  return (
    <SectionContainer>
      <SectionHeader
        {...pressable(toggleSection)}
        $isOpen={isOpen}
        aria-expanded={isOpen}
        aria-controls="line-guides-content"
      >
        <HeaderLeft>
          <HeaderIcon>
            <BookOpen size={18} />
          </HeaderIcon>
          <HeaderTitle>{t('lineGuidesSection.docs', { line: terms.line })}</HeaderTitle>
        </HeaderLeft>
        <HeaderRight>
          {totalCount > 0 && (
            <ArticleCount $variant="info">
              {t('lineGuidesSection.docCount', { count: totalCount })}
            </ArticleCount>
          )}
          <ChevronIcon $isOpen={isOpen}>
            <ChevronDown size={20} />
          </ChevronIcon>
        </HeaderRight>
      </SectionHeader>

      <SectionContent id="line-guides-content" $isOpen={isOpen}>
        {loading ? (
          <LoadingContainer>
            <InlineSpinner $size={20} />
            {t('lineGuidesSection.loadingDocuments')}
          </LoadingContainer>
        ) : error ? (
          <EmptyContainer>
            <EmptyState
              icon={AlertTriangle}
              title={t('lineGuidesSection.error')}
              message={error}
            />
          </EmptyContainer>
        ) : totalCount === 0 ? (
          <EmptyContainer>
            <EmptyState
              icon={BookOpen}
              title={t('lineGuidesSection.noDocumentsAvailable')}
              message={lineName ? t('lineGuidesSection.noDocsFor', { name: lineName }) : t('lineGuidesSection.noDocsForThis', { line: terms.lower.line })}
            />
          </EmptyContainer>
        ) : (
          <>
            {/* Search */}
            <SearchContainer>
              <SearchInputWrapper>
                <SearchIconWrapper />
                <SearchInput
                  type="text"
                  aria-label={t('lineGuidesSection.searchDocuments')}
                  placeholder={t('lineGuidesSection.searchDocuments')}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </SearchInputWrapper>
            </SearchContainer>

            {/* Document Groups */}
            {searchQuery && displayDocs.length === 0 ? (
              <EmptyContainer>
                <SecondaryText style={{ textAlign: 'center' }}>
                  {t('lineGuidesSection.noDocumentsFoundMatching', { searchQuery })}
                </SecondaryText>
              </EmptyContainer>
            ) : (
              CATEGORY_ORDER
                .filter(cat => displayGrouped[cat]?.length > 0)
                .map(cat => renderDocGroup(cat, displayGrouped[cat]))
            )}
          </>
        )}
      </SectionContent>

      {/* Authored Document Viewer */}
      <AuthoredDocumentViewer
        isOpen={!!viewingDoc}
        onClose={() => setViewingDoc(null)}
        document={viewingDoc}
      />
    </SectionContainer>
  );
}

LineGuidesSection.propTypes = {
  lineId: PropTypes.string.isRequired,
  lineName: PropTypes.string
};

export default LineGuidesSection;
