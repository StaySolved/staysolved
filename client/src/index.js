// client/src/index.js

import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles/app/global/globalStyles.css';
import './index.css';
// Languages: set up before the first screen renders
import './i18n';
import App from './App';
import { keepPlace } from './utils/keepPlace';

// Debug output stays in development. Warnings and errors still show in production.
if (process.env.NODE_ENV === 'production') {
  console.log = () => {};
  console.debug = () => {};
}

const element = document.getElementById('root');
keepPlace(element);
const root = ReactDOM.createRoot(element);
root.render(
  <React.StrictMode>
      <App />
  </React.StrictMode>
);