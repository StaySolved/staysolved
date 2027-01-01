// client/src/hooks/useFormSetup.js
// What the plant chose for one of the app's forms (the server's services/formService.js):
// which of the form's own fields are shown and which are needed, and the plant's own fields.
//   const form = useFormSetup('product');
//   form.shows('revision')   false where the plant took it off the form
//   form.needs('revision')   true where the plant refuses a save without it
//   form.fields              the plant's own fields, for <AnswerInputs>
// Read once for the app and kept; the set-up page reads it again after a save. Until it
// is read, and if it cannot be, a form shows everything and asks for nothing more.

import { useCallback, useEffect, useState } from 'react';

import { api } from '../utils/apiClient';

let cache = null;
let pending = null;
const listeners = new Set();

/** Forget what was read (a test starts with none) */
export function clearFormsCache() {
  cache = null;
  pending = null;
}

/** Read every form's set-up; with `again`, from the server even when it is already here */
export function loadForms(again = false) {
  if (cache && !again) return Promise.resolve(cache);
  if (!pending || again) {
    pending = api.forms.getAll()
      .then((res) => {
        cache = res?.data?.forms || [];
        listeners.forEach(tell => tell(cache));
        return cache;
      })
      .catch(() => { pending = null; return []; });
  }
  return pending;
}

export function useFormSetup(key) {
  const [forms, setForms] = useState(cache);
  useEffect(() => {
    listeners.add(setForms);
    loadForms().then(read => setForms(read));
    return () => { listeners.delete(setForms); };
  }, []);
  const form = (forms || []).find(one => one.key === key);
  const own = useCallback(name => form?.builtIn?.find(field => field.key === name), [form]);
  const shows = useCallback(name => own(name)?.hidden !== true, [own]);
  const needs = useCallback(name => own(name)?.required === true, [own]);
  return { loaded: Boolean(forms), form, shows, needs, fields: form?.fields || [] };
}
