// client/src/hooks/useScheduleChangeover.js
// Custom hook for Schedule Changeover form data management

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../utils/apiClient';
import { convertESTInputToUTC, handleDateTimeOutput } from '../utils/timezone/timezoneUtils';
import { REDIRECT_DELAY_MS } from '../constants/changeoverConstants';
import { usePlantTerms } from '../components/app/context/PlantSettingsContext';
import { trialOf } from '../components/app/Runs/RunFields';

/**
 * Custom hook for managing Schedule Changeover form
 * Handles fetching, validation, and submission
 */
export function useScheduleChangeover() {
  const { t } = useTranslation('smed');
  const terms = usePlantTerms();
  const navigate = useNavigate();

  // ============= STATE =============
  const [formData, setFormData] = useState({
    lineId: '',
    // The toolings it goes to, by id. What it comes from is what is in the line: the
    // server reads that from the plant's tree, and the form only shows it.
    toToolingIds: [],
    // Its kind, from the plant's list, and its target time in minutes as typed ('': none)
    kindId: '',
    targetMinutes: '',
    // What the line makes after it (a changeover to the next run): as a run is said
    next: { productIds: [], number: '', trial: false },
    scheduledStart: '',
    notes: ''
  });

  const [state, setState] = useState({
    lines: [],
    availableToolings: [],
    // The plant's kinds of changeover: [{ _id, name, names, kind, targetMinutes, changeovers }]
    kinds: [],
    // The toolings in the line now: [{ _id, name, names }]
    inLineNow: [],
    // The products that run on the line picked (what it can go on to make)
    lineProducts: [],
    validationErrors: [],
    loading: false,
    error: null,
    success: null
  });

  // ============= FIELD UPDATE =============
  const updateField = useCallback((field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    
    // Clear validation errors when user makes changes
    if (state.validationErrors.length > 0) {
      setState(prev => ({ ...prev, validationErrors: [] }));
    }
  }, [state.validationErrors.length]);

  // ============= FETCH LINES =============
  const fetchLines = useCallback(async () => {
    try {
      const response = await api.lines.getAll({ fields: 'basic' });
      setState(prev => ({
        ...prev,
        lines: response.data.lines || []
      }));
    } catch (err) {
      console.error('Error fetching machines:', err);
      setState(prev => ({
        ...prev,
        error: t('scheduleHook.failedToLoad', { lines: terms.lower.lines })
      }));
    }
  }, [terms, t]);

  // ============= FETCH THE KINDS =============
  // The first kind that is to the next run is picked until another is, with its target time
  const fetchKinds = useCallback(async () => {
    try {
      const response = await api.changeovers.kinds.getAll();
      const kinds = response.data?.kinds || [];
      setState(prev => ({ ...prev, kinds }));
      setFormData((prev) => {
        if (kinds.some(kind => kind._id === prev.kindId)) return prev;
        const first = kinds.find(kind => kind.kind === 'between') || kinds[0];
        return { ...prev, kindId: first?._id || '', targetMinutes: first?.targetMinutes || '' };
      });
    } catch (err) {
      // The form works without them: the server gives a changeover the plant's first kind
      console.error('Error fetching kinds of changeover:', err);
    }
  }, []);

  // ============= FETCH TOOLING FOR LINE =============
  const fetchToolingsForLine = useCallback(async (lineId) => {
    if (!lineId) {
      setState(prev => ({ ...prev, availableToolings: [], inLineNow: [], lineProducts: [] }));
      return;
    }

    try {
      const response = await api.toolings.getByLine(lineId);
      setState(prev => ({
        ...prev,
        availableToolings: response.data.toolings || []
      }));
      
      // Another line: what was picked for the last one does not apply
      setFormData(prev => ({ ...prev, toToolingIds: [], next: { productIds: [], number: '', trial: false } }));
      // What the line can go on to make: its products (a failure here leaves a number to type)
      api.quality.getToolingsWithProducts(lineId)
        .then(res => setState(prev => ({ ...prev, lineProducts: res.data?.products || [] })))
        .catch(() => setState(prev => ({ ...prev, lineProducts: [] })));
    } catch (err) {
      console.error('Error fetching tooling:', err);
      setState(prev => ({
        ...prev,
        error: t('scheduleHook.failedToLoadForThe', { tooling: terms.lower.tooling, line: terms.lower.line }),
        availableToolings: []
      }));
    }
  }, [terms, t]);

  // ============= FETCH CURRENT TOOLING =============
  const fetchCurrentToolings = useCallback(async (lineId) => {
    if (!lineId) return;
    
    try {
      const response = await api.changeovers.getLineCurrentTooling(lineId);
      const currentToolings = response.data?.data?.currentToolings || 
                          response.data?.currentToolings || 
                          response.currentToolings || [];
      // The toolings in the line now (they sit under it in the plant's tree)
      setState(prev => ({ ...prev, inLineNow: currentToolings }));
    } catch (err) {
      console.error('Error fetching current tooling:', err);
      setState(prev => ({ ...prev, inLineNow: [] }));
    }
  }, []);

  // ============= HANDLE FIELD CHANGE =============
  const handleChange = useCallback((field, value) => {
    updateField(field, value);
    
    if (field === 'lineId') {
      fetchToolingsForLine(value);
      fetchCurrentToolings(value);
    }
    // A kind brings its target time; it can be changed for this changeover
    if (field === 'kindId') {
      updateField('targetMinutes', state.kinds.find(kind => kind._id === value)?.targetMinutes || '');
    }
    
  }, [updateField, fetchToolingsForLine, fetchCurrentToolings, state.kinds]);

  // ============= VALIDATION =============
  const validateForm = useCallback(() => {
    const errors = [];

    if (!formData.lineId) {
      errors.push(t('scheduleHook.isRequired', { line: terms.line }));
    }

    // Nothing forces a tooling: a wash-down or a coil change names none

    if (!formData.scheduledStart) {
      errors.push(t('scheduleHook.scheduledStartTimeIsRequired'));
    } else {
      // The field is the plant's clock, whatever timezone the device is set to
      const scheduledTime = new Date(convertESTInputToUTC(formData.scheduledStart));
      const now = new Date();
      if (!(scheduledTime > now)) {
        errors.push(t('scheduleHook.scheduledStartTimeMustBe'));
      }
    }

    setState(prev => ({ ...prev, validationErrors: errors }));
    return errors.length === 0;
  }, [formData, terms, t]);

  // ============= WHAT IS NEXT =============
  const pickedKind = state.kinds.find(kind => kind._id === formData.kindId);
  // A changeover inside a run changes nothing about what the line makes
  const toTheNextRun = !pickedKind || pickedKind.kind !== 'inside';
  const saysWhatIsNext = toTheNextRun && Boolean(formData.next.number.trim() || formData.next.productIds.length);
  const nextIsTrial = trialOf(state.lineProducts, formData.next).isTrial;

  // ============= SUBMIT =============
  const handleSubmit = useCallback(async (e) => {
    e.preventDefault();
    
    if (!validateForm()) {
      setState(prev => ({
        ...prev,
        error: t('scheduleHook.pleaseFixTheValidationErrors')
      }));
      return;
    }

    setState(prev => ({ ...prev, loading: true, error: null, success: null }));

    try {
      const scheduledStartUTC = convertESTInputToUTC(formData.scheduledStart);

      const payload = {
        lineId: formData.lineId,
        toToolingIds: formData.toToolingIds,
        scheduledStart: scheduledStartUTC,
        ...(formData.kindId && { kindId: formData.kindId }),
        // Only a changeover to the next run says what is next, and only when something is said
        ...(saysWhatIsNext && { next: { number: formData.next.number.trim(), productIds: formData.next.productIds, ...(nextIsTrial && { trial: true }) } }),
        ...(String(formData.targetMinutes).trim() !== '' && { targetMinutes: Number(formData.targetMinutes) })
      };

      if (formData.notes?.trim()) {
        payload.notes = formData.notes;
      }
      
      await api.changeovers.create(payload);
      
      setState(prev => ({
        ...prev,
        loading: false,
        success: t('scheduleHook.changeoverScheduledSuccessfully')
      }));
      
      setTimeout(() => {
        navigate('/changeovers');
      }, REDIRECT_DELAY_MS);

    } catch (err) {
      console.error('Error scheduling changeover:', err);
      setState(prev => ({
        ...prev,
        loading: false,
        error: err instanceof ApiError ? 
          err.message : 
          t('scheduleHook.failedToScheduleChangeoverPlease')
      }));
    }
  }, [formData, validateForm, navigate, t, saysWhatIsNext, nextIsTrial]);

  // ============= INITIALIZE =============
  useEffect(() => {
    fetchLines();
    fetchKinds();
    
    // Set default scheduled start time (1 hour from now, rounded to hour)
    const defaultTime = new Date();
    defaultTime.setHours(defaultTime.getHours() + 1);
    defaultTime.setMinutes(0, 0, 0);
    
    const facilityTime = handleDateTimeOutput(defaultTime, false);
    setFormData(prev => ({ ...prev, scheduledStart: facilityTime }));
  }, [fetchLines, fetchKinds]);

  // ============= COMPUTED VALUES =============
  const isFormValid = useMemo(() => {
    return formData.lineId && formData.scheduledStart;
  }, [formData.lineId, formData.scheduledStart]);

  // ============= RETURN =============
  return {
    // Form data
    formData,
    
    // Options data
    lines: state.lines,
    availableToolings: state.availableToolings,
    kinds: state.kinds,
    reloadKinds: fetchKinds,
    lineProducts: state.lineProducts,
    toTheNextRun,
    
    // UI state
    inLineNow: state.inLineNow,
    validationErrors: state.validationErrors,
    loading: state.loading,
    error: state.error,
    success: state.success,
    isFormValid,
    
    // Actions
    handleChange,
    handleSubmit,
    
    // Navigation
    navigateBack: () => navigate('/changeovers')
  };
}

export default useScheduleChangeover;
