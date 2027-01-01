// client/src/components/app/LineDetailsModal/hooks/useReportForm.js
// The "report a problem" form of the line window: what is picked and typed, the lists it
// picks from (problems, stations, tooling, products), whether this report repeats an
// issue that is still active, and sending it.

import { useState, useCallback, useMemo, useEffect } from 'react';

import { useTranslation } from 'react-i18next';

import { api } from '../../../../utils/apiClient';
import { useNotifications } from '../../../../hooks/useNotifications';
import { hasPermission } from '../../../../utils/permissions';
import { askedFields } from '../../../../utils/fields';
import { fromFormData, hold, newKey, noNetwork } from '../../../../utils/outbox';
import validationRules from '../../../../utils/validationRules';
import { processSingleFile, getUploadErrorMessage } from '../../../../utils/imageProcessing';

import {
  useProblemsCache,
  useLocalName,
  useFormSetup,
  useFillTime,
  useCallKinds,
  useProblemName,
  useQualityToolings,
  useLineStations,
  usePlantSettings
} from '../../../../hooks';

import { useCombobox } from '../../common';

// The line's most-reported problems as big tiles: report in three taps
const TOP_PROBLEM_TILES = 6;
const MAX_PHOTOS = 5;
const ACTIVE_STATUSES = ['open', 'in_progress', 'long_term_action'];

/**
 * @param {Object} options
 * @param {Object} options.line - the line the window is open on
 * @param {Object} options.user - the person signed in
 * @param {Object} options.issuesHook - what useLineIssues returns
 * @param {Object} options.submitState - the window's { isSubmitting, isProcessingImages, error }
 * @param {Function} options.updateSubmitState
 * @param {Function} options.onReported - called with the words to show ("Sent: ..."), and
 *   { held: true } where the report is held on this device (shown as a warning)
 * @param {Function} options.onQualityHold - called with a new quality issue that needs its hold details
 */
export function useReportForm({
  line,
  user,
  issuesHook,
  submitState,
  updateSubmitState,
  onReported,
  onQualityHold
}) {
  const { t } = useTranslation('issues');
  const { showNotification } = useNotifications();
  const localName = useLocalName();
  const problemName = useProblemName();

  // 1. State
  const [formState, setFormState] = useState({
    selectedProblem: '',
    selectedProblemIsQuality: false,
    additionalComments: '',
    selectedFiles: [],
    searchTerm: '',
    isDropdownOpen: false,
    selectedStationId: '',
    // A call that is not a problem: the kind picked ('' for a problem)
    selectedKindId: '',
    // Urgent, and who the call asks for: 'trade:<id>', 'person:<id>' or '' for nobody
    urgent: false,
    askFor: '',
    // What the line is doing: 'stopped', 'running_badly' or '' (not said)
    lineState: '',
    // A problem that is not in the list: said in the person's own words, or by a photo alone
    somethingElse: false,
    ownWords: '',
    // What the report answers to the plant's own fields on this form: { [field key]: value }
    answers: {}
  });

  // The kinds of call a person can send beside a problem (waiting for material, need help)
  const { others: otherKinds } = useCallKinds();
  // Who a call can ask for: the plant's trades and its people (names only)
  const [askable, setAskable] = useState({ trades: [], people: [] });
  useEffect(() => {
    let cancelled = false;
    Promise.all([api.trades.getAll().catch(() => null), api.forms.people().catch(() => null)]).then(([trades, people]) => {
      if (!cancelled) setAskable({ trades: trades?.data?.trades || [], people: people?.data?.people || [] });
    });
    return () => { cancelled = true; };
  }, []);

  // What the plant chose for the report form (Plant Settings > Forms)
  const setup = useFormSetup('issue_report');
  // How long the report takes to fill, from the first tap in the form
  const fill = useFillTime();

  // Stations under this line's Line (empty when there are none, which hides the picker)
  const { stations } = useLineStations(line?._id);

  // With the Quality holds module off, quality problems are reported as normal issues
  // demoMode: photo uploads are off on the demo site (server/middleware/demoLock.js)
  // demoLocked: visitors share the demo site's plant (a meeting copy is one person's)
  const { isModuleOn, demoMode, demoLocked } = usePlantSettings();
  const qualityOn = isModuleOn('quality');

  // Problems cache hook (with search filtering)
  const problemsHook = useProblemsCache({ searchTerm: formState.searchTerm });

  // Quality toolings hook
  const qualityHook = useQualityToolings({
    lineId: line?._id,
    isQualityIssue: formState.selectedProblemIsQuality,
    selectedProblem: formState.selectedProblem
  });

  // 2. Memoized values

  // The problems reported most often on this line, as tiles above the search
  const topProblems = useMemo(() => {
    const counts = new Map();
    if (issuesHook.problemCounts) {
      issuesHook.problemCounts.forEach(({ problem, count }) => counts.set(problem, count));
    } else {
      issuesHook.issues.forEach(issue => counts.set(issue.description, (counts.get(issue.description) || 0) + 1));
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => problemsHook.problems.find(p => p.problemName === name))
      .filter(Boolean)
      .slice(0, TOP_PROBLEM_TILES);
  }, [issuesHook.issues, issuesHook.problemCounts, problemsHook.problems]);

  // Client-side recurrence detection: an active issue this report would repeat
  const matchingActiveIssue = useMemo(() => {
    // (a report in the person's own words is never taken for one that is open)
    if (!formState.selectedProblem || formState.somethingElse) return null;
    // For non-quality issues: the same problem at the same station
    if (!formState.selectedProblemIsQuality) {
      return issuesHook.findActiveMatchingIssue(formState.selectedProblem, formState.selectedStationId);
    }
    // For quality issues, check description + quality tooling (products checked server-side)
    if (qualityHook.selectedTooling) {
      return issuesHook.issues.find(i =>
        i.description === formState.selectedProblem &&
        ACTIVE_STATUSES.includes(i.status) &&
        i.isQualityRelated &&
        String(i.qualityHold?.affectedTooling?._id || i.qualityHold?.affectedTooling) === String(qualityHook.selectedTooling) &&
        String(i.station?._id || i.station || '') === String(formState.selectedStationId || '')
      ) || null;
    }
    return null;
  }, [formState.selectedProblem, formState.somethingElse, formState.selectedProblemIsQuality, formState.selectedStationId, qualityHook.selectedTooling, issuesHook]);

  const isRecurrenceMode = !!matchingActiveIssue;

  // 3. Callbacks
  const updateFormState = useCallback((updates) => {
    setFormState(prev => ({ ...prev, ...updates }));
  }, []);

  const selectProblem = useCallback((problem) => {
    // Reset quality selections when problem changes
    qualityHook.reset();

    updateFormState({
      selectedProblem: problem.problemName,
      selectedProblemIsQuality: (problem.isQualityRelated && qualityOn) || false,
      selectedKindId: '',
      somethingElse: false,
      ownWords: '',
      isDropdownOpen: false,
      searchTerm: ''
    });
    updateSubmitState({ error: null });
  }, [qualityHook, updateFormState, updateSubmitState, qualityOn]); // eslint-disable-line react-hooks/exhaustive-deps

  // A call that is not a problem: it is described by its kind, and the rest of the form
  // (station, details, photo, the plant's own fields) is asked as for a problem
  const selectKind = useCallback((kind) => {
    qualityHook.reset();
    updateFormState({ selectedProblem: kind.name, selectedProblemIsQuality: false, selectedKindId: kind._id, somethingElse: false, ownWords: '', isDropdownOpen: false, searchTerm: '' });
    updateSubmitState({ error: null });
  }, [qualityHook, updateFormState, updateSubmitState]); // eslint-disable-line react-hooks/exhaustive-deps

  // Nothing in the list fits: the person says it in their own words, or with a photo alone
  const selectSomethingElse = useCallback(() => {
    qualityHook.reset();
    updateFormState({ selectedProblem: t('report.somethingElse'), selectedProblemIsQuality: false, selectedKindId: '', somethingElse: true, isDropdownOpen: false, searchTerm: '' });
    updateSubmitState({ error: null });
  }, [qualityHook, updateFormState, updateSubmitState, t]); // eslint-disable-line react-hooks/exhaustive-deps

  // The problem search works from the keyboard
  const listOpen = formState.isDropdownOpen && !submitState.isSubmitting;
  const setListOpen = useCallback(open => updateFormState({ isDropdownOpen: open }), [updateFormState]);
  const combo = useCombobox({
    open: listOpen,
    setOpen: setListOpen,
    count: problemsHook.filteredProblems.length,
    onPick: index => selectProblem(problemsHook.filteredProblems[index])
  });

  const addFiles = useCallback(async (files) => {
    const fileArray = Array.from(files);
    if (fileArray.length === 0) return;

    updateSubmitState({ isProcessingImages: true, error: null });

    const processedFiles = [];
    for (const file of fileArray) {
      try {
        const processedFile = await processSingleFile(file);
        processedFiles.push(processedFile);
      } catch (error) {
        console.error('Image processing failed:', error);
        updateSubmitState({ error: error.message || t('window.imageFailed') });
        continue;
      }
    }

    const totalFiles = formState.selectedFiles.length + processedFiles.length;
    if (totalFiles > MAX_PHOTOS) {
      updateSubmitState({ error: t('window.maxFiles', { count: MAX_PHOTOS }), isProcessingImages: false });
      return;
    }

    if (processedFiles.length > 0) {
      updateFormState({
        selectedFiles: [...formState.selectedFiles, ...processedFiles]
      });
      updateSubmitState({ error: null });
    }
    updateSubmitState({ isProcessingImages: false });
  }, [formState.selectedFiles, updateFormState, updateSubmitState, t]);

  const removeFile = useCallback((index) => {
    updateFormState({
      selectedFiles: formState.selectedFiles.filter((_, i) => i !== index)
    });
  }, [formState.selectedFiles, updateFormState]);

  const submit = useCallback(async () => {
    if (!formState.selectedProblem || submitState.isSubmitting || !line?._id) return;

    // Validation
    const validationError = validationRules.issueDescription(formState.selectedProblem);
    if (validationError) {
      updateSubmitState({ error: validationError });
      return;
    }

    if (formState.additionalComments) {
      const commentsError = validationRules.issueComments(formState.additionalComments);
      if (commentsError) {
        updateSubmitState({ error: commentsError });
        return;
      }
    }

    const filesError = validationRules.imageFiles(formState.selectedFiles);
    if (filesError) {
      updateSubmitState({ error: filesError });
      return;
    }

    // Quality validation
    if (formState.selectedProblemIsQuality && qualityHook.validationError) {
      updateSubmitState({ error: qualityHook.validationError });
      return;
    }

    // Something else needs the person's words, or a photo
    if (formState.somethingElse && !formState.ownWords.trim() && formState.selectedFiles.length === 0) {
      updateSubmitState({ error: t('report.somethingElseNeeds') });
      return;
    }

    updateSubmitState({ isSubmitting: true, error: null });

    // What the person picked, for saying what was sent (or held)
    const sentProblem = formState.selectedProblem;
    // The form is cleared once the report is sent, or held on this device
    const clearForm = () => {
      fill.reset();
      updateFormState({
        selectedProblem: '',
        selectedProblemIsQuality: false,
        additionalComments: '',
        selectedFiles: [],
        selectedStationId: '',
        selectedKindId: '',
        somethingElse: false,
        ownWords: '',
        urgent: false,
        askFor: '',
        lineState: '',
        answers: {}
      });
      qualityHook.reset();
    };
    // One key for this report, its first try and any later one (utils/outbox.js)
    const clientKey = newKey();
    let formData = null;

    try {
      formData = new FormData();
      formData.append('description', formState.selectedProblem);
      if (formState.somethingElse) {
        // Not in the list: the person's own words, which whoever keeps the list makes a problem
        formData.append('somethingElse', 'true');
        formData.append('words', formState.ownWords.trim());
      } else if (formState.selectedKindId) {
        // Not a problem: the server names the call by its kind
        formData.append('kindId', formState.selectedKindId);
      } else {
        // The problem by id: the server stores it, and the name only as a copy
        const pickedProblem = problemsHook.problems.find(p => p.problemName === formState.selectedProblem);
        if (pickedProblem?._id) formData.append('problemId', pickedProblem._id);
      }
      formData.append('additionalComments', formState.additionalComments);
      if (formState.selectedStationId) {
        formData.append('stationId', formState.selectedStationId);
      }

      if (formState.selectedProblemIsQuality) {
        formData.append('isQualityRelated', 'true');
        // The tooling only where one was picked: many lines run none
        if (qualityHook.selectedTooling) formData.append('qualityToolingId', qualityHook.selectedTooling);
        qualityHook.selectedProducts.forEach((productId, index) => {
          formData.append(`qualityProductIds[${index}]`, productId);
        });
      }

      formState.selectedFiles.forEach(file => {
        formData.append('images', file);
      });
      if (formState.urgent) formData.append('urgent', 'true');
      if (formState.lineState) formData.append('lineState', formState.lineState);
      // 'trade:<id>' or 'person:<id>'
      const [askKind, askId] = formState.askFor.split(':');
      if (askId) formData.append(askKind === 'trade' ? 'askForTrade' : 'askForPerson', askId);
      if (fill.seconds()) formData.append('fillSeconds', String(fill.seconds()));
      // Always sent, with what the form asks today: the server then asks for what the plant made needed
      formData.append('answers', JSON.stringify(Object.fromEntries(
        askedFields(setup.fields).filter(field => field.key in formState.answers).map(field => [field.key, formState.answers[field.key]])
      )));

      const createdIssue = await issuesHook.createIssue(formData, clientKey);
      clearForm();
      onReported(createdIssue?._isRecurrence
        ? t('window.recurrenceLogged')
        : t('report.sent', { problem: problemName(formState.selectedProblem), name: localName(line, 'name') }));

      // (the server had this report already: nothing more to do)
      if (createdIssue?._alreadyHad) return;

      // A report on a problem already open adds to that issue: say so in the app, and skip
      // the quality hold (the issue has its own)
      if (createdIssue?._isRecurrence) {
        showNotification({ type: 'info', message: `${line.name}: ${t(createdIssue._wasReopened ? 'window.recurrenceReopened' : 'window.recurrenceLogged')}` });
        return; // Skip quality hold modal for recurrences
      }

      // Check for quality hold modal (new issues only)
      const hasQualityPermission = user && hasPermission(user, 'QUALITY_HOLD_RESPONSIBLE');
      const shouldShowQualityHold = formState.selectedProblemIsQuality && hasQualityPermission;

      const problemNameForModal = formState.selectedProblem;

      // Show Quality Hold Modal if applicable
      if (shouldShowQualityHold) {
        onQualityHold({ ...createdIssue, _problemName: problemNameForModal });
      }
    } catch (error) {
      // The server could not be reached: the report is held on this device, as the person's,
      // and sent when the server answers (it says "not sent" at the top of the page till then)
      if (formData && noNetwork(error) && user?.id) {
        const { body, files } = await fromFormData(formData).catch(() => ({ body: null, files: [] }));
        const kept = body && hold({
          key: clientKey, by: user.id, kind: 'report', form: true, method: 'post', url: `/lines/${line._id}/issues`, body, files,
          title: `${localName(line, 'name')}: ${problemName(sentProblem) || formState.ownWords.trim() || t('report.aPhoto')}`
        });
        if (kept?.held) {
          clearForm();
          onReported(kept.photosLeft ? t('report.heldNoPhotos') : t('report.held'), { held: true });
          return;
        }
      }
      updateSubmitState({ error: getUploadErrorMessage(error) });
    } finally {
      updateSubmitState({ isSubmitting: false });
    }
  }, [formState, submitState.isSubmitting, line, user, qualityHook, issuesHook, updateFormState, updateSubmitState, onReported, onQualityHold, isRecurrenceMode, setup.fields, showNotification]); // eslint-disable-line react-hooks/exhaustive-deps

  const submitText = useMemo(() => {
    if (submitState.isSubmitting) return t('common:actions.submitting');
    if (submitState.isProcessingImages) return t('window.processingImages');
    return isRecurrenceMode ? t('window.logRecurrence') : t('window.submitProblem');
  }, [submitState.isSubmitting, submitState.isProcessingImages, isRecurrenceMode, t]);

  // 6. Return values
  return {
    // What is picked and typed
    form: formState,
    update: updateFormState,

    // The lists the form picks from
    problems: problemsHook,
    topProblems,
    stations,
    quality: qualityHook,
    demoMode,
    demoLocked,

    // What the plant chose for this form: shows(key), needs(key), and its own fields
    setup,
    // Spread on the form's element: when it was first touched
    watch: fill.watch,

    // The problem search
    combo,
    listOpen,
    selectProblem,

    // The other kinds of call, and picking one
    otherKinds,
    selectKind,
    selectSomethingElse,

    // Who a call can ask for
    askable,

    // This report repeats an issue that is still active
    matchingActiveIssue,
    isRecurrenceMode,

    // Actions
    addFiles,
    removeFile,
    submit,
    submitText,
    isSubmitting: submitState.isSubmitting,
    isProcessingImages: submitState.isProcessingImages
  };
}

export default useReportForm;
