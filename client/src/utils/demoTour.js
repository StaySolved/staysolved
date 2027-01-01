// client/src/utils/demoTour.js
// Where the demo tour is, kept for the browser session: started by
// "Start the tour as the plant manager", moved by Back and Next, ended by the close button,
// Escape or the last stop. Once ended it stays closed for the session (utils/tourState.js).

import { createTourState } from './tourState';

const tour = createTourState('staysolved-demo-tour');

/** The running tour ({ stop }) or null */
export const getDemoTour = tour.get;

export const startDemoTour = tour.start;

export const setDemoTourStop = tour.setStop;

export const endDemoTour = tour.end;

/** Call back whenever the tour starts, moves or ends; returns the unsubscribe function */
export const onDemoTourChange = tour.onChange;
