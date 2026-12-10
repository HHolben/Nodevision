// Explicit passive USBTMC sysfs listing; no instrument is opened or queried.
import { createLinuxUsbTmcDiscovery } from '../../ApplicationSystem/Instrumentation/LinuxUsbTmcDiscovery.mjs';

if (process.argv.length !== 2) throw Error('Usage: node scripts/instrumentation/list_dpo2004b_usb.mjs');
const discovery = createLinuxUsbTmcDiscovery();
try {
  const observations = await discovery.refresh(), matches = [];
  for (const candidate of observations.filter(item => item.vendor === '0699' && item.product === '039b')) {
    const item = await discovery.resolve(candidate.id);
    matches.push({ node: item.node, vendor: item.vendor, product: item.product, serial: item.serial, manufacturer: item.manufacturer, model: item.model, driver: item.driver,
      limitation: 'Sysfs metadata is not a successful instrument identification or permission check.' });
  }
  console.log(JSON.stringify({ purpose: 'passive DPO2004B USBTMC observations', matches }, null, 2));
} catch (error) { console.error(`USBTMC listing failed: ${error.message}`); process.exitCode = 1; }
finally { discovery.dispose(); }
