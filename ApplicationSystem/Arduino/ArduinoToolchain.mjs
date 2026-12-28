// Application-owned Arduino CLI configuration and isolated compilation jobs.
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomBytes, createHash } from 'node:crypto';
import { assertIoTFirmwareCurrent } from '../public/PanelInstances/EditorPanels/GraphicalEditors/IoTFirmwareConsistency.mjs';

const execFileAsync = promisify(execFile);
const RETENTION_MS = 10 * 60 * 1000;
const FQBN = /^[A-Za-z0-9_.-]+:[A-Za-z0-9_.-]+:[A-Za-z0-9_.-]+$/;
const MAX_SOURCE = 1024 * 1024;

export function resolveArduinoToolchain(ctx, environment = process.env) {
  const bundled = path.join(ctx.applicationSystemRoot, 'bin', process.platform === 'win32' ? 'arduino-cli.exe' : 'arduino-cli');
  const persistent = path.join(ctx.userDataDir, 'Arduino');
  const cached = path.join(ctx.runtimeRoot, 'node_modules', '.cache', 'nv-arduino');
  const data = environment.NODEVISION_ARDUINO_DATA_DIR || environment.ARDUINO_DIRECTORIES_DATA ||
    (existsSync(path.join(persistent, 'data', 'packages')) ? path.join(persistent, 'data') : existsSync(path.join(cached, 'data', 'packages')) ? path.join(cached, 'data') : path.join(persistent, 'data'));
  return {
    cli: environment.ARDUINO_CLI || (existsSync(bundled) ? bundled : 'arduino-cli'),
    data,
    downloads: environment.ARDUINO_DIRECTORIES_DOWNLOADS || (data === path.join(cached, 'data') ? path.join(cached, 'downloads') : path.join(persistent, 'downloads')),
    user: environment.ARDUINO_DIRECTORIES_USER || path.join(persistent, 'sketchbook'),
    persistent,
  };
}

function publicError(error) {
  if (error?.code === 'ENOENT') return 'Arduino CLI was not found. Configure ARDUINO_CLI or install the bundled executable.';
  if (error?.killed || error?.signal === 'SIGTERM') return 'Arduino CLI did not respond in time. Check the installation and package configuration, then refresh.';
  if (error?.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') return 'Arduino CLI inventory is too large. Check the installed board packages.';
  if (error?.stderr) return `Arduino CLI failed: ${String(error.stderr).trim().slice(0,800)}`;
  return error?.message || 'Arduino toolchain operation failed.';
}
function scrub(text, source) {
  let output = String(text || '');
  // Compiler diagnostics can echo source lines, including passwords. Remove
  // complete source fragments before returning output to the UI or logs.
  for (const line of source.split(/\r?\n/)) {
    for (const literal of line.matchAll(/"((?:\\.|[^"\\\r\n])*)"/g)) {
      if (literal[0].length >= 5) output=output.split(literal[0]).join('"[redacted]"');
      if (literal[1].length >= 6 && /password|passphrase|secret|token|api[_-]?key|ssid|wifi\s*\.\s*begin/i.test(line)) output=output.split(literal[1]).join('[redacted]');
    }
  }
  return output.replace(/^\s*\d+\s*\|.*$/gm, '[source line omitted]').replace(/\x1b\[[0-9;]*m/g, '');
}
function validSource(source) {
  if (typeof source !== 'string' || !source.trim() || Buffer.byteLength(source, 'utf8') > MAX_SOURCE || source.includes('\0')) throw Error('The sketch must contain up to 1 MiB of text.');
}
function selectedBoard(fqbn, boards, environmentId) {
  if (typeof fqbn !== 'string' || !FQBN.test(fqbn)) throw Error('Select a valid board FQBN.');
  const board = boards.find(item => item.fqbn === fqbn && (!environmentId || item.environmentId === environmentId));
  if (!board) throw Error('The selected board is not installed. Install its Arduino core in the configured package directory.');
  return board;
}

// Capture every binary referenced by the classic ESP32 upload recipe.
export async function arduinoArtifactHashes(job, config) {
  const names=['Sketch.ino.bin','Sketch.ino.bootloader.bin','Sketch.ino.partitions.bin'];
  const paths=names.map(name=>path.join(job.build,name));
  paths.push(path.join(config.data,'packages','esp32','hardware','esp32',job.board.coreVersion,'tools','partitions','boot_app0.bin'));
  return Promise.all(paths.map(async file=>{const st=await fs.lstat(file);if(!st.isFile() || st.isSymbolicLink())throw Error('A compiled firmware artifact is missing or unsafe.');return createHash('sha256').update(await fs.readFile(file)).digest('hex');}));
}

export function createArduinoToolchain(ctx, options = {}) {
  const config = resolveArduinoToolchain(ctx, options.environment || process.env), jobs = new Map();
  const baseEnv = options.environment || process.env;
  const run = options.execFile || execFileAsync, spawnProcess = options.spawn || spawn;
  const envFor = candidate => ({...baseEnv, ARDUINO_DIRECTORIES_DATA:candidate.data, ARDUINO_DIRECTORIES_DOWNLOADS:candidate.downloads, ARDUINO_DIRECTORIES_USER:candidate.user});
  async function command(args, candidate) {
    try { const result = await run(config.cli, args, { env:candidate ? envFor(candidate) : baseEnv, timeout:45000, maxBuffer:64 * 1024 * 1024 }); return String(result.stdout || ''); }
    catch (error) { throw Error(publicError(error)); }
  }
  async function candidates() {
    let configured={};
    try { configured=JSON.parse(await command(['config','dump','--format','json'])).config?.directories || {}; } catch { /* CLI diagnostics are reported by inventory. */ }
    const home=baseEnv.HOME || os.homedir();
    const defaultData=process.platform==='darwin'?path.join(home,'Library','Arduino15'):process.platform==='win32'?path.join(baseEnv.LOCALAPPDATA || path.join(home,'AppData','Local'),'Arduino15'):path.join(home,'.arduino15');
    const userData=configured.data || defaultData;
    const explicit=baseEnv.NODEVISION_ARDUINO_DATA_DIR || baseEnv.ARDUINO_DIRECTORIES_DATA;
    const choices=[
      ...(explicit?[{...config,data:explicit,label:'Explicit configuration'}]:[]),
      {...config,data:userData,downloads:baseEnv.ARDUINO_DIRECTORIES_DOWNLOADS || configured.downloads || path.join(userData,'staging'),user:baseEnv.ARDUINO_DIRECTORIES_USER || configured.user || path.join(home,'Arduino'),label:'Arduino CLI user installation'},
      {...config,data:path.join(config.persistent,'data'),downloads:path.join(config.persistent,'downloads'),user:path.join(config.persistent,'sketchbook'),label:'Nodevision managed'},
      {...config,data:path.join(ctx.runtimeRoot,'node_modules','.cache','nv-arduino','data'),downloads:path.join(ctx.runtimeRoot,'node_modules','.cache','nv-arduino','downloads'),user:path.join(config.persistent,'sketchbook'),label:'Nodevision development cache'},
    ];
    const seen=new Set();return choices.filter(c=>{c.data=path.resolve(c.data);c.id=createHash('sha256').update(c.data).digest('hex').slice(0,16);if(seen.has(c.data))return false;seen.add(c.data);return c.data===path.resolve(config.data) || existsSync(path.join(c.data,'packages'));});
  }
  async function serialConfig(environmentId) {
    const available=await candidates();
    const preferred=environmentId ? available.find(item=>item.id===environmentId) : null;
    const selected=preferred || (baseEnv.NODEVISION_ARDUINO_DATA_DIR || baseEnv.ARDUINO_DIRECTORIES_DATA ? available[0] : available.find(item=>item.label==='Arduino CLI user installation') || available[0]);
    if(!selected)throw Error('The selected Arduino installation is unavailable. Select it again in Board Manager.');
    return {...selected,env:envFor(selected)};
  }
  async function serialConfigs(environmentId) {
    const available=await candidates(), selected=await serialConfig(environmentId);
    const user=available.find(item=>item.label==='Arduino CLI user installation' && item.id!==selected.id);
    const fallback=user?{...user,env:envFor(user)}:null;
    const hasMonitor=item=>existsSync(path.join(item.data,'packages','builtin','tools','serial-monitor'));
    if(fallback && !hasMonitor(selected) && hasMonitor(fallback))return [fallback,selected];
    return [selected,...(fallback?[fallback]:[])];
  }
  async function inventory() {
    const version=(await command(['version'])).trim(), environments=[], boards=[], cores=[];
    for(const candidate of await candidates()) {
      try {
        const [all,coreJson]=await Promise.all([command(['board','listall','--format','json'],candidate),command(['core','list','--format','json'],candidate)]);
        const parsed=JSON.parse(all), coreData=JSON.parse(coreJson), coreList=Array.isArray(coreData)?coreData:(coreData.platforms || []);
        const installed=new Map(coreList.filter(core=>core.installed_version || core.installedVersion).map(core=>[core.id,{version:core.installed_version || core.installedVersion,manufacturer:core.maintainer || ''}]));
        for(const core of coreList) if(installed.has(core.id)) cores.push({id:core.id,version:installed.get(core.id).version,maintainer:core.maintainer || '',environmentId:candidate.id});
        const found=(Array.isArray(parsed)?parsed:(parsed.boards || [])).flatMap(item=>{
          if(!FQBN.test(item.fqbn || ''))return [];
          const id=item.platform?.metadata?.id || item.fqbn.split(':').slice(0,2).join(':'), foundCore=installed.get(id), release=item.platform?.release;
          const coreVersion=foundCore?.version || (release?.installed ? release.version : '');
          if(!coreVersion)return [];
          const uploadSupported=item.fqbn==='esp32:esp32:esp32' && ['2.0.17','3.3.8'].includes(coreVersion);
          return [{fqbn:item.fqbn,name:item.name,manufacturer:foundCore?.manufacturer || item.platform?.metadata?.maintainer || '',core:id,coreVersion,environmentId:candidate.id,environmentLabel:candidate.label,uploadSupported}];
        });
        boards.push(...found);environments.push({id:candidate.id,label:candidate.label,dataDirectory:candidate.data,boards:found.length,ok:true});
      } catch(error) {environments.push({id:candidate.id,label:candidate.label,dataDirectory:candidate.data,boards:0,ok:false,error:error.message});}
    }
    return {version,cli:config.cli,boards,cores,environments,dataDirectory:config.data,persistentDirectory:config.persistent};
  }
  async function disposeJob(job) {
    if (job.timer) clearTimeout(job.timer);
    jobs.delete(job.id);
    await fs.rm(job.directory, { recursive:true, force:true }).catch(() => {});
  }
  function getJob(id, owner) {
    const job = jobs.get(id);
    if (!job || !owner || job.owner !== owner) throw Error('Compilation job was not found or has expired.');
    return job;
  }
  function snapshot(job) { return { id:job.id, status:job.status, output:scrub(job.output, job.source), board:job.board, uploadSpeed:job.uploadSpeed, digest:job.digest, exitCode:job.exitCode, error:job.error, createdAt:job.createdAt }; }
  async function compile({ owner, source, fqbn, environmentId, uploadSpeed=115200 }) {
    if (!owner) throw Error('Authentication is required.');
    validSource(source);
    if(![115200,230400,460800,921600].includes(uploadSpeed))throw Error('Select a supported upload speed.');
    await assertIoTFirmwareCurrent(source, async bytes=>createHash('sha256').update(bytes).digest('hex'));
    const board = selectedBoard(fqbn, (await inventory()).boards, environmentId);
    const jobConfig=(await candidates()).find(item=>item.id===board.environmentId);
    if(!jobConfig)throw Error('The selected Arduino environment is no longer available.');
    const env=envFor(jobConfig);
    if ([...jobs.values()].filter(job=>job.owner === owner && job.status === 'running').length >= 2) throw Error('Two compilations are already running. Cancel one before starting another.');
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'nodevision-arduino-'));
    try {
      const sketch = path.join(directory, 'Sketch'), build = path.join(directory, 'build');
      await fs.mkdir(sketch); await fs.mkdir(build);
      await fs.writeFile(path.join(sketch, 'Sketch.ino'), source, { mode:0o600 });
      const id = randomBytes(24).toString('hex'), digest = createHash('sha256').update(source, 'utf8').digest('hex');
      const job = { id, owner, source, digest, board, config:jobConfig, uploadSpeed, directory, build, sketch, status:'running', output:'Preparing Arduino sketch...\nResolving board configuration...\nCompiling...\n', error:'', exitCode:null, createdAt:Date.now() };
      jobs.set(id, job);
      const boardOptions = fqbn==='esp32:esp32:esp32' ? ['--board-options',`UploadSpeed=${uploadSpeed}`] : [];
      job.done=new Promise(resolve=>{job.finish=resolve;});
      const child = spawnProcess(config.cli, ['compile','--fqbn',fqbn,...boardOptions,'--warnings','all','--jobs','2','--build-path',build,sketch], { env, cwd:directory, detached:process.platform !== 'win32', stdio:['ignore','pipe','pipe'] });
      job.child = child;
      const append = chunk => { job.output = (job.output + String(chunk)).slice(-1024 * 1024); };
      child.stdout?.on('data', append); child.stderr?.on('data', append);
      child.once('error', error => { job.error=publicError(error); job.status='failed'; });
      child.once('close', async code => {
        job.exitCode=code;clearTimeout(job.killTimer);job.child=null;
        if (job.status === 'running' && code === 0 && job.board.uploadSupported) {
          try {job.artifactHashes=await arduinoArtifactHashes(job,job.config || config);} catch(error) {job.error=error.message;job.status='failed';}
        }
        if (job.status === 'running') job.status=code === 0 ? 'completed' : 'failed';
        job.output += `\nCompilation ${job.status}.\n`;
        job.output=scrub(job.output, source); job.source='';
        job.timer=setTimeout(() => { void disposeJob(job); }, RETENTION_MS); job.timer.unref?.();job.finish();
      });
      return snapshot(job);
    } catch (error) { await fs.rm(directory, { recursive:true, force:true }); throw error; }
  }
  function cancel(id, owner) {
    const job=getJob(id,owner);
    if (job.status !== 'running' || !job.child) throw Error('The compilation is no longer running.');
    job.status='cancelled';
    const child=job.child;
    const kill=signal=>{try {if(process.platform!=='win32' && child.pid)process.kill(-child.pid,signal);else child.kill(signal);} catch {try{child.kill(signal);}catch{}}};
    kill('SIGTERM');job.killTimer=setTimeout(()=>kill('SIGKILL'),2000);job.killTimer.unref?.();
    return snapshot(job);
  }
  function completedJob(id, owner) {
    const job=getJob(id,owner);
    if (job.status !== 'completed') throw Error('A successful, current compilation is required.');
    return job;
  }
  async function dispose() {
    for (const job of jobs.values()) if(job.status==='running' && job.child) {try {cancel(job.id,job.owner);} catch { /* Already stopped. */ }}
    await Promise.all([...jobs.values()].map(async job=>{if(job.done) await new Promise(resolve=>{const timer=setTimeout(resolve,5000);timer.unref?.();job.done.finally(()=>{clearTimeout(timer);resolve();});});await disposeJob(job);}));
  }
  return Object.freeze({ inventory, compile, cancel, job:(id,owner)=>snapshot(getJob(id,owner)), completedJob, dispose, config, serialConfig, serialConfigs });
}
