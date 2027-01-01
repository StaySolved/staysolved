// client/src/hooks/useKaizenForm.js
// Custom hook for Kaizen form management

import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { api } from '../utils/apiClient';
import validationRules from '../utils/validationRules';
import { hasPermission } from '../utils/permissions';
import i18n from '../i18n';

// ============= CONSTANTS =============
const getInitialFormState = () => ({
  title: '',
  description: '',
  impactArea: '',
  expectedOutcome: '',
  priorityLevel: 'medium'
});

// ============= HOOK =============
export function useKaizenForm(user = null) {
  const { t } = useTranslation('improve');
  const navigate = useNavigate();

  // ============= STATE =============
  const [formData, setFormData] = useState(getInitialFormState());
  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState('');

  // ============= FIELD UPDATE =============
  const updateField = useCallback((field, value) => {
    setFormData(prev => ({
      ...prev,
      [field]: value
    }));

    // Clear error when field is updated
    if (errors[field]) {
      setErrors(prev => {
        const newErrors = { ...prev };
        delete newErrors[field];
        return newErrors;
      });
    }
  }, [errors]);

  // ============= VALIDATION =============
  const validateForm = useCallback(() => {
    const titleError = validationRules.title(formData.title);
    if (titleError) return { title: titleError };

    const descriptionError = validationRules.description(formData.description);
    if (descriptionError) return { description: descriptionError };

    const impactAreaError = validationRules.impactArea(formData.impactArea);
    if (impactAreaError) return { impactArea: impactAreaError };

    if (formData.expectedOutcome.trim()) {
      const outcomeError = validationRules.description(formData.expectedOutcome);
      if (outcomeError) return { expectedOutcome: 'Expected outcome: ' + outcomeError };
    }

    return null;
  }, [formData]);

  const isFormValid = useCallback(() => {
    return formData.title.trim() &&
           formData.description.trim() &&
           formData.impactArea;
  }, [formData]);

  // ============= ACTIONS =============
  const resetForNewSubmission = useCallback(() => {
    setFormData(getInitialFormState());
    setSuccess('');
    setErrors({});
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const goToWebApp = useCallback(() => {
    const canViewKaizen = user && hasPermission(user, 'VIEW_KAIZEN');
    if (canViewKaizen) {
      navigate('/kaizen');
    } else {
      navigate('/dashboard');
    }
  }, [user, navigate]);

  const closeWindow = useCallback(() => {
    if (window.history.length > 1) {
      window.history.back();
    } else {
      window.close();
    }
  }, []);

  // ============= FORM SUBMISSION =============
  const handleSubmit = useCallback(async (e) => {
    if (e) e.preventDefault();

    setIsSubmitting(true);
    setErrors({});
    setSuccess('');

    try {
      // Validate form data
      const validationErrors = validateForm();
      if (validationErrors) {
        setErrors(validationErrors);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        setIsSubmitting(false);
        return;
      }

      // Submit to API
      const response = await api.kaizen.create(formData);

      if (response.data) {
        // Clear the form
        setFormData(getInitialFormState());

        // Set success message
        setSuccess(t('useKaizenForm.yourKaizenSuggestionHasBeen'));
      } else {
        throw new Error('Invalid response structure from server');
      }

    } catch (error) {
      console.error('Kaizen submission error:', error);

      // Handle server validation errors
      if (error.response?.data?.errors && Array.isArray(error.response.data.errors)) {
        const errorMessages = error.response.data.errors.join(', ');
        setErrors({ _error: errorMessages });
      } else if (error.response?.data?.message) {
        setErrors({ _error: error.response.data.message });
      } else {
        setErrors({ _error: error.message || i18n.t('improve:useKaizenForm.submitFailed') });
      }
    } finally {
      setIsSubmitting(false);
    }
  }, [formData, validateForm, t]);

  // ============= RETURN =============
  return {
    // Form state
    formData,
    errors,
    isSubmitting,
    success,

    // Field updates
    updateField,

    // Validation
    isFormValid,

    // Actions
    resetForNewSubmission,
    goToWebApp,
    closeWindow,

    // Submit
    handleSubmit
  };
}
