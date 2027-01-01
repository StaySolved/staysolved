// client/src/components/app/ComplianceReporting/utils/format.js
// How the compliance tabs write dates.

export const formatDate = (date) => {
  if (!date) return '-';
  return new Date(date).toLocaleString();
};

export const formatDateShort = (date) => {
  if (!date) return '-';
  return new Date(date).toLocaleDateString();
};
