import { defineConfig } from 'wxt';

// See https://wxt.dev/api/reference/wxt/interfaces/inlineconfig.html
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Web Access Assistant',
    description:
      'An accessible multimodal assistant that helps screen reader users understand and navigate webpages.',
    action: {
      default_title: 'Open Web Access Assistant',
    },
    /*
     * Minimal permissions (see docs/PERMISSIONS.md):
     * - storage: settings.
     * - sidePanel: the assistant UI.
     * - activeTab + scripting: inject the page agent only into the tab where
     *   the user invoked the extension (toolbar button or shortcut).
     * - <all_urls> is optional and only requested when the user chooses
     *   "Allow on all sites" in the panel.
     */
    permissions: ['storage', 'sidePanel', 'activeTab', 'scripting'],
    optional_host_permissions: ['<all_urls>'],
    commands: {
      _execute_action: {
        suggested_key: { default: 'Alt+Shift+A' },
        description: 'Open Web Access Assistant on this page',
      },
    },
  },
});
