// Keep the real document session and save protocol while avoiding unrelated
// browser toolbar initialization in the Node document-lifecycle test.
export function resolve(specifier, context, next) {
  if (specifier === '/panels/createToolbar.mjs') return {url:'data:text/javascript,export function updateToolbarState() {}',shortCircuit:true};
  return next(specifier,context);
}
