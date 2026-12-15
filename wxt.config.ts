import { readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { defineConfig } from 'wxt';

const pdfJsPackage = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));

// See https://wxt.dev/api/reference/wxt/interfaces/inlineconfig.html
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  hooks: {
    'build:publicAssets': async (_, files) => {
      // Keep the worker and its text decoding data inside the extension.
      files.push(
        { absoluteSrc: join(pdfJsPackage, 'build/pdf.worker.min.mjs'), relativeDest: 'pdfjs/pdf.worker.min.mjs' },
        { absoluteSrc: join(pdfJsPackage, 'LICENSE'), relativeDest: 'pdfjs/LICENSE' },
      );
      for (const directory of ['cmaps', 'standard_fonts']) {
        for (const name of await readdir(join(pdfJsPackage, directory))) {
          files.push({
            absoluteSrc: join(pdfJsPackage, directory, name),
            relativeDest: `pdfjs/${directory}/${name}`,
          });
        }
      }
    },
  },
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
