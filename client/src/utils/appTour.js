// client/src/utils/appTour.js
// Where the first-use tour is (components/app/Tour/AppTour.js), kept for the browser
// session: started from the offer a person gets once, or from "Take the tour" in Help.

import { createTourState } from './tourState';

const tour = createTourState('staysolved-app-tour');

/** The running tour ({ stop }) or null */
export const getAppTour = tour.get;

export const startAppTour = tour.start;

export const setAppTourStop = tour.setStop;

export const endAppTour = tour.end;

/** Call back whenever the tour starts, moves or ends; returns the unsubscribe function */
export const onAppTourChange = tour.onChange;
