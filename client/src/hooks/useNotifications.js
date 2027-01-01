// client/src/hooks/useNotifications.js
// The short line a screen shows after an action ("Saved", "That failed: ..."):
//   const { showNotification } = useNotifications();
//   showNotification({ type: 'success', message });
// The app draws them in one place: components/app/common/Notices/NoticeProvider.js.

export { useNotifications } from '../components/app/common/Notices/NoticeProvider';
