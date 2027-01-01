// client/src/components/app/common/Notices/NoticeProvider.test.js
// A notice a screen sends is drawn, goes away by itself or when closed, and a failure stays.

// render() below is react-dom's own (a root's), not Testing Library's, which this project doesn't use
/* eslint-disable testing-library/no-unnecessary-act, testing-library/no-render-in-setup */

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeProvider } from 'styled-components';

import { theme } from '../../../../styles/app/theme';
import { NoticeProvider, useNotifications } from './NoticeProvider';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: key => key }) }));

let container;
let root;
let notices;

function Screen() {
  notices = useNotifications();
  return null;
}

const shown = () => [...container.querySelectorAll('[role=status], [role=alert]')].map(e => e.textContent);

beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<ThemeProvider theme={theme}><NoticeProvider><Screen /></NoticeProvider></ThemeProvider>));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});

describe('notices', () => {
  it('draws what a screen sends, and takes it away after a while', () => {
    act(() => { notices.showNotification({ type: 'success', message: 'Asset moved' }); });
    expect(shown()).toEqual(['Asset moved']);
    act(() => { vi.advanceTimersByTime(4100); });
    expect(shown()).toEqual([]);
  });

  it('keeps a failure until it is closed, and says it as an alert', () => {
    act(() => { notices.showNotification({ type: 'error', message: 'Could not save' }); });
    act(() => { vi.advanceTimersByTime(60000); });
    expect(container.querySelector('[role=alert]').textContent).toBe('Could not save');
    act(() => { container.querySelector('button').click(); });
    expect(shown()).toEqual([]);
  });

  it('shows the latest four when many arrive at once', () => {
    act(() => { [1, 2, 3, 4, 5, 6].forEach(n => notices.showNotification({ type: 'error', message: `Failure ${n}` })); });
    expect(shown()).toEqual(['Failure 3', 'Failure 4', 'Failure 5', 'Failure 6']);
  });

  it('ignores a call with no message, and one that passes a string by mistake', () => {
    act(() => { notices.showNotification({ type: 'info' }); notices.showNotification('Saved'); });
    expect(shown()).toEqual([]);
  });

  it('does nothing, without failing, on a screen drawn outside the app', () => {
    let outside;
    function Lone() { outside = useNotifications(); return null; }
    const box = document.createElement('div');
    const lone = createRoot(box);
    act(() => lone.render(<Lone />));
    expect(outside.showNotification({ type: 'info', message: 'x' })).toBeNull();
    act(() => lone.unmount());
  });
});
