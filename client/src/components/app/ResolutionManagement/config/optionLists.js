// client/src/components/app/ResolutionManagement/config/optionLists.js
// The three lists a plant picks from when it resolves or defers an issue: root causes,
// actions taken and long-term reasons. They work the same way, so one hook
// (useOptionList) and one tab (OptionListTab) serve all three. What differs between
// them is written here: where the list lives on the server and the words around it.

import { Target, Wrench, Clock } from 'lucide-react';

import { api } from '../../../../utils/apiClient';

export const ROOT_CAUSES = {
  key: 'rootCauses',
  icon: Target,
  endpoint: '/resolution/root-causes',
  api: api.resolution.rootCauses,
  // The list's name in the server's answers and in a bulk import
  field: 'rootCauses',
  // Field ids on the page: rootCauseLabel, rootCauseDescription, bulkRootCauses
  fieldId: 'rootCause',
  bulkId: 'bulkRootCauses',
  words: {
    tab: 'resolutionManagement.rootCauses',
    library: 'resolutionManagement.rootCauseLibrary',
    search: 'resolutionManagement.searchRootCauses',
    noMatch: 'resolutionManagement.noMatchingRootCauses',
    none: 'resolutionManagement.noRootCausesAvailable',
    addFirst: 'resolutionManagement.addYourFirstRootCause',
    add: 'resolutionManagement.addRootCause',
    labelExample: 'resolutionManagement.eGLineIssue',
    labelHelp: 'resolutionManagement.displayNameInDropdown',
    descriptionExample: 'resolutionManagement.briefDescription',
    importAll: 'resolutionManagement.importRootCauses',
    added: 'resolutionManagement.rootCauseAddedSuccessfully',
    addFailed: 'resolutionManagement.errorAddingRootCause',
    bulkEmpty: 'resolutionManagement.pleaseEnterAtLeastOne2',
    bulkAdded: 'resolutionManagement.rootCausesAdded',
    bulkFailed: 'resolutionManagement.errorImportingRootCauses',
    deleteTitle: 'resolutionManagement.deleteRootCause',
    deleteMessage: 'resolutionManagement.areYouSureYouWant2',
    deleted: 'resolutionManagement.rootCauseDeletedSuccessfully',
    deleteFailed: 'resolutionManagement.errorDeletingRootCause'
  }
};

export const ACTIONS_TAKEN = {
  key: 'actionsTaken',
  icon: Wrench,
  endpoint: '/resolution/actions-taken',
  api: api.resolution.actionsTaken,
  field: 'actionsTaken',
  fieldId: 'actionTaken',
  bulkId: 'bulkActionsTaken',
  words: {
    tab: 'resolutionManagement.actionsTaken',
    library: 'resolutionManagement.actionsTakenLibrary',
    search: 'resolutionManagement.searchActionsTaken',
    noMatch: 'resolutionManagement.noMatchingActions',
    none: 'resolutionManagement.noActionsTakenAvailable',
    addFirst: 'resolutionManagement.addYourFirstActionUsing',
    add: 'resolutionManagement.addActionTaken',
    labelExample: 'resolutionManagement.eGAdjustedParameters',
    labelHelp: 'resolutionManagement.displayNameInDropdown',
    descriptionExample: 'resolutionManagement.briefDescription',
    importAll: 'resolutionManagement.importActionsTaken',
    added: 'resolutionManagement.actionTakenAddedSuccessfully',
    addFailed: 'resolutionManagement.errorAddingActionTaken',
    bulkEmpty: 'resolutionManagement.pleaseEnterAtLeastOne3',
    bulkAdded: 'resolutionManagement.actionsTakenAdded',
    bulkFailed: 'resolutionManagement.errorImportingActionsTaken',
    deleteTitle: 'resolutionManagement.deleteActionTaken',
    deleteMessage: 'resolutionManagement.areYouSureYouWant3',
    deleted: 'resolutionManagement.actionTakenDeletedSuccessfully',
    deleteFailed: 'resolutionManagement.errorDeletingActionTaken'
  }
};

export const LONG_TERM_REASONS = {
  key: 'longTermReasons',
  icon: Clock,
  endpoint: '/long-term-reasons',
  api: api.longTermReasons,
  field: 'reasons',
  fieldId: 'longTermReason',
  bulkId: 'bulkLongTermReasons',
  words: {
    tab: 'resolutionManagement.longTermReasons',
    library: 'resolutionManagement.longTermReasonsLibrary',
    search: 'resolutionManagement.searchLongTermReasons',
    noMatch: 'resolutionManagement.noMatchingReasons',
    none: 'resolutionManagement.noLongTermReasonsAvailable',
    addFirst: 'resolutionManagement.addYourFirstLongTerm',
    add: 'resolutionManagement.addLongTermReason',
    labelExample: 'resolutionManagement.eGPartsOnOrder',
    labelHelp: 'resolutionManagement.displayNameInDeferralDropdown',
    descriptionExample: 'resolutionManagement.briefDescriptionOfWhenTo',
    importAll: 'resolutionManagement.importLongTermReasons',
    added: 'resolutionManagement.longTermReasonAddedSuccessfully',
    addFailed: 'resolutionManagement.errorAddingLongTermReason',
    bulkEmpty: 'resolutionManagement.pleaseEnterAtLeastOne4',
    bulkAdded: 'resolutionManagement.longTermReasonsAdded',
    bulkFailed: 'resolutionManagement.errorImportingLongTermReasons',
    deleteTitle: 'resolutionManagement.deleteLongTermReason',
    deleteMessage: 'resolutionManagement.areYouSureYouWant4',
    deleted: 'resolutionManagement.longTermReasonDeletedSuccessfully',
    deleteFailed: 'resolutionManagement.errorDeletingLongTermReason'
  }
};
