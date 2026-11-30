// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/platform.mjs
// This module selects an explicitly supported Notebook filesystem adapter for the current operating system. It refuses unsupported systems instead of falling back to weaker pathname operations.
import { linuxPersistenceAdapter } from './linux/adapter.mjs';

// Future platforms must register a reviewed adapter and run the shared contract suite.
export function persistenceAdapterForPlatform(platform = process.platform) {
  if (platform === 'linux') return linuxPersistenceAdapter;
  throw Object.assign(new Error(`Notebook persistence is unsupported on ${platform}`), { code: 'UNSUPPORTED_PERSISTENCE_PLATFORM' });
}
