// Nodevision/ApplicationSystem/Instrumentation/client/DeviceManagerView.mjs
// This view describes registered device instances and their observed state without granting permissions or assuming that browser-discovered endpoints are physical. It updates when the registry changes and explains the deployment policy separately from device compatibility.
export function createDeviceManagerView(service, document, canUseMicrophone) {
  const list = document.getElementById('devices'); let disposed = false;
  function render() {
    if (disposed) return;
    list.replaceChildren();
    for (const { descriptor, state } of service.consumer.list()) {
      const item = document.createElement('li'), browser = descriptor.identity.providerId === 'browser.media';
      const channels = descriptor.channels.map(channel => {
        const capabilities = channel.capabilities.map(capability => `${capability.id} (${capability.support})`).join(', ') || 'no capabilities';
        return `${channel.id}: ${channel.direction}, ${channel.representation.kind}${channel.unit ? ` ${channel.unit}` : ''}, ${capabilities}`;
      }).join('; ');
      const policy = browser ? (canUseMicrophone() ? 'browser endpoint; separate review required' : 'browser endpoint; physical capture prohibited by launch policy') : descriptor.origin === 'physical' ? 'physical compatibility and deployment unverified' : 'virtual laboratory; no physical hardware';
      item.textContent = `${descriptor.name || 'Unnamed endpoint'} · origin ${descriptor.origin} · ${state.availability}, ${state.connection}, ${state.operation} · authorization ${state.authorization} · ${channels || 'no channels'} · ${policy}`;
      list.append(item);
    }
    if (!list.childElementCount) { const item = document.createElement('li'); item.textContent = 'No registered endpoints.'; list.append(item); }
  }
  const unsubscribe = service.consumer.subscribe(render); render();
  return Object.freeze({ render, dispose() { if (disposed) return; disposed = true; unsubscribe(); } });
}
