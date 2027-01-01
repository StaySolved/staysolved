// client/src/components/app/Help/HelpManagement.js
// Admin interface for managing app help articles

import React, { useState, useEffect, useCallback } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useConfirm } from '../common/Modal/ConfirmProvider';
import { Plus, Edit, Trash2, Eye, EyeOff, Book, RotateCcw } from 'lucide-react';
import { api, ApiError } from '../../../utils/apiClient';
import {
  PageContainer,
  Content,
  DashboardContainer,
  DashboardSection,
  LoadingContainer,
  SectionHeader,
  DashboardSectionTitle,
  Button,
  Input,
  Select,
  Badge,
  FlexBetween,
  Table,
  Th,
  Td,
  SecondaryText,
  EmptyState,
  ListItemCard,
  IconActionButton,
  useNotifications
} from '../common';
import HelpArticleForm from './HelpArticleForm';
import { HELP_CATEGORIES as CATEGORIES } from '../../../constants/help';
import { errorMessage } from '../../../i18n/errors';
import i18n from '../../../i18n';

// ==================== STYLED COMPONENTS ====================

const HeaderContainer = styled(FlexBetween)`
  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: column;
    align-items: stretch;
    gap: ${({ theme }) => theme.spacing[3]};
  }
`;

const HeaderLeft = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
`;

const FilterBar = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[3]};
  margin-bottom: ${({ theme }) => theme.spacing[4]};
  flex-wrap: wrap;
  align-items: center;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    flex-direction: column;
    gap: ${({ theme }) => theme.spacing[2]};
    margin-bottom: ${({ theme }) => theme.spacing[3]};
  }
`;

const FilterInput = styled(Input)`
  max-width: 300px;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    max-width: 100%;
    width: 100%;
  }
`;

const FilterSelect = styled(Select)`
  width: fit-content;
  min-width: 130px;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: 100%;
  }
`;

const ArticleTitle = styled.div`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  margin-bottom: ${({ theme }) => theme.spacing[1]};
`;

const ActionButtons = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[1]};
`;

const MobileArticleList = styled.div`
  display: none;

  @media (max-width: ${({ theme }) => theme.breakpoints.md}) {
    display: flex;
    flex-direction: column;
    gap: ${({ theme }) => theme.spacing[2]};
  }
`;

const MobileArticleCard = styled(ListItemCard)`
  padding: ${({ theme }) => theme.spacing[3]};
`;

const MobileCardHeader = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: ${({ theme }) => theme.spacing[2]};
`;

const MobileCardTitle = styled.div`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  margin-bottom: ${({ theme }) => theme.spacing[1]};
`;

const MobileCardMeta = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[2]};
  align-items: center;
  margin-bottom: ${({ theme }) => theme.spacing[2]};
`;

const MobileCardActions = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing[2]};
  padding-top: ${({ theme }) => theme.spacing[2]};
  border-top: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
`;

const StatusBadges = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing[1]};
`;

const DesktopTable = styled(Table)`
  @media (max-width: ${({ theme }) => theme.breakpoints.md}) {
    display: none;
  }
`;

// ==================== COMPONENT ====================

function HelpManagement() {
  const { t } = useTranslation('help');
  const confirm = useConfirm();
  const { showNotification } = useNotifications();
  const [articles, setArticles] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [publishedFilter, setPublishedFilter] = useState('');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingArticle, setEditingArticle] = useState(null);

  // Fetch roles
  useEffect(() => {
    const fetchRoles = async () => {
      try {
        const rolesRes = await api.rbac.roles.getAll();
        setRoles(rolesRes.data?.roles || rolesRes.roles || []);
      } catch (err) {
        console.error('Failed to fetch roles:', err);
      }
    };
    fetchRoles();
  }, []);

  // Fetch articles (app_help only)
  const fetchArticles = useCallback(async () => {
    try {
      setLoading(true);
      const params = { context: 'app_help' };
      if (categoryFilter) params.category = categoryFilter;
      if (publishedFilter !== '') params.published = publishedFilter === 'true';

      const response = await api.help.admin.getAll(params);
      setArticles(response.data.articles || []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('helpManagement.failedToLoadArticles'));
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, publishedFilter, t]);

  useEffect(() => {
    fetchArticles();
  }, [fetchArticles]);

  // Filter articles by search
  const filteredArticles = articles.filter(article => {
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      const matchesSearch = (
        article.title.toLowerCase().includes(query) ||
        article.slug.toLowerCase().includes(query) ||
        article.tags?.some(tag => tag.toLowerCase().includes(query))
      );
      if (!matchesSearch) return false;
    }
    return true;
  });

  const openModal = (article = null) => {
    setEditingArticle(article);
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingArticle(null);
  };

  const handleSaveSuccess = () => {
    closeModal();
    fetchArticles();
  };

  const togglePublish = async (article) => {
    try {
      await api.help.admin.update(article._id, {
        title: article.title,
        category: article.category,
        overview: article.overview,
        isPublished: !article.isPublished
      });
      fetchArticles();
    } catch (err) {
      console.error('Failed to toggle publish status:', err);
    }
  };

  const handleDelete = async (article) => {
    if (!(await confirm({ message: t('helpManagement.areYouSureYouWant', { title: article.title }), confirmText: t('common:actions.delete') }))) {
      return;
    }

    try {
      await api.help.admin.delete(article._id);
      fetchArticles();
    } catch (err) {
      console.error('Failed to delete article:', err);
    }
  };

  // An article that came with the app, changed here: the app's own words again
  const handleReset = async (article) => {
    const confirmed = await confirm({
      title: t('helpManagement.useAppVersion'),
      message: t('helpManagement.useAppVersionQuestion'),
      itemName: article.title,
      warningMessage: t('helpManagement.useAppVersionWarning'),
      confirmText: t('helpManagement.useAppVersion')
    });
    if (!confirmed) return;
    try {
      await api.help.admin.reset(article._id);
      showNotification({ type: 'success', message: t('helpManagement.appVersionBack') });
      fetchArticles();
    } catch (err) {
      showNotification({ type: 'error', message: errorMessage(err, 'help:helpManagement.resetFailed') });
    }
  };

  // Where an article came from, beside its status
  const originBadge = article => article.builtIn && (
    <Badge $variant={article.changedByPlant ? 'warning' : 'info'}>
      {article.changedByPlant ? t('helpManagement.changedHere') : t('helpManagement.comesWithApp')}
    </Badge>
  );

  // The same actions on a table row and on a phone card. An article that came with the
  // app can be hidden or changed, not deleted: the app would bring it back.
  const actionsFor = (article, size) => (
    <>
      <IconActionButton
        onClick={() => togglePublish(article)}
        title={article.isPublished ? t('helpManagement.unpublish') : t('helpManagement.publish')}
      >
        {article.isPublished ? <EyeOff size={size} /> : <Eye size={size} />}
      </IconActionButton>
      <IconActionButton onClick={() => openModal(article)} title={t('helpManagement.editArticle')}>
        <Edit size={size} />
      </IconActionButton>
      {article.builtIn && article.changedByPlant && (
        <IconActionButton onClick={() => handleReset(article)} title={t('helpManagement.useAppVersion')}>
          <RotateCcw size={size} />
        </IconActionButton>
      )}
      {!article.builtIn && (
        <IconActionButton $variant="danger" onClick={() => handleDelete(article)} title={t('helpManagement.deleteArticle')}>
          <Trash2 size={size} />
        </IconActionButton>
      )}
    </>
  );

  const formatDate = (dateStr) => {
    return new Date(dateStr).toLocaleDateString(i18n.language);
  };

  if (loading && articles.length === 0) {
    return (
      <PageContainer>
        <Content>
          <LoadingContainer>{t('helpManagement.loadingHelpArticles')}</LoadingContainer>
        </Content>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <Content>
        <DashboardContainer>
          <DashboardSection>
            <HeaderContainer $marginBottom={4}>
              <HeaderLeft>
                <SectionHeader>
                  <Book size={20} />
                  <DashboardSectionTitle as="h1">{t('helpManagement.helpArticleManagement')}</DashboardSectionTitle>
                </SectionHeader>
              </HeaderLeft>
              <Button $variant="primary" onClick={() => openModal()}>
                <Plus size={16} />
                {t('helpManagement.newArticle')}
              </Button>
            </HeaderContainer>

            <FilterBar>
              <FilterInput
                type="text"
                aria-label={t('helpManagement.searchArticles')}
                placeholder={t('helpManagement.searchArticles')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />

              <FilterSelect
                aria-label={t('helpManagement.category')}
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                <option value="">{t('helpManagement.allCategories')}</option>
                {CATEGORIES.map(cat => (
                  <option key={cat} value={cat}>{t(`help:categories.${cat}`, { defaultValue: cat })}</option>
                ))}
              </FilterSelect>

              <FilterSelect
                aria-label={t('helpManagement.status')}
                value={publishedFilter}
                onChange={(e) => setPublishedFilter(e.target.value)}
              >
                <option value="">{t('helpManagement.allStatus')}</option>
                <option value="true">{t('helpManagement.published')}</option>
                <option value="false">{t('helpManagement.draft')}</option>
              </FilterSelect>
            </FilterBar>

            {error && (
              <EmptyState
                icon={Book}
                title={t('helpManagement.error')}
                message={error}
              />
            )}

            {!error && filteredArticles.length === 0 ? (
              <EmptyState
                icon={Book}
                title={t('helpManagement.noHelpArticlesFound')}
                message={t('helpManagement.createYourFirstArticleTo')}
              >
                <Button $variant="primary" onClick={() => openModal()} style={{ marginTop: '16px' }}>
                  {t('helpManagement.createFirstArticle')}
                </Button>
              </EmptyState>
            ) : (
              <>
                {/* Desktop Table View */}
                <DesktopTable>
                  <thead>
                    <tr>
                      <Th>{t('helpManagement.title')}</Th>
                      <Th>{t('helpManagement.category')}</Th>
                      <Th>{t('helpManagement.status')}</Th>
                      <Th>{t('helpManagement.updated')}</Th>
                      <Th>{t('helpManagement.actions')}</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredArticles.map(article => (
                      <tr key={article._id}>
                        <Td>
                          <ArticleTitle>{article.title}</ArticleTitle>
                          <SecondaryText $size="xs">{t('helpManagement.help', { slug: article.slug })}</SecondaryText>
                        </Td>
                        <Td>{t(`help:categories.${article.category}`, { defaultValue: article.category })}</Td>
                        <Td>
                          <StatusBadges>
                            <Badge $variant={article.isPublished ? 'success' : 'warning'}>
                              {article.isPublished ? t('helpManagement.published') : t('helpManagement.draft')}
                            </Badge>
                            {originBadge(article)}
                          </StatusBadges>
                        </Td>
                        <Td>
                          <SecondaryText $size="sm">
                            {formatDate(article.updatedAt || article.createdAt)}
                          </SecondaryText>
                        </Td>
                        <Td>
                          <ActionButtons>
                            {actionsFor(article, 16)}
                          </ActionButtons>
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </DesktopTable>

                {/* Mobile Card View */}
                <MobileArticleList>
                  {filteredArticles.map(article => (
                    <MobileArticleCard key={article._id}>
                      <MobileCardHeader>
                        <div>
                          <MobileCardTitle>{article.title}</MobileCardTitle>
                          <SecondaryText $size="xs">{t('helpManagement.help', { slug: article.slug })}</SecondaryText>
                        </div>
                      </MobileCardHeader>

                      <MobileCardMeta>
                        <Badge $variant={article.isPublished ? 'success' : 'warning'}>
                          {article.isPublished ? t('helpManagement.published') : t('helpManagement.draft')}
                        </Badge>
                        {originBadge(article)}
                        <SecondaryText $size="xs">{t(`help:categories.${article.category}`, { defaultValue: article.category })}</SecondaryText>
                        <SecondaryText $size="xs">
                          {formatDate(article.updatedAt || article.createdAt)}
                        </SecondaryText>
                      </MobileCardMeta>

                      <MobileCardActions>
                        {actionsFor(article, 15)}
                      </MobileCardActions>
                    </MobileArticleCard>
                  ))}
                </MobileArticleList>
              </>
            )}
          </DashboardSection>
        </DashboardContainer>
      </Content>

      {/* Article Form Modal */}
      {modalOpen && (
        <HelpArticleForm
          article={editingArticle}
          onClose={closeModal}
          onSuccess={handleSaveSuccess}
          categories={CATEGORIES}
          roles={roles}
        />
      )}
    </PageContainer>
  );
}

export default HelpManagement;
