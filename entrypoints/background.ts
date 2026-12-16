import { registerPanelMessageRouter } from '@/features/page-connection/background/messageRouter';
import { registerToolbarButton } from '@/features/page-connection/background/toolbarButton';

export default defineBackground(() => {
  // Listeners must be registered synchronously so a woken service worker
  // receives the message that woke it.
  registerPanelMessageRouter();
  registerToolbarButton();
});
