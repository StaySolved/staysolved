// hooks/useIncidentForm.js

import { useState, useCallback, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { api } from '../utils/apiClient';
import { validateIncidentData } from '../utils/safetyValidations';
import { hasPermission } from '../utils/permissions';
import { INCIDENT_CAUSES } from '../components/app/config/safetyConstants';
import { useIncidentTypes } from './useIncidentTypes';
import { errorMessage } from '../i18n/errors';
import i18n from '../i18n';
import { plantToday, plantClockTime } from '../i18n/format';

const getInitialFormState = () => {
  return {
    // Reporter Information
    reporterName: '',
    reporterRelationship: 'other',
    
    // Basic Information
    // The plant's date and clock, wherever the browser is
    dateOccurred: plantToday(),
    timeOccurred: plantClockTime(),
    areaDescription: '',
    // An area or a line of the plant's tree, where it was picked
    area: '',
    location: '',
    description: '',
    immediateActions: '',
    
    // Affected Individual Information
    individualName: '',
    department: '',
    jobTitle: '',
    supervisor: '',
    injuredPersonSameAsReporter: false,
    
    // Incident Types
    incidentTypes: [],
    
    // Type-specific details
    injuryDetails: {
      bodyParts: [],
      injuryTypes: [],
      treatmentProvided: '',
      medicalTreatment: false,
      medicalTreatmentRefused: false,
      injurySide: undefined
    },
    fireDetails: {
      extinguisherUsed: false,
      extinguisherLocation: '',
      materialBurning: '',
      fireSize: 'small',
      fireControlled: true,
      evacuationRequired: false
    },
    damageDetails: {
      equipmentInvolved: '',
      damageExtent: undefined,
      productionImpact: ''
    },
    environmentalDetails: {
      materialInvolved: '',
      quantityEstimate: '',
      containmentActions: '',
      spillContained: true,
      evacuationRequired: false
    },
    securityDetails: {
      incidentType: undefined,
      evacuationRequired: false
    },
    hazardDetails: {
      hazardType: undefined
    },
    
    // Incident causes
    incidentCauses: {
      causes: [],
      exposures: []
    },
    
    // Witnesses
    witnesses: [{ name: '', witnessedDirectly: true }]
  };
};

export function useIncidentForm(user = null) {
  const { t } = useTranslation('safety');
  const navigate = useNavigate();
  const [formData, setFormData] = useState(getInitialFormState());
  // What the picked kinds count as (the plant's list): the form's questions follow it
  const kinds = useIncidentTypes();
  const incidentMeans = useMemo(() => kinds.meanings(formData.incidentTypes), [kinds, formData.incidentTypes]);
  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [photoPreviewUrls, setPhotoPreviewUrls] = useState([]);
  const [success, setSuccess] = useState('');
  const [showAuthorizedOptions, setShowAuthorizedOptions] = useState(false);
  const [showUnauthorizedOptions, setShowUnauthorizedOptions] = useState(false);
  
  // Cleanup photo URLs on unmount
  useEffect(() => {
    return () => {
      photoPreviewUrls.forEach(url => URL.revokeObjectURL(url));
    };
  }, [photoPreviewUrls]);
  
  // Update field value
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
  
  // Update nested field value
  const updateNestedField = useCallback((section, field, value) => {
    setFormData(prev => ({
      ...prev,
      [section]: {
        ...prev[section],
        [field]: value
      }
    }));
    
    const errorKey = `${section}.${field}`;
    if (errors[errorKey]) {
      setErrors(prev => {
        const newErrors = { ...prev };
        delete newErrors[errorKey];
        return newErrors;
      });
    }
  }, [errors]);
  
  // Toggle array field (for checkboxes)
  const toggleArrayField = useCallback((section, field, value) => {
    setFormData(prev => {
      const currentArray = section ? prev[section][field] : prev[field];
      const newArray = currentArray.includes(value)
        ? currentArray.filter(item => item !== value)
        : [...currentArray, value];
      
      if (section) {
        return {
          ...prev,
          [section]: {
            ...prev[section],
            [field]: newArray
          }
        };
      }
      return {
        ...prev,
        [field]: newArray
      };
    });
  }, []);
  
  // Handle incident type changes
  const toggleIncidentType = useCallback((typeId) => {
    setFormData(prev => {
      const newTypes = prev.incidentTypes.includes(typeId)
        ? prev.incidentTypes.filter(id => id !== typeId)
        : [...prev.incidentTypes, typeId];
      
      // Auto-expand affected individual section for injuries
      if (kinds.meansOf(typeId) === 'injury' && !kinds.meanings(prev.incidentTypes).includes('injury')) {
        // If reporter is victim, auto-populate individual fields
        if (prev.reporterRelationship === 'victim') {
          return {
            ...prev,
            incidentTypes: newTypes,
            individualName: prev.reporterName,
            injuredPersonSameAsReporter: true
          };
        }
      }
      
      return { ...prev, incidentTypes: newTypes };
    });
    
    if (errors.incidentTypes) {
      setErrors(prev => {
        const newErrors = { ...prev };
        delete newErrors.incidentTypes;
        return newErrors;
      });
    }
  }, [errors, kinds]);
  
  // Handle reporter relationship change
  const updateReporterRelationship = useCallback((relationship) => {
    setFormData(prev => {
      const updated = { ...prev, reporterRelationship: relationship };
      
      // Auto-populate individual fields if reporter is victim
      if (relationship === 'victim' && prev.reporterName ) {
        updated.individualName = prev.reporterName;
        updated.injuredPersonSameAsReporter = true;
      } else {
        updated.injuredInSameAsReporter = false;
      }
      
      return updated;
    });
  }, []);
  
  // Witness management
  const updateWitness = useCallback((index, field, value) => {
    setFormData(prev => {
      const newWitnesses = [...prev.witnesses];
      newWitnesses[index] = {
        ...newWitnesses[index],
        [field]: value
      };
      return { ...prev, witnesses: newWitnesses };
    });
  }, []);
  
  const addWitness = useCallback(() => {
    setFormData(prev => ({
      ...prev,
      witnesses: [...prev.witnesses, { name: '', witnessedDirectly: true }]
    }));
  }, []);
  
  const removeWitness = useCallback((index) => {
    setFormData(prev => ({
      ...prev,
      witnesses: prev.witnesses.filter((_, i) => i !== index)
    }));
  }, []);
  
  // Photo management
  const addPhotos = useCallback((files) => {
    const newFiles = Array.from(files);
    if (selectedFiles.length + newFiles.length > 5) {
      setErrors(prev => ({ ...prev, photos: i18n.t('safety:useIncidentForm.maxPhotos') }));
      return false;
    }
    
    setSelectedFiles(prev => [...prev, ...newFiles]);
    const newUrls = newFiles.map(file => URL.createObjectURL(file));
    setPhotoPreviewUrls(prev => [...prev, ...newUrls]);
    
    if (errors.photos) {
      setErrors(prev => {
        const newErrors = { ...prev };
        delete newErrors.photos;
        return newErrors;
      });
    }
    
    return true;
  }, [selectedFiles, errors]);
  
  const removePhoto = useCallback((index) => {
    URL.revokeObjectURL(photoPreviewUrls[index]);
    setSelectedFiles(prev => prev.filter((_, i) => i !== index));
    setPhotoPreviewUrls(prev => prev.filter((_, i) => i !== index));
  }, [photoPreviewUrls]);
  
  // Get relevant causes based on selected incident types
  const getRelevantCauses = useCallback(() => {
    const causes = new Map();
    
    formData.incidentTypes.forEach(type => {
      const typeCauses = INCIDENT_CAUSES[type] || [];
      typeCauses.forEach(cause => {
        causes.set(cause.value, cause);
      });
    });
    
    return Array.from(causes.values());
  }, [formData.incidentTypes]);
  
  // Check if causes section should be shown
  const shouldShowCauses = useCallback(() => {
    return incidentMeans.length > 0 && 
           !(incidentMeans.length === 1 && incidentMeans.includes('near_miss'));
  }, [incidentMeans]);

  const shouldShowExposures = useCallback(() => {
    const exposureRelevantTypes = ['injury', 'environmental', 'fire', 'near_miss'];
    return incidentMeans.some(type => exposureRelevantTypes.includes(type));
  }, [incidentMeans]);
  
  // Reset form for new submission
  const resetForNewSubmission = useCallback(() => {
    setFormData(getInitialFormState());
    setSuccess('');
    setShowAuthorizedOptions(false);
    setShowUnauthorizedOptions(false);
    setSelectedFiles([]);
    setPhotoPreviewUrls(prev => {
      prev.forEach(url => URL.revokeObjectURL(url));
      return [];
    });
    setErrors({});
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Navigate to webapp
  const goToWebApp = useCallback(() => {
    const canViewIncidents = user && hasPermission(user, 'VIEW_SAFETY_INCIDENTS');
    if (canViewIncidents) {
      navigate('/safety/incidents');
    } else {
      navigate('/dashboard');
    }
  }, [user, navigate]);

  // Close window (for authorized users)
  const closeWindow = useCallback(() => {
    if (window.history.length > 1) {
      window.history.back();
    } else {
      window.close();
    }
  }, []);
  
  // Form submission
  const handleSubmit = useCallback(async (e) => {
    
    if (e) e.preventDefault();
    
    setIsSubmitting(true);
    setErrors({});
    setSuccess('');
    setShowAuthorizedOptions(false);
    setShowUnauthorizedOptions(false);
    
    
    try {
      // Validate form data
      // (checked by what the picked kinds count as; sent as the plant's own keys)
      const validation = await validateIncidentData({ ...formData, incidentTypes: incidentMeans });
      
      if (!validation.valid) {
        // Each field shows its own message; the top of the form says how many need attention
        const count = Object.keys(validation.errors).length;
        setErrors({ ...validation.errors, _error: t('useIncidentForm.fieldsNeedAttention', { count }) });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        setIsSubmitting(false);
        return;
      }
      
      
      // Prepare submission data
      const submitData = new FormData();
      
      // Filter empty witnesses
      const cleanedData = {
        ...formData,
        witnesses: formData.witnesses.filter(w => w.name && w.name.trim() !== '')
      };
      
      if (cleanedData.injuryDetails?.injurySide === undefined) {
        delete cleanedData.injuryDetails.injurySide;
      }
      if (cleanedData.damageDetails?.damageExtent === undefined) {
        delete cleanedData.damageDetails.damageExtent;
      }
      if (cleanedData.securityDetails?.incidentType === undefined) {
        delete cleanedData.securityDetails.incidentType;
      }
      if (cleanedData.hazardDetails?.hazardType === undefined) {
        delete cleanedData.hazardDetails.hazardType;
      }

      
      // Remove empty enum values
      if (cleanedData.injuryDetails) {
        if (!cleanedData.injuryDetails.injurySide || 
            cleanedData.injuryDetails.injurySide === '') {
          delete cleanedData.injuryDetails.injurySide;
        }
      }
      
      // Server expects 'incidentData' field name
      submitData.append('incidentData', JSON.stringify(cleanedData));
      
      // Add photos
      selectedFiles.forEach(file => {
        submitData.append('photos', file);
      });
      
      
      // Submit to API
      const response = await api.safety.incidents.create(submitData);
      
      
      // Check response structure
      if (response.data && response.data.incident && response.data.incident._id) {
        
        // Clear the form to show it's no longer active
        setFormData(getInitialFormState());
        
        // Clear photos
        photoPreviewUrls.forEach(url => URL.revokeObjectURL(url));
        setSelectedFiles([]);
        setPhotoPreviewUrls([]);
        
        // Set success message
        const incidentNumber = response.data.incident.incidentNumber || response.data.incident._id;
        setSuccess(t('useIncidentForm.reportIdYourSafetyIncident', { incidentNumber }));
        
        // Determine user type for different button options
        const canViewIncidents = user && hasPermission(user, 'VIEW_SAFETY_INCIDENTS');
        const canViewDashboard = user && (hasPermission(user, 'VIEW_ANALYTICS') || hasPermission(user, 'VIEW_DASHBOARD'));
        
        if (canViewIncidents || canViewDashboard) {
          // Authorized user - show all options
          setShowAuthorizedOptions(true);
        } else {
          // External/unauthorized user - limited options
          setShowUnauthorizedOptions(true);
        }
        
        // Scroll to the success message at bottom
        setTimeout(() => {
          const element = document.querySelector('[data-success-section]');
          if (element) {
            element.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }, 100);
        
      } else {
        console.error('Invalid response structure:', response);
        throw new Error('Invalid response structure from server');
      }
      
    } catch (error) {
      console.error('Incident report failed:', error);
      
      // Handle server validation errors
      if (error.response?.data?.errors && Array.isArray(error.response.data.errors)) {
        // Server returns validation errors as array
        const errorMessages = error.response.data.errors.join(', ');
        setErrors({ _error: t('useIncidentForm.serverValidationFailed', { errorMessages }) });
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (error.response?.data?.message) {
        // Server returns a message
        setErrors({ _error: error.response.data.message });
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        // Generic error
        const message = errorMessage(error, 'safety:useIncidentForm.failedToSubmitIncidentReport');
        setErrors({ _error: message });
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } finally {
      setIsSubmitting(false);
    }
  }, [formData, incidentMeans, selectedFiles, user, photoPreviewUrls, t]);
  
  return {
    formData,
    // What the picked kinds count as
    incidentMeans,
    errors,
    isSubmitting,
    success,
    showAuthorizedOptions,
    showUnauthorizedOptions,
    
    // Field updates
    updateField,
    updateNestedField,
    toggleArrayField,
    toggleIncidentType,
    updateReporterRelationship,
    
    // Witnesses
    updateWitness,
    addWitness,
    removeWitness,
    
    // Photos
    selectedFiles,
    photoPreviewUrls,
    addPhotos,
    removePhoto,
    
    // Helpers
    getRelevantCauses,
    shouldShowCauses,
    shouldShowExposures,
    
    // Actions
    resetForNewSubmission,
    goToWebApp,
    closeWindow,
    
    // Submit
    handleSubmit
  };
}