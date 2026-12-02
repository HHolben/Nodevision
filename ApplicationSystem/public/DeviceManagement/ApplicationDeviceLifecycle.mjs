// Nodevision/ApplicationSystem/public/DeviceManagement/ApplicationDeviceLifecycle.mjs
// This module initializes one application-owned device service and releases it when the browser page is actually discarded.

import { createApplicationDeviceService } from './ApplicationDeviceService.mjs';
import { createPublicDeviceInformation } from './PublicDeviceInformation.mjs';

let service;
let publicInformation;
let owner;
let onPageHide;

export function initializeApplicationDeviceService(environment = globalThis) {
  if (service) return publicInformation;
  service = createApplicationDeviceService(environment);
  publicInformation = createPublicDeviceInformation(service.consumer);
  owner = environment;
  onPageHide = event => { if (!event.persisted) disposeApplicationDeviceService(); };
  owner.addEventListener?.('pagehide', onPageHide);
  return publicInformation;
}

export function getApplicationDeviceConsumer() {
  return publicInformation || null;
}

export function disposeApplicationDeviceService() {
  if (!service) return;
  owner?.removeEventListener?.('pagehide', onPageHide);
  service.dispose();
  service = undefined; publicInformation = undefined; owner = undefined; onPageHide = undefined;
}
