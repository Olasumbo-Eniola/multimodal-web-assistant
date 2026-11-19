export default defineBackground(async () => {
  await browser.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((error: unknown) => {
      console.error('Unable to configure the side panel behavior.', error);
    });
});
