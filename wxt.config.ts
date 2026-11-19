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
    permissions: ['storage'],
  },
});
