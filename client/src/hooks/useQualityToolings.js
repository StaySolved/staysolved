// client/src/hooks/useQualityToolings.js
// The products a quality report names, and the tooling when the line runs one.
// Nothing forces tooling: a line with none offers its own products, and picking a tooling
// only narrows the list to what that tooling makes. Used by the report form.

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../utils/apiClient';
import { usePlantTerms } from '../components/app/context/PlantSettingsContext';

/**
 * Hook for managing quality tooling and products selection
 * 
 * @param {Object} options - Hook options
 * @param {string} options.lineId - Line ID
 * @param {boolean} options.isQualityIssue - Whether the current issue is quality-related
 * @param {string} options.selectedProblem - Currently selected problem name
 * @returns {Object} Toolings data, selection state, and handlers
 */
export function useQualityToolings({
  lineId,
  isQualityIssue = false,
  selectedProblem = ''
}) {
  const { t } = useTranslation('quality');
  const terms = usePlantTerms();

  // State
  const [state, setState] = useState({
    toolings: [],
    // The line's products a report can name, whatever makes them
    lineProducts: [],
    // Every product that runs on the line, the ones still being introduced too: what a run can name
    runProducts: [],
    // Counts up when the line's run changes, so what a report can name is asked for again
    asked: 0,
    toolingsLoading: false,
    selectedTooling: '',
    selectedProducts: [],
    productsWithActiveIssue: [],
    error: null
  });

  // Update state helper
  const updateState = useCallback((updates) => {
    setState(prev => ({ ...prev, ...updates }));
  }, []);

  // ==================== FETCH TOOLING ====================

  // Always fetch toolings when lineId is available (used by both quality and non-quality issues)
  useEffect(() => {
    if (!lineId) {
      updateState({ toolings: [], lineProducts: [], runProducts: [], selectedTooling: '', selectedProducts: [], productsWithActiveIssue: [] });
      return;
    }

    const fetchToolingsWithProducts = async () => {
      updateState({ toolingsLoading: true });

      try {
        const response = await api.quality.getToolingsWithProducts(lineId);
        const runProducts = response.data?.products || response.products || [];
        // A product that is still being introduced is named by a report only while the
        // line's open run is making it (a trial run)
        const reportable = product => !product.beingIntroduced || product.running;
        const toolings = (response.data?.toolings || response.toolings || [])
          .map(tooling => ({ ...tooling, products: (tooling.products || []).filter(reportable) }));

        // Auto-select current tooling if one is installed; asked again, what was picked stays
        const currentTooling = toolings.find(m => m.isCurrent);

        setState(prev => ({
          ...prev,
          toolings,
          lineProducts: runProducts.filter(reportable),
          runProducts,
          toolingsLoading: false,
          selectedTooling: prev.asked > 0 && toolings.some(m => m._id === prev.selectedTooling)
            ? prev.selectedTooling
            : (currentTooling ? currentTooling._id : ''),
          error: null
        }));
      } catch (error) {
        console.error('Failed to fetch tooling with products:', error);
        updateState({
          toolings: [],
          lineProducts: [],
          runProducts: [],
          toolingsLoading: false,
          error: t('useQualityToolings.failedToLoad', { toolings: terms.lower.toolings })
        });
      }
    };

    fetchToolingsWithProducts();
  }, [lineId, updateState, terms, t, state.asked]);

  // What a report can name follows the line's run: asked again when a run starts or ends
  useEffect(() => {
    const again = (event) => {
      if (event.detail?.reason === 'runChanged') setState(prev => ({ ...prev, asked: prev.asked + 1 }));
    };
    window.addEventListener('dashboardRefreshRequested', again);
    return () => window.removeEventListener('dashboardRefreshRequested', again);
  }, []);

  // Clear quality-specific selections when switching away from quality issues
  useEffect(() => {
    if (!isQualityIssue) {
      updateState({ selectedProducts: [], productsWithActiveIssue: [] });
    }
  }, [isQualityIssue, updateState]);

  // ==================== FETCH ACTIVE ISSUES ====================

  // Fetch products that already have an active issue for this problem/tooling combination
  useEffect(() => {
    if (!isQualityIssue || !lineId || !selectedProblem || !state.selectedTooling) {
      updateState({ productsWithActiveIssue: [] });
      return;
    }

    const fetchProductsWithActiveIssue = async () => {
      try {
        const response = await api.quality.getActiveQualityIssues(
          lineId,
          selectedProblem,
          state.selectedTooling
        );
        const data = response.data || response;
        const disabledProducts = data.toolingProductsWithIssues?.[state.selectedTooling] || [];
        
        updateState({ productsWithActiveIssue: disabledProducts });
        
        // Remove any currently selected products that are now disabled
        if (disabledProducts.length > 0) {
          setState(prev => {
            const selectedToolingData = prev.toolings.find(m => m._id === prev.selectedTooling);
            const offered = selectedToolingData?.products || [];
            
            const filteredProducts = prev.selectedProducts.filter(productId => {
              const product = offered.find(p => p._id === productId);
              return product && !disabledProducts.includes(product.productName);
            });
            
            return { ...prev, selectedProducts: filteredProducts };
          });
        }
      } catch (error) {
        console.error('Failed to fetch products with active issues:', error);
        updateState({ productsWithActiveIssue: [] });
      }
    };

    fetchProductsWithActiveIssue();
  }, [isQualityIssue, lineId, selectedProblem, state.selectedTooling, updateState]);

  // ==================== SELECTION HANDLERS ====================

  const selectTooling = useCallback((toolingId) => {
    updateState({
      selectedTooling: toolingId,
      selectedProducts: [] // Reset products when tooling changes
    });
  }, [updateState]);

  const selectProduct = useCallback((productId) => {
    setState(prev => ({
      ...prev,
      selectedProducts: [...prev.selectedProducts, productId]
    }));
  }, []);

  const deselectProduct = useCallback((productId) => {
    setState(prev => ({
      ...prev,
      selectedProducts: prev.selectedProducts.filter(id => id !== productId)
    }));
  }, []);

  const toggleProduct = useCallback((productId) => {
    setState(prev => {
      const isSelected = prev.selectedProducts.includes(productId);
      return {
        ...prev,
        selectedProducts: isSelected
          ? prev.selectedProducts.filter(id => id !== productId)
          : [...prev.selectedProducts, productId]
      };
    });
  }, []);

  const selectAllAvailableProducts = useCallback(() => {
    const selectedToolingData = state.toolings.find(m => m._id === state.selectedTooling);
    const offered = selectedToolingData ? selectedToolingData.products || [] : state.lineProducts;
    const availableProducts = offered.filter(p => !state.productsWithActiveIssue.includes(p.productName));
    
    updateState({
      selectedProducts: availableProducts.map(p => p._id)
    });
  }, [state.toolings, state.lineProducts, state.selectedTooling, state.productsWithActiveIssue, updateState]);

  const deselectAllProducts = useCallback(() => {
    updateState({ selectedProducts: [] });
  }, [updateState]);

  const reset = useCallback(() => {
    updateState({
      selectedTooling: '',
      selectedProducts: [],
      productsWithActiveIssue: []
    });
  }, [updateState]);

  // ==================== COMPUTED VALUES ====================

  // Get current tooling data
  const selectedToolingData = useMemo(() => {
    return state.toolings.find(m => m._id === state.selectedTooling);
  }, [state.toolings, state.selectedTooling]);

  // The products offered: what the picked tooling makes, or, with none picked, everything
  // that runs on the line
  const offeredProducts = useMemo(() => {
    return selectedToolingData ? selectedToolingData.products || [] : state.lineProducts;
  }, [selectedToolingData, state.lineProducts]);

  // Get available (non-disabled) products
  const availableProducts = useMemo(() => {
    return offeredProducts.filter(p => !state.productsWithActiveIssue.includes(p.productName));
  }, [offeredProducts, state.productsWithActiveIssue]);

  // Check if all available products are selected
  const allAvailableSelected = useMemo(() => {
    return availableProducts.length > 0 && 
      availableProducts.every(p => state.selectedProducts.includes(p._id));
  }, [availableProducts, state.selectedProducts]);

  // A quality report names at least one product where there is one to name. A line with no
  // products set up can still report: the report names none.
  const needsAProduct = isQualityIssue && offeredProducts.length > 0 && state.selectedProducts.length === 0;
  const isValid = !needsAProduct;

  // Get validation error message
  const validationError = useMemo(() => {
    return needsAProduct ? t('useQualityToolings.pleaseSelectAtLeastOne', { product: terms.lower.product }) : null;
  }, [needsAProduct, terms, t]);

  // Check if a product is disabled (has active issue)
  const isProductDisabled = useCallback((productName) => {
    return state.productsWithActiveIssue.includes(productName);
  }, [state.productsWithActiveIssue]);

  // Check if a product is selected
  const isProductSelected = useCallback((productId) => {
    return state.selectedProducts.includes(productId);
  }, [state.selectedProducts]);

  return {
    // Data
    toolings: state.toolings,
    // The line's products a report can name
    lineProducts: state.lineProducts,
    // Every product that runs on the line (what a run of it can name)
    runProducts: state.runProducts,
    toolingsLoading: state.toolingsLoading,
    selectedTooling: state.selectedTooling,
    selectedProducts: state.selectedProducts,
    productsWithActiveIssue: state.productsWithActiveIssue,
    error: state.error,
    
    // Computed
    selectedToolingData,
    offeredProducts,
    availableProducts,
    allAvailableSelected,
    isValid,
    validationError,
    
    // Actions
    selectTooling,
    selectProduct,
    deselectProduct,
    toggleProduct,
    selectAllAvailableProducts,
    deselectAllProducts,
    reset,
    
    // Helpers
    isProductDisabled,
    isProductSelected
  };
}

export default useQualityToolings;
