import { registerPanelMessageRouter } from '@/features/page-connection/background/messageRouter';

export default defineBackground(() => {
  // Listeners must be registered synchronously so a woken service worker
  // receives the message that woke it.
  registerPanelMessageRouter();

  browser.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((error: unknown) => {
      console.error('Unable to configure the side panel behavior.', error);
    });
});
