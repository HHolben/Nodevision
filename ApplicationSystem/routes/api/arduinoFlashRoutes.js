// Nodevision/ApplicationSystem/routes/api/arduinoFlashRoutes.js
// Arduino Flash routes keep board flashing, CLI discovery, and serial monitor IO on the server side.
// The browser panel only calls these APIs; it never reaches directly for local serial devices or shell commands.

import express from "express";
import path from "node:path";
import fs from "node:fs/promises";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import { EventEmitter } from "node:events";
import { createServerContext } from "../../shared/serverContext.mjs";
import { createArduinoToolchain, resolveArduinoToolchain } from "../../Arduino/ArduinoToolchain.mjs";
import { createArduinoUploadReviews } from "../../Arduino/ArduinoUploadReview.mjs";
import { createArduinoSerialReviews } from "../../Arduino/ArduinoSerialReview.mjs";
import { isWithin, normalizeClientPath } from "./fileSaveRoutes/paths.js";
import {
  isSerialDependencyUnavailable,
  loadSerialDependencies,
  serialUnavailablePayload,
} from "./serialDependencies.mjs";

const execFileAsync = promisify(execFile);
const BASE_CONTEXT = createServerContext();
const CLI_TIMEOUT_MS = 15_000;
const JOB_RETENTION_MS = 10 * 60 * 1000;
const MAX_SERIAL_BUFFER_LINES = 2000;

function arduinoCliCommand(ctx) {
  return resolveArduinoToolchain({ ...BASE_CONTEXT, ...ctx }).cli;
}

function normalizeNotebookRelativePath(value) {
  let cleaned = normalizeClientPath(value);
  if (cleaned.toLowerCase().startsWith("notebook/")) cleaned = cleaned.slice("Notebook/".length);
  return cleaned;
}

async function resolveNotebookIno(ctx, filePath) {
  const relativePath = normalizeNotebookRelativePath(filePath);
  if (!relativePath) throw new Error("No .ino file path was provided.");
  if (!relativePath.toLowerCase().endsWith(".ino")) throw new Error("Only .ino files can be flashed.");
  const absolutePath = path.resolve(ctx.notebookDir, relativePath);
  if (!isWithin(ctx.notebookDir, absolutePath)) throw new Error("File must be inside the Notebook.");
  const stat = await fs.stat(absolutePath).catch(() => null);
  if (!stat?.isFile()) throw new Error("Sketch file was not found.");
  return { relativePath, absolutePath, sketchPath: absolutePath };
}

async function runArduinoCli(ctx, args, options = {}) {
  try {
    const { stdout, stderr } = await execFileAsync(arduinoCliCommand(ctx), args, {
      timeout: options.timeout || CLI_TIMEOUT_MS,
      maxBuffer: options.maxBuffer || 5 * 1024 * 1024,
      cwd: ctx.notebookDir,
      env: { ...process.env, ARDUINO_DIRECTORIES_DATA:resolveArduinoToolchain({ ...BASE_CONTEXT, ...ctx }).data, ARDUINO_DIRECTORIES_DOWNLOADS:resolveArduinoToolchain({ ...BASE_CONTEXT, ...ctx }).downloads, ARDUINO_DIRECTORIES_USER:resolveArduinoToolchain({ ...BASE_CONTEXT, ...ctx }).user },
    });
    return { ok: true, stdout: String(stdout || ""), stderr: String(stderr || "") };
  } catch (err) {
    if (err?.code === "ENOENT") {
      const missing = new Error("arduino-cli is not installed or is not on PATH.");
      missing.code = "ARDUINO_CLI_MISSING";
      throw missing;
    }
    throw err;
  }
}

function parseJsonMaybe(text) {
  const trimmed = String(text || "").trim();
  if (!trimmed) return null;
  try { return JSON.parse(trimmed); } catch { return null; }
}

function normalizePortRecord(port = {}) {
  const address = port.address || port.port || port.path || "";
  const boards = Array.isArray(port.boards) ? port.boards : [];
  const board = boards[0] || {};
  return {
    port: address,
    protocol: port.protocol || "",
    label: [board.name, board.fqbn ? `(${board.fqbn})` : "", address].filter(Boolean).join(" ") || address,
    fqbn: board.fqbn || "",
    boardName: board.name || "",
    raw: port,
  };
}

function parseBoardListText(text) {
  return String(text || "")
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const fqbnMatch = line.match(/\s([A-Za-z0-9_.-]+:[A-Za-z0-9_.-]+:[A-Za-z0-9_.-]+)(?:\s|$)/);
      const portMatch = line.match(/^(\/\S+|COM\d+|\w+:\/\/\S+)/i);
      const fqbn = fqbnMatch?.[1] || "";
      const port = portMatch?.[1] || "";
      return { port, fqbn, boardName: fqbn ? line.slice(0, line.indexOf(fqbn)).trim() : "", label: line, raw: line };
    })
    .filter((item) => item.port || item.fqbn || item.label);
}

function parseBoardListAllText(text) {
  return String(text || "")
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const match = line.match(/^(.+?)\s{2,}([A-Za-z0-9_.-]+:[A-Za-z0-9_.-]+:[A-Za-z0-9_.-]+)$/);
      return match
        ? { name: match[1].trim(), fqbn: match[2].trim(), label: `${match[1].trim()} (${match[2].trim()})` }
        : { name: line, fqbn: "", label: line };
    });
}

function parseLibrariesText(text) {
  return String(text || "")
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split(/\s{2,}/);
      return { name: parts[0] || line, version: parts[1] || "", location: parts.at(-1) || "", raw: line };
    });
}

function validateFqbn(fqbn) {
  const clean = String(fqbn || "").trim();
  if (!/^[A-Za-z0-9_.-]+:[A-Za-z0-9_.-]+:[A-Za-z0-9_.-]+$/.test(clean)) {
    throw new Error("Select a valid board FQBN.");
  }
  return clean;
}

export function parseArduinoCliPorts(stdout) {
  const parsed=JSON.parse(stdout), records=Array.isArray(parsed)?parsed:(parsed.detected_ports || parsed.ports || []);
  const usbId=value=>String(value || '').replace(/^0x/i,'').toLowerCase().padStart(4,'0');
  return records.map(item=>{
    const p=item.port || item, properties=p.properties || {};
    return {port:p.address || p.path || '',label:p.label || p.address || '',manufacturer:properties.manufacturer || '',serialNumber:properties.serialNumber || properties.serial_number || '',vendorId:properties.vid?usbId(properties.vid):'',productId:properties.pid?usbId(properties.pid):'',raw:{pnpId:properties.pnpId || '',source:'arduino-cli'}};
  }).filter(p=>p.port);
}

export async function listSerialPorts(ctx=BASE_CONTEXT, dependencies={}) {
  try {
    const { SerialPort } = await (dependencies.loadSerialDependencies || loadSerialDependencies)();
    return (await SerialPort.list()).map((p) => ({
    port: p.path,
    label: [p.path, p.manufacturer, p.friendlyName].filter(Boolean).join(" - "),
    manufacturer: p.manufacturer || "",
    serialNumber: p.serialNumber || "",
    vendorId: p.vendorId || "",
    productId: p.productId || "",
    raw: p,
    })).filter((p) => p.port);
  } catch(serialError) {
    try {
      // CLI discovery uses its ordinary user configuration, independently of board compilation.
      const result=await (dependencies.execFile || execFileAsync)(arduinoCliCommand(ctx),['board','list','--format','json'],{env:process.env,timeout:CLI_TIMEOUT_MS,maxBuffer:5*1024*1024});
      return parseArduinoCliPorts(result.stdout);
    } catch(cliError) {
      const hint=isSerialDependencyUnavailable(serialError)?serialUnavailablePayload(serialError).installHint:'';
      throw Error(`Serial discovery failed: ${serialError.message}. Arduino CLI discovery also failed: ${cliError.message}. ${hint}`);
    }
  }
}

async function validatePort(port) {
  const clean = String(port || "").trim();
  if (!clean) throw new Error("Select a serial port.");
  const ports = await listSerialPorts();
  if (!ports.some((p) => p.port === clean)) throw new Error(`Serial port is not available: ${clean}`);
  return clean;
}

function createJobStore(ctx) {
  const jobs = new Map();

  function cleanupOldJobs() {
    const cutoff = Date.now() - JOB_RETENTION_MS;
    for (const [id, job] of jobs) {
      if (job.createdAt < cutoff && job.status !== "running") jobs.delete(id);
    }
  }

  function createJob({ kind, args }) {
    cleanupOldJobs();
    const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
    const job = {
      id,
      kind,
      args,
      status: "running",
      createdAt: Date.now(),
      exitCode: null,
      error: "",
      lines: [],
      events: new EventEmitter(),
    };
    jobs.set(id, job);

    const child = spawn(arduinoCliCommand(ctx), args, { cwd: ctx.notebookDir });
    job.child = child;

    const emit = (type, text = "") => {
      const entry = { type, text: String(text || ""), at: Date.now() };
      job.lines.push(entry);
      if (job.lines.length > 1000) job.lines.shift();
      job.events.emit("event", entry);
    };

    child.stdout.on("data", (chunk) => emit("stdout", chunk));
    child.stderr.on("data", (chunk) => emit("stderr", chunk));
    child.on("error", (err) => {
      job.status = "error";
      job.error = err?.code === "ENOENT"
        ? "arduino-cli is not installed or is not on PATH."
        : (err?.message || "Arduino CLI process failed.");
      emit("error", job.error);
      job.events.emit("done", job);
    });
    child.on("close", (code) => {
      job.exitCode = code;
      job.status = code === 0 ? "completed" : "failed";
      emit("status", `${kind} ${job.status}${code === null ? "" : ` (exit ${code})`}`);
      job.events.emit("done", job);
    });
    return job;
  }

  return { jobs, createJob };
}

function createSerialStore() {
  const connections = new Map();

  function get(port) {
    return connections.get(port);
  }

  async function connect({ port, baudRate }) {
    const { SerialPort, ReadlineParser } = await loadSerialDependencies();
    const cleanBaud = Number(baudRate);
    if (!Number.isInteger(cleanBaud) || cleanBaud < 300 || cleanBaud > 2000000) {
      throw new Error("Select a valid baud rate.");
    }

    const existing = connections.get(port);
    if (existing?.serial?.isOpen) return existing;

    const state = {
      port,
      baudRate: cleanBaud,
      lines: [],
      events: new EventEmitter(),
      serial: new SerialPort({ path: port, baudRate: cleanBaud, autoOpen: false }),
    };

    const parser = state.serial.pipe(new ReadlineParser({ delimiter: "\n" }));
    parser.on("data", (line) => {
      const text = String(line || "").replace(/\r?\n$/, "");
      const entry = { type: "data", text, at: Date.now() };
      state.lines.push(entry);
      if (state.lines.length > MAX_SERIAL_BUFFER_LINES) state.lines.shift();
      state.events.emit("event", entry);
    });
    state.serial.on("error", (err) => {
      state.events.emit("event", { type: "error", text: err?.message || "Serial connection failed.", at: Date.now() });
    });
    state.serial.on("close", () => {
      state.events.emit("event", { type: "status", text: "Serial disconnected.", at: Date.now() });
      connections.delete(port);
    });

    await new Promise((resolve, reject) => {
      state.serial.open((err) => err ? reject(err) : resolve());
    });
    connections.set(port, state);
    state.events.emit("event", { type: "status", text: `Serial connected at ${cleanBaud} baud.`, at: Date.now() });
    return state;
  }

  async function disconnect(port) {
    const state = connections.get(port);
    if (!state) return false;
    await new Promise((resolve) => state.serial.close(() => resolve()));
    connections.delete(port);
    return true;
  }

  return { get, connect, disconnect };
}

export default function createArduinoFlashRouter(ctx = BASE_CONTEXT) {
  const router = express.Router();
  console.log("✅ Arduino Flash routes mounted at /api/arduino-flash");
  const jobStore = createJobStore(ctx);
  const serialStore = createSerialStore();
  const toolchain = createArduinoToolchain({ ...BASE_CONTEXT, ...ctx });
  const portLocks = new Set();
  const discoverPorts=()=>listSerialPorts(ctx);
  const uploadReviews = createArduinoUploadReviews({ toolchain, listPorts:discoverPorts, disconnectSerial:port=>serialStore.disconnect(port), portLocks });
  const serialReviews = createArduinoSerialReviews({ listPorts:discoverPorts, serialStore, portLocks });
  ctx.disposeArduino = async () => { await uploadReviews.dispose(); await serialReviews.dispose(); await toolchain.dispose(); };
  const localReview = (req, res, next) => {
    if (!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress) || !req.cookies?.nodevision_session || !/^(?:127\.0\.0\.1|localhost|\[::1\])(?::[0-9]{1,5})?$/i.test(req.get('host') || '')) return res.status(403).json({ error:'A local authenticated Nodevision workspace is required.' });
    res.set('Cache-Control','no-store');return next();
  };
  router.post('/arduino-flash/reviews',localReview,async(req,res)=>{
    try {
      if (!req.body || Object.keys(req.body).sort().join(',')!=='digest,fileName,jobId,port') throw Error('Invalid upload request.');
      res.json(await uploadReviews.create({owner:String(req.identity.id),credential:req.cookies.nodevision_session,...req.body}));
    } catch(error) {res.status(409).json({error:String(error.message || 'Upload review unavailable.').slice(0,500)});}
  });
  router.get('/arduino-flash/reviews/:id',localReview,(req,res)=>{
    try {res.json(uploadReviews.status(req.params.id,req.cookies.nodevision_session));}
    catch {res.status(404).json({error:'Upload review unavailable.'});}
  });
  router.post('/arduino-flash/reviews/:id/heartbeat',localReview,(req,res)=>{
    try {if (!req.body || Object.keys(req.body).join(',')!=='digest') throw Error('Invalid request.');res.json(uploadReviews.heartbeat(req.params.id,req.cookies.nodevision_session,req.body.digest));}
    catch {res.status(409).json({error:'The document changed or the upload review expired.'});}
  });
  router.post('/arduino-flash/reviews/:id/cancel',localReview,(req,res)=>{
    try {uploadReviews.cancel(req.params.id,req.cookies.nodevision_session);res.json({ok:true});}
    catch {res.status(404).json({error:'Upload review unavailable.'});}
  });


  router.post('/arduino-flash/serial-reviews',localReview,async(req,res)=>{
    try {if(!req.body || Object.keys(req.body).join(',')!=='port')throw Error('Invalid serial request.');res.json(await serialReviews.create(req.cookies.nodevision_session,req.body.port));}
    catch(error){res.status(409).json({error:String(error.message || 'Serial review unavailable.').slice(0,500)});}
  });
  router.post('/arduino-flash/serial-reviews/:id/heartbeat',localReview,(req,res)=>{
    try {res.json(serialReviews.heartbeat(req.params.id,req.cookies.nodevision_session));}
    catch {res.status(404).json({error:'Serial review unavailable.'});}
  });
  router.post('/arduino-flash/serial-reviews/:id/cancel',localReview,(req,res)=>{
    try {serialReviews.cancel(req.params.id,req.cookies.nodevision_session);res.json({ok:true});}
    catch {res.status(404).json({error:'Serial review unavailable.'});}
  });

  router.get("/arduino-flash/toolchain", async (req, res) => {
    try { res.json(await toolchain.inventory()); }
    catch (error) { res.status(503).json({ error:error.message }); }
  });

  router.post("/arduino-flash/compile", async (req, res) => {
    try { if(!req.body || Object.keys(req.body).some(key=>!['source','fqbn','environmentId','uploadSpeed'].includes(key)))throw Error('Invalid compilation request.');res.json(await toolchain.compile({ owner:String(req.identity?.id || ''), source:req.body?.source, fqbn:req.body?.fqbn, environmentId:req.body?.environmentId, uploadSpeed:req.body?.uploadSpeed ?? 115200 })); }
    catch (error) { res.status(400).json({ error:error.message }); }
  });

  router.get("/arduino-flash/compilations/:id", (req, res) => {
    try { res.json(toolchain.job(req.params.id, String(req.identity?.id || ''))); }
    catch (error) { res.status(404).json({ error:error.message }); }
  });

  router.post("/arduino-flash/compilations/:id/cancel", (req, res) => {
    try { res.json(toolchain.cancel(req.params.id, String(req.identity?.id || ''))); }
    catch (error) { res.status(400).json({ error:error.message }); }
  });


  router.get("/arduino-flash/status", async (req, res) => {
    try {
      const result = await runArduinoCli(ctx, ["version"], { timeout: 5000 });
      res.json({ ok: true, arduinoCliAvailable: true, version: (result.stdout || result.stderr).trim() });
    } catch (err) {
      res.status(err?.code === "ARDUINO_CLI_MISSING" ? 200 : 500).json({
        ok: false,
        arduinoCliAvailable: false,
        error: err?.message || "Unable to run arduino-cli.",
        installHint: "Install Arduino CLI, then run: arduino-cli core update-index",
      });
    }
  });

  router.get("/arduino-flash/ports", async (req, res) => {
    try {
      res.json({ ports: await discoverPorts(), serialSupportAvailable: true });
    } catch (err) {
      if (isSerialDependencyUnavailable(err)) {
        return res.status(200).json({ ports: [], ...serialUnavailablePayload(err) });
      }
      res.status(500).json({ error: err?.message || "Failed to list serial ports." });
    }
  });

  router.get("/arduino-flash/boards/detected", async (req, res) => {
    try {
      const result = await runArduinoCli(ctx, ["board", "list", "--format", "json"]);
      const parsed = parseJsonMaybe(result.stdout);
      const ports = Array.isArray(parsed) ? parsed : parsed?.ports || parsed?.detected_ports;
      const boards = Array.isArray(ports) ? ports.map(item => normalizePortRecord(item.port ? { ...item.port, boards:item.matching_boards || [] } : item)).filter((p) => p.port) : parseBoardListText(result.stdout);
      res.json({ boards, raw: result.stdout });
    } catch (err) {
      res.status(err?.code === "ARDUINO_CLI_MISSING" ? 400 : 500).json({ error: err?.message || "Failed to list detected boards." });
    }
  });

  router.get("/arduino-flash/boards", async (req, res) => {
    try {
      let result;
      try {
        result = await runArduinoCli(ctx, ["board", "listall", "--format", "json"]);
      } catch {
        result = await runArduinoCli(ctx, ["board", "listall"]);
      }
      const parsed = parseJsonMaybe(result.stdout);
      const rawBoards = Array.isArray(parsed) ? parsed : parsed?.boards;
      const boards = Array.isArray(rawBoards)
        ? rawBoards.map((b) => ({ name: b.name || b.board || b.fqbn || "", fqbn: b.fqbn || "", label: `${b.name || b.fqbn} (${b.fqbn || "no FQBN"})` }))
        : parseBoardListAllText(result.stdout);
      res.json({ boards: boards.filter((b) => b.fqbn), raw: result.stdout });
    } catch (err) {
      res.status(err?.code === "ARDUINO_CLI_MISSING" ? 400 : 500).json({ error: err?.message || "Failed to list boards." });
    }
  });

  router.get("/arduino-flash/libraries", async (req, res) => {
    try {
      let result;
      try {
        result = await runArduinoCli(ctx, ["lib", "list", "--format", "json"]);
      } catch {
        result = await runArduinoCli(ctx, ["lib", "list"]);
      }
      const parsed = parseJsonMaybe(result.stdout);
      const rawLibraries = Array.isArray(parsed) ? parsed : parsed?.installed_libraries || parsed?.libraries;
      const libraries = Array.isArray(rawLibraries)
        ? rawLibraries.map((lib) => ({ name: lib.library?.name || lib.name || "", version: lib.library?.version || lib.version || "", location: lib.library?.install_dir || lib.location || "", raw: lib }))
        : parseLibrariesText(result.stdout);
      res.json({ libraries, raw: result.stdout });
    } catch (err) {
      res.status(err?.code === "ARDUINO_CLI_MISSING" ? 400 : 500).json({ error: err?.message || "Failed to list Arduino libraries." });
    }
  });

  // Package installation is an explicit local setup operation, not a sketch API.
  router.post("/arduino-flash/libraries/install", (_req,res) => {
    res.status(410).json({error:"Install libraries explicitly with Arduino CLI or another trusted package manager."});
  });

  router.post("/arduino-flash/verify", async (req, res) => {
    try {
      const sketch = await resolveNotebookIno(ctx, req.body?.filePath);
      const fqbn = validateFqbn(req.body?.fqbn);
      const job = jobStore.createJob({ kind: "verify", args: ["compile", "--fqbn", fqbn, sketch.sketchPath] });
      res.json({ jobId: job.id, filePath: sketch.relativePath });
    } catch (err) {
      res.status(400).json({ error: err?.message || "Failed to start verify." });
    }
  });

  // The legacy endpoint accepted a path and port without an independent approval.
  router.post("/arduino-flash/upload", (_req, res) => {
    res.status(410).json({ error:"The legacy upload endpoint is disabled; use the authorized Run → Flash workflow." });
  });

  router.get("/arduino-flash/jobs/:jobId/events", (req, res) => {
    const job = jobStore.jobs.get(req.params.jobId);
    if (!job) return res.status(404).json({ error: "Job not found." });
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
    });
    const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    job.lines.forEach((line) => send("log", line));
    if (job.status !== "running") send("done", { status: job.status, exitCode: job.exitCode, error: job.error });
    const onEvent = (entry) => send("log", entry);
    const onDone = (doneJob) => {
      send("done", { status: doneJob.status, exitCode: doneJob.exitCode, error: doneJob.error });
      res.end();
    };
    job.events.on("event", onEvent);
    job.events.once("done", onDone);
    req.on("close", () => {
      job.events.off("event", onEvent);
      job.events.off("done", onDone);
    });
  });

  // Direct serial access bypasses the isolated, user-approved monitor.
  router.all(['/arduino-flash/serial/connect','/arduino-flash/serial/disconnect','/arduino-flash/serial/write','/arduino-flash/serial/events'],(_req,res)=>{
    res.status(410).json({error:'Use Run → Serial Monitor to authorize physical serial access.'});
  });

  return router;
}
