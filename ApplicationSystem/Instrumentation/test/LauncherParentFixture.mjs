// Nodevision/ApplicationSystem/Instrumentation/test/LauncherParentFixture.mjs
// This fixture reports an owned headless browser to a parent test before simulating launcher death.

import { launchProtectedBrowser } from '../ProtectedBrowserLauncher.mjs';

const launch = await launchProtectedBrowser({ browserArguments: ['--headless', '--disable-gpu', '--remote-debugging-port=0'], ...(process.argv[2] ? { profileRoot: process.argv[2] } : {}) });
process.send({ pid: launch.pid, profile: launch.profile, url: launch.url });
await launch.done;
