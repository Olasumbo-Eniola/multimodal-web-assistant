import { startPageAgent } from '@/features/page-connection/agent/pageAgent';

// Unlisted script: built to /page-agent.js and injected on demand with
// `scripting.executeScript`, so the extension needs no install-time access to
// every site.
export default defineUnlistedScript(() => {
  startPageAgent();
});
