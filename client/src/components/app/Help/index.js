// client/src/components/app/Help/index.js
// Help Center - Main page with search and category navigation

import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import PropTypes from 'prop-types';
import { Book, Compass, FileText, HelpCircle, Plus } from 'lucide-react';
import { hasPermission } from '../../../utils/permissions';
import { api, ApiError } from '../../../utils/apiClient';
import {
  PageContainer,
  Content,
  DashboardContainer,
  DashboardSection,
  LoadingContainer,
  ContentGrid,
  Badge,
  // Shared search component
  SearchBox,
  // Shared empty state
  EmptyState,
  Button,
  // Shared card components
  CardHeader,
  CardTitle,
  CardSubtitle
} from '../common';
import { APP_NAME } from '../../../constants/app';
import { articleIn } from '../../../i18n/names';
import { startAppTour } from '../../../utils/appTour';
import { useLanguage, usePlantSettings } from '../../../hooks';

// ==================== STYLED COMPONENTS (Truly page-specific only) ====================

/**
 * HelpHeader - Hero section with gradient background
 * This is unique to Help Center - a branded header with search
 */
const HelpHeader = styled.div`
  text-align: center;
  padding: ${({ theme }) => `${theme.spacing[6]} ${theme.spacing[4]}`};
  background: linear-gradient(135deg, ${({ theme }) => theme.colors.primary.main} 0%, ${({ theme }) => theme.colors.primary.dark} 100%);
  color: ${({ theme }) => theme.colors.neutral.white};
  border-radius: ${({ theme }) => theme.borderRadius.lg};
  margin-bottom: ${({ theme }) => theme.spacing[4]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => `${theme.spacing[4]} ${theme.spacing[3]}`};
    margin-bottom: ${({ theme }) => theme.spacing[3]};
    border-radius: ${({ theme }) => theme.borderRadius.base};
  }
`;

const HelpTitle = styled.h1`
  font-size: ${({ theme }) => theme.typography.fontSizes['2xl']};
  font-weight: ${({ theme }) => theme.typography.fontWeights.bold};
  margin: 0 0 ${({ theme }) => theme.spacing[2]} 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing[2]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.xl};
    
    svg {
      width: 24px;
      height: 24px;
    }
  }
`;

const HelpSubtitle = styled.p`
  font-size: ${({ theme }) => theme.typography.fontSizes.base};
  opacity: 0.9;
  margin: 0 0 ${({ theme }) => theme.spacing[4]} 0;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.sm};
    margin-bottom: ${({ theme }) => theme.spacing[3]};
  }
`;

/**
 * SearchWrapper - Contains search box and results dropdown
 * Positioned for dropdown overlay
 */
const SearchWrapper = styled.div`
  max-width: 500px;
  margin: 0 auto;
  position: relative;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    max-width: 100%;
  }
`;

/**
 * TakeTour - starts the first-use tour again (components/app/Tour/AppTour.js); on the
 * header's own colours, so it reads the same in the light and the dark theme
 */
const TakeTour = styled.button`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  min-height: 44px;
  margin-top: ${({ theme }) => theme.spacing[4]};
  padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[4]}`};
  border: 1px solid currentColor;
  border-radius: ${({ theme }) => theme.borderRadius.full};
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  cursor: pointer;

  &:hover, &:active {
    background: ${({ theme }) => theme.colors.neutral.white};
    color: ${({ theme }) => theme.colors.primary.main};
  }

  &:focus-visible {
    outline: 3px solid ${({ theme }) => theme.colors.secondary.main};
    outline-offset: 2px;
  }
`;

/**
 * HelpSearchBox - Styled SearchBox for the hero header
 * White background on gradient, rounded pill shape
 */
const HelpSearchBox = styled(SearchBox)`
  margin-bottom: 0;
  
  input {
    border-radius: ${({ theme }) => theme.borderRadius.full};
    border: none;
    box-shadow: ${({ theme }) => theme.shadows.md};
    
    &:focus {
      box-shadow: ${({ theme }) => theme.shadows.lg};
    }
  }
`;

/**
 * SearchResults - Dropdown for search results
 */
const SearchResults = styled.div`
  position: absolute;
  top: 100%;
  left: 0;
  right: 0;
  background: ${({ theme }) => theme.colors.neutral.background.light};
  border-radius: ${({ theme }) => theme.borderRadius.base};
  box-shadow: ${({ theme }) => theme.shadows.lg};
  margin-top: ${({ theme }) => theme.spacing[2]};
  max-height: 300px;
  overflow-y: auto;
  z-index: 100;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    max-height: 250px;
  }
`;

const SearchResultItem = styled(Link)`
  display: block;
  padding: ${({ theme }) => `${theme.spacing[3]} ${theme.spacing[4]}`};
  text-decoration: none;
  color: ${({ theme }) => theme.colors.neutral.text.primary};
  border-bottom: 1px solid ${({ theme }) => theme.colors.neutral.border.light};
  
  &:last-child {
    border-bottom: none;
  }
  
  &:hover, &:active {
    background: ${({ theme }) => theme.colors.neutral.background.main};
  }

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => `${theme.spacing[2]} ${theme.spacing[3]}`};
  }
`;

const SearchResultTitle = styled.div`
  font-weight: ${({ theme }) => theme.typography.fontWeights.medium};
  margin-bottom: ${({ theme }) => theme.spacing[1]};

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  }
`;

/**
 * CategoryCard - Extends DashboardSection with hover effects
 */
const CategoryCard = styled(DashboardSection)`
  transition: all ${({ theme }) => theme.transitions.base};
  
  &:hover {
    border-color: ${({ theme }) => theme.colors.primary.main};
    box-shadow: ${({ theme }) => theme.shadows.md};
  }

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    padding: ${({ theme }) => theme.spacing[3]};
  }
`;

/**
 * CategoryIconWrapper - Icon container with background
 * Uses shared pattern for icon wrappers
 */
const CategoryIconWrapper = styled.div`
  width: 40px;
  height: 40px;
  border-radius: ${({ theme }) => theme.borderRadius.base};
  background: ${({ theme }) => theme.colors.primary.main}10;
  color: ${({ theme }) => theme.colors.primary.text};
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;

  @media (max-width: ${({ theme }) => theme.breakpoints.sm}) {
    width: 36px;
    height: 36px;
    
    svg {
      width: 18px;
      height: 18px;
    }
  }
`;

/**
 * ArticleList - Simple list container
 */
const ArticleList = styled.ul`
  list-style: none;
  padding: 0;
  margin: 0;
`;

const ArticleItem = styled.li`
  margin-bottom: ${({ theme }) => theme.spacing[1]};
`;

const ArticleLink = styled(Link)`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing[2]};
  padding: ${({ theme }) => `${theme.spacing[2]} 0`};
  color: ${({ theme }) => theme.colors.neutral.text.secondary};
  text-decoration: none;
  font-size: ${({ theme }) => theme.typography.fontSizes.sm};
  transition: color ${({ theme }) => theme.transitions.base};
  
  &:hover, &:active {
    color: ${({ theme }) => theme.colors.primary.text};
  }

  svg {
    flex-shrink: 0;
  }
`;

// ==================== COMPONENT ====================

function HelpCenter({ user = null }) {
  const { t } = useTranslation('help');
  const { language } = useLanguage();
  const { demoMode } = usePlantSettings();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Fetch categories on mount
  useEffect(() => {
    const fetchCategories = async () => {
      try {
        setLoading(true);
        const response = await api.help.getCategories();
        setCategories(response.data.categories || []);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : t('help.failedToLoadHelpArticles'));
      } finally {
        setLoading(false);
      }
    };
    fetchCategories();
  }, [t]);

  // Debounced search
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const response = await api.help.search(searchQuery, 8);
        setSearchResults(response.data.articles || []);
      } catch (err) {
        console.error('Search error:', err);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleSearchResultClick = useCallback(() => {
    setSearchQuery('');
    setSearchResults([]);
  }, []);

  if (loading) {
    return (
      <PageContainer>
        <Content>
          <LoadingContainer>{t('help.loadingHelpCenter')}</LoadingContainer>
        </Content>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <Content>
        <DashboardContainer>
          {/* Header with Search */}
          <HelpHeader>
            <HelpTitle>
              <Book size={32} />
              {t('help.helpCenter')}
            </HelpTitle>
            <HelpSubtitle>
              {t('help.findGuidesAndTutorialsFor', { aPP_NAME: APP_NAME })}
            </HelpSubtitle>
            
            <SearchWrapper data-tour="help-search">
              <HelpSearchBox
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('help.searchForHelpArticles')}
                maxWidth="100%"
                margin={0}
              />
              
              {searchResults.length > 0 && (
                <SearchResults>
                  {searchResults.map((article) => (
                    <SearchResultItem
                      key={article.slug}
                      to={`/help/${article.slug}`}
                      onClick={handleSearchResultClick}
                    >
                      <SearchResultTitle>{articleIn(article, language).title}</SearchResultTitle>
                      <Badge $variant="info">{t(`help:categories.${article.category}`, { defaultValue: article.category })}</Badge>
                    </SearchResultItem>
                  ))}
                </SearchResults>
              )}
            </SearchWrapper>

            {/* The demo has its own tour (Demo/DemoTour.js) */}
            {!demoMode && (
              <TakeTour type="button" onClick={startAppTour}>
                <Compass size={16} aria-hidden="true" /> {t('nav:tour.take')}
              </TakeTour>
            )}
          </HelpHeader>

          {/* Error State */}
          {error && (
            <DashboardSection>
              <EmptyState
                icon={HelpCircle}
                title={t('help.error')}
                message={error}
              />
            </DashboardSection>
          )}

          {/* Categories */}
          {!error && categories.length === 0 ? (
            <DashboardSection>
              <EmptyState
                icon={HelpCircle}
                title={t('help.noHelpArticlesAvailableYet')}
                message={hasPermission(user, 'MANAGE_HELP_ARTICLES')
                  ? t('help.writeGuidesForYourPlant')
                  : t('help.askAnAdministratorToAdd')}
              >
                {hasPermission(user, 'MANAGE_HELP_ARTICLES') && (
                  <Button as={Link} to="/admin/help" $variant="primary">
                    <Plus size={16} /> {t('help.writeTheFirstArticle')}
                  </Button>
                )}
              </EmptyState>
            </DashboardSection>
          ) : (
            <ContentGrid $columns={3}>
              {categories.map((category) => (
                <CategoryCard key={category._id}>
                  <CardHeader style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <CategoryIconWrapper>
                      <Book size={20} />
                    </CategoryIconWrapper>
                    <div>
                      <CardTitle style={{ margin: 0, fontSize: 'inherit' }}>
                        {t(`help:categories.${category._id}`, { defaultValue: category._id })}
                      </CardTitle>
                      <CardSubtitle>
                        {t('help.articleCount', { count: category.count })}
                      </CardSubtitle>
                    </div>
                  </CardHeader>
                  
                  <ArticleList>
                    {category.articles.map((article) => (
                      <ArticleItem key={article.slug}>
                        <ArticleLink to={`/help/${article.slug}`}>
                          <FileText size={14} />
                          {articleIn(article, language).title}
                        </ArticleLink>
                      </ArticleItem>
                    ))}
                  </ArticleList>
                  
                </CategoryCard>
              ))}
            </ContentGrid>
          )}
        </DashboardContainer>
      </Content>
    </PageContainer>
  );
}

HelpCenter.propTypes = {
  user: PropTypes.object
};

export default HelpCenter;
