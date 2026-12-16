import { panelReconnectEvent } from '@/shared/messaging/protocol';

export interface ToolbarButtonDeps {
  openPanel: (windowId: number) => Promise<void>;
  notifyPanel: (message: unknown) => Promise<unknown>;
}

export function handleToolbarButton(windowId: number, deps: ToolbarButtonDeps): void {
  // Chrome only lets the panel open during the press itself, so nothing may be awaited first.
  deps.openPanel(windowId).catch((error: unknown) => {
    console.error('Unable to open the side panel.', error);
  });
  // Fails harmlessly when the panel was closed: a newly opened panel connects by itself.
  deps.notifyPanel(panelReconnectEvent(windowId)).catch(() => undefined);
}

/**
 * Letting Chrome open the panel from the button (openPanelOnActionClick)
 * does not give the extension access to the tab, so the extension handles
 * the press itself.
 */
export function registerToolbarButton(): void {
  browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch((error: unknown) => {
    console.error('Unable to configure the side panel behavior.', error);
  });

  browser.action.onClicked.addListener((tab) => {
    handleToolbarButton(tab.windowId, {
      openPanel: (id) => browser.sidePanel.open({ windowId: id }),
      notifyPanel: (message) => browser.runtime.sendMessage(message),
    });
  });
}
