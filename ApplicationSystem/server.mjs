// Nodevision/ApplicationSystem/server.mjs
// This file initializes the Nodevision Express application and wires core middleware, static asset serving, authentication, and API routes into a single server entry point.

import "./server/nodeWebApiCompat.mjs";
import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import favicon from 'serve-favicon';
import { createProxyMiddleware } from 'http-proxy-middleware';
import cookieParser from 'cookie-parser';
import { requestSizeError } from './server/middleware/requestSizeError.mjs';

import * as AuthService from './Auth/AuthService.mjs';
import { ensureDefaultAdminAccount } from './Auth/userStore.mjs';
import { ensureDeviceIdentity } from './Sync/DeviceIdentity.mjs';

import { createServerContext, ensureServerDirectories } from './shared/serverContext.mjs';

import { createPhpProxyOptions } from "./server/phpProxy.mjs";
import { loadRoutes } from "./server/dynamicRoutes.mjs";
import { arduinoSketchGuard, arduinoLibraryNameGuard } from "./server/middleware/arduinoSketchGuard.mjs";
import { installHardwareEndpointGuards } from "./server/middleware/hardwareEndpointGuard.mjs";
import { identityMiddleware, requireAuthentication } from "./server/middleware/authIdentity.mjs";
import { notebookSaveGuard } from "./server/middleware/notebookSaveGuard.mjs";
import { registerAuthRoutes } from "./server/routes/authRoutes.mjs";

import { registerNotebookRoutes } from "./server/routes/notebookRoutes.mjs";
import { applyAuthoredDocumentPolicy } from "./server/middleware/authoredDocumentPolicy.mjs";
import { registerGraphExtras } from "./server/routes/graphExtras.mjs";
import { registerGamepadRoutes } from "./server/routes/gamepadRoutes.mjs";
import { registerSoundSettingsRoutes } from "./server/routes/soundSettingsRoutes.mjs";
import { registerAppStylesRoutes } from "./server/routes/appStylesRoutes.mjs";
import { registerWorldRoutes } from "./server/routes/worldRoutes.mjs";
import { registerAssetDownloadRoutes } from "./server/routes/assetDownloadRoutes.mjs";
import { registerMetaWorldAssetRoutes } from "./server/routes/metaWorldAssetRoutes.mjs";
import { requireLanViewPermission } from "./routes/api/lanCooperationRoutes.js";
import { registerPeerRoutes } from "./server/routes/peerRoutes.mjs";
import { registerSyncPanelRoutes } from "./server/routes/syncPanelRoutes.mjs";
import { registerBrokerRoutes } from "./server/routes/brokerRoutes.mjs";
import { createDesktopOpenState, registerDesktopOpenRoutes } from "./Desktop/DesktopOpenHandler.mjs";
import { registerTerrainRoutes } from "./server/routes/terrainRoutes.mjs";
import { registerResourcePathRoutes } from "./server/routes/resourcePathRoutes.mjs";
import { registerHtmlScoreCopyRoutes } from "./server/routes/htmlScoreCopyRoutes.mjs";
import { registerHtmlImageTicketRoutes } from "./server/routes/htmlImageTickets.mjs";
import { registerHtmlImagePreviews } from "./server/routes/htmlImagePreviews.mjs";
import { registerDocumentMediaTickets } from "./server/routes/documentMediaTickets.mjs";
import { registerPublishedMidiRoutes } from "./server/routes/publishedMidiRoutes.mjs";
import { registerSectionalMapRoutes } from "./server/routes/sectionalMapRoutes.mjs";
import { registerSpeechRoutes } from "./server/routes/speechRoutes.mjs";
import { registerHandwritingOcrTrainingRoutes } from "./server/routes/handwritingOcrTrainingRoutes.mjs";
import { registerStrokeHandwritingRecognitionRoutes } from "./server/routes/strokeHandwritingRecognitionRoutes.mjs";
import { registerPhoneImportRoutes } from "./server/routes/phoneImportRoutes.mjs";
import { registerNativeHandwritingRoutes } from "./server/handwriting/NativeHandwritingRoutes.mjs";
import { createServerPerformanceOperation } from "./server/performanceDiagnostics.mjs";
import { installNotebookMutationGuards } from "./server/middleware/notebookMutationGuard.mjs";
import { startWorkspaceHandoff, registerWorkspaceHandoffRoutes } from './Instrumentation/handoff/WorkspaceHandoff.mjs';
import { createBrowserMicrophoneSessions } from './Instrumentation/browser-microphone/BrowserMicrophoneSessions.mjs';
import { registerBrowserMicrophoneRoutes } from './Instrumentation/browser-microphone/BrowserMicrophoneRoutes.mjs';
import { startTrustedMicrophoneShell } from './Instrumentation/browser-microphone/TrustedMicrophoneShell.mjs';
import { resolveTrustedMicrophoneShell } from './core/trustedMicrophoneShellConfig.mjs';
import { registerWorkspaceUsbDiscoveryRoutes } from './Instrumentation/WorkspaceUsbDiscovery.mjs';

export default async function createApp(runtimeConfig = {}) {
  const perf = createServerPerformanceOperation("server app creation", { runtimeType: runtimeConfig.runtimeType });
  const ctx = createServerContext(runtimeConfig);
  ctx.host = runtimeConfig.host;
  ctx.port = runtimeConfig.port;
  ctx.actualPort = runtimeConfig.actualPort;
  // Programmatic service injection supports isolated application integration tests.
  if(runtimeConfig.arduinoServices)ctx.arduinoServices=runtimeConfig.arduinoServices;
  ensureServerDirectories(ctx);

  let deviceIdentity;
  try {
    deviceIdentity = await ensureDeviceIdentity({ runtimeRoot: ctx.runtimeRoot });
    perf.mark("device-identity");
    console.log('Device identity:', { deviceId: deviceIdentity.deviceId, deviceName: deviceIdentity.deviceName });
  } catch (err) {
    console.error('Failed to initialize device identity:', err);
    throw err;
  }

  try {
    await ensureDefaultAdminAccount();
    perf.mark("auth-bootstrap");
  } catch (err) {
    console.error('Failed to bootstrap authentication data:', err);
  }

  const NOTEBOOK_DIR = ctx.notebookDir;
  const USER_SETTINGS_DIR = ctx.userSettingsDir;
  const SHARED_DATA_DIR = ctx.sharedDataDir;
  const PUBLIC_DIR = ctx.publicDir;
  const APP_LAYOUTS_DIR = path.resolve(PUBLIC_DIR, '..', 'Layouts');
  const NODE_MODULES_DIR = ctx.nodeModulesDir;

  const desktopOpenState = runtimeConfig.desktopOpenState || await createDesktopOpenState({
    notebookDir: ctx.notebookDir,
    argv: runtimeConfig.desktopOpenArgs || [],
  });

  const app = express();

  // This opt-in path is under development. The default workspace and the
  // existing microphone workflow remain unchanged until shell qualification.
  const microphoneShell = resolveTrustedMicrophoneShell({ runtimeSetting: runtimeConfig.trustedMicrophoneShell })
    ? await startTrustedMicrophoneShell() : null;
  if (microphoneShell) app.get('/', (req, res, next) => {
    const host = req.get('host') || '';
    if (req.get('sec-fetch-dest') !== 'document' || !/^(?:localhost|127\.0\.0\.1):[0-9]{1,5}$/i.test(host) || req.protocol !== 'http') return next();
    res.set('Cache-Control', 'no-store'); return res.redirect(303, microphoneShell.launch(`http://${host}`));
  });

  // Middleware setup (configure body size limits first)
  app.use('/api/handwriting/native', express.json({ limit: '2mb' }));
  app.use('/api/instrumentation/handoff', express.json({ limit: '16kb' }));
  app.use('/api/instrumentation/browser-microphone', express.json({ limit: '16kb' }));
  app.use('/api/instrumentation/usb-identification', express.json({ limit: '2kb' }));
  app.use('/api/instrumentation/afg-simulation', express.json({ limit: '400kb' }));
  app.use('/api/instrumentation/usb-afg-output', express.json({ limit: '400kb' }));
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ limit: '50mb', extended: true }));
  app.use(requestSizeError);
  app.use(cookieParser());
  app.use((err, req, res, next) => {
    if (err?.type === "entity.parse.failed") {
      console.warn("[request-json] Invalid JSON body", { path: req.path });
      return res.status(400).json({ error: "Invalid JSON request body" });
    }
    return next(err);
  });

  app.use(identityMiddleware(AuthService));
  const instrumentationHandoff = await startWorkspaceHandoff();
  const browserMicrophoneSessions = createBrowserMicrophoneSessions();
  const usbDiscovery = registerWorkspaceUsbDiscoveryRoutes(app);
  app.locals.dispose = async () => { await ctx.disposeArduino?.(); await usbDiscovery.dispose(); await instrumentationHandoff?.close(); await browserMicrophoneSessions.dispose(); await microphoneShell?.close(); };
  registerWorkspaceHandoffRoutes(app, instrumentationHandoff);
  registerBrowserMicrophoneRoutes(app, browserMicrophoneSessions, { shell: microphoneShell });
  const serveHtmlImagePreview = registerHtmlImagePreviews(app, ctx);
  registerAuthRoutes(app, AuthService);
  // Capability reads authenticate their issuing session internally; register before
  // generic /api routers that require a cookie on every incoming request.
  registerHtmlImageTicketRoutes(app, ctx, AuthService);
  registerDocumentMediaTickets(app, ctx, AuthService);
  registerPeerRoutes(app, ctx);
  registerSyncPanelRoutes(app, ctx);
  registerBrokerRoutes(app, ctx);
  registerDesktopOpenRoutes(app, ctx, desktopOpenState); 
  registerHandwritingOcrTrainingRoutes(app, ctx);
  registerStrokeHandwritingRecognitionRoutes(app, ctx);
  registerNativeHandwritingRoutes(app, ctx);
  registerPhoneImportRoutes(app, ctx);


  installHardwareEndpointGuards(app);
  installNotebookMutationGuards(app, ctx);
  app.use(['/api/arduino-flash/verify', '/api/arduino-flash/upload'], arduinoSketchGuard(NOTEBOOK_DIR));
  app.use('/api/arduino-flash/libraries/install', arduinoLibraryNameGuard);
  app.use('/api/save', notebookSaveGuard(NOTEBOOK_DIR));
  await loadRoutes(app, ctx);
  perf.mark("dynamic-routes");

  app.use('/lib/monaco', express.static(path.join(PUBLIC_DIR, 'lib/monaco')));

  app.use('/php', createProxyMiddleware(createPhpProxyOptions(runtimeConfig)));
  app.use('/public/data', express.static(SHARED_DATA_DIR, { setHeaders: applyAuthoredDocumentPolicy }));
  app.use('/Layouts', express.static(APP_LAYOUTS_DIR, {
    etag: false,
    maxAge: 0,
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('.mjs') || filePath.endsWith('.js') || filePath.endsWith('.json')) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
      }
    }
  }));
  app.use(express.static(PUBLIC_DIR, {
    etag: false,
    maxAge: 0,
    setHeaders: (res, path) => {
      if (path.endsWith('.mjs') || path.endsWith('.js') || path.endsWith('.json')) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
      }
    }
  }));

  app.use('/vendor/monaco-editor', express.static(path.join(NODE_MODULES_DIR, 'monaco-editor')));
  app.use('/vendor/three', express.static(path.join(NODE_MODULES_DIR, 'three')));
  app.use('/vendor/cytoscape', express.static(path.join(NODE_MODULES_DIR, 'cytoscape')));
  app.use('/vendor/mathjax', express.static(path.join(NODE_MODULES_DIR, 'mathjax')));
  app.use('/vendor/vexflow', express.static(path.join(NODE_MODULES_DIR, 'vexflow')));
  app.use('/vendor/pdfjs', express.static(path.join(NODE_MODULES_DIR, 'pdfjs-dist')));
  app.use('/vendor/tesseract.js', express.static(path.join(NODE_MODULES_DIR, 'tesseract.js')));
  app.use('/vendor/layout-base', express.static(path.join(NODE_MODULES_DIR, 'layout-base')));
  app.use('/vendor/cytoscape-expand-collapse', express.static(path.join(NODE_MODULES_DIR, 'cytoscape-expand-collapse')));
  app.use('/vendor/cytoscape-fcose', express.static(path.join(NODE_MODULES_DIR, 'cytoscape-fcose')));
  app.use('/vendor/cose-base', express.static(path.join(NODE_MODULES_DIR, 'cose-base')));
  app.use('/vendor/requirejs', express.static(path.join(NODE_MODULES_DIR, 'requirejs')));
  app.use('/vendor/babel', express.static(path.join(PUBLIC_DIR, 'vendor/babel')));
  app.use('/vendor/react', express.static(path.join(PUBLIC_DIR, 'vendor/react')));
  app.use('/UserSettings', express.static(USER_SETTINGS_DIR, { setHeaders: applyAuthoredDocumentPolicy }));
  app.use('/Notebook', requireAuthentication, requireLanViewPermission(ctx), serveHtmlImagePreview, express.static(NOTEBOOK_DIR, { setHeaders: applyAuthoredDocumentPolicy }));
  app.use(favicon(path.join(PUBLIC_DIR, 'favicon.ico')));

  registerNotebookRoutes(app, ctx);
  registerGraphExtras(app, ctx);
  registerGamepadRoutes(app, ctx);
  registerSoundSettingsRoutes(app, ctx);
  registerAppStylesRoutes(app, ctx);
  registerMetaWorldAssetRoutes(app, ctx);
  registerAssetDownloadRoutes(app, ctx);
  registerWorldRoutes(app, ctx);
  registerTerrainRoutes(app, ctx);
  registerResourcePathRoutes(app, ctx);
  registerPublishedMidiRoutes(app, ctx);
  registerHtmlScoreCopyRoutes(app, ctx);
  registerSectionalMapRoutes(app, ctx);
  registerSpeechRoutes(app, ctx);
  perf.mark("static-and-registered-routes");

  perf.end({ success: true });
  return app;
}
