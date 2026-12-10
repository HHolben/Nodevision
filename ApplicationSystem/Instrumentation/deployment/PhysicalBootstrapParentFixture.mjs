// Test-only launcher parent. No physical browser or device is used.
import { launchProtectedBrowser } from '../ProtectedBrowserLauncher.mjs';
const [root, browser, result] = process.argv.slice(2);
const launch = await launchProtectedBrowser({ browser, profileRoot: root, privateBootstrap: true, childEnvironment: { PATH: '/usr/bin:/bin', LANG: 'C', NV_RESULT: result } });
process.send({ profile: launch.profile, pid: launch.pid });
await launch.done;
