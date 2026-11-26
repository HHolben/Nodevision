// Nodevision/ApplicationSystem/public/panels/toolbarWidgetsAsyncTestFixture.mjs
// This test fixture rejects an asynchronous toolbar widget initialization so the loader's error handling can be verified.
export async function initToolbarWidget() {
  await Promise.resolve();
  throw Error('Synthetic widget initialization failure.');
}
