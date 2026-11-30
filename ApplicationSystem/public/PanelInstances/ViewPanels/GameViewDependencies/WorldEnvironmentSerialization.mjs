// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldEnvironmentSerialization.mjs
// This module serializes the editable world environment and its day-night settings with the established defaults and numeric bounds.

import { DEFAULT_WORLD_GAS_MATERIAL_FILE, DEFAULT_WORLD_GAS_MATERIAL_ID } from "/MetaWorld/Materials/WorldObjectMaterialDefaults.mjs";

const DEFAULT_ENVIRONMENT = {
  skyColor: "#ffffff",
  skyAlpha: 1,
  floorColor: "#d8dee4",
  floorAlpha: 1,
  backgroundMode: "color",
  backgroundImage: "",
  dayNightCycle: {
    enabled: false,
    durationSeconds: 120,
    periods: [
      { time: 0, brightness: 1 }
    ]
  },
  gasMaterialId: DEFAULT_WORLD_GAS_MATERIAL_ID,
  gasMaterialFile: DEFAULT_WORLD_GAS_MATERIAL_FILE
};

function cloneDefaultDayNightCycle() {
  return {
    enabled: false,
    durationSeconds: 120,
    periods: [
      { time: 0, brightness: 1 }
    ]
  };
}

export function clampFiniteNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function normalizeDayNightPeriod(period, fallbackTime = 0) {
  const source = period && typeof period === "object" ? period : {};
  return {
    time: clampFiniteNumber(source.time ?? source.timeSeconds ?? source.at ?? source.offset, 0, Number.MAX_SAFE_INTEGER, fallbackTime),
    brightness: clampFiniteNumber(source.brightness ?? source.level ?? source.intensity, 0, 1, 1)
  };
}

function normalizeDayNightCycle(raw = {}) {
  const source = raw && typeof raw === "object" ? raw : {};
  const durationSeconds = clampFiniteNumber(source.durationSeconds ?? source.duration ?? source.cycleSeconds, 1, 86400, DEFAULT_ENVIRONMENT.dayNightCycle.durationSeconds);
  const sourcePeriods = Array.isArray(source.periods)
    ? source.periods
    : Array.isArray(source.keyframes)
      ? source.keyframes
      : [];
  const periods = sourcePeriods
    .map((period, index) => normalizeDayNightPeriod(period, index === 0 ? 0 : durationSeconds * index / Math.max(sourcePeriods.length, 1)))
    .map((period) => ({
      time: clampFiniteNumber(period.time, 0, durationSeconds, 0),
      brightness: clampFiniteNumber(period.brightness, 0, 1, 1)
    }))
    .sort((a, b) => a.time - b.time);
  return {
    enabled: source.enabled === true,
    durationSeconds,
    periods: periods.length ? periods : cloneDefaultDayNightCycle().periods
  };
}



export function buildEnvironmentMeta(movementState) {
  const env = movementState?.environment || {};
  return {
    skyColor: env.skyColor || DEFAULT_ENVIRONMENT.skyColor,
    skyAlpha: clampFiniteNumber(env.skyAlpha ?? env.skyOpacity ?? env.backgroundAlpha, 0, 1, DEFAULT_ENVIRONMENT.skyAlpha),
    floorColor: env.floorColor || DEFAULT_ENVIRONMENT.floorColor,
    floorAlpha: clampFiniteNumber(env.floorAlpha ?? env.floorOpacity, 0, 1, DEFAULT_ENVIRONMENT.floorAlpha),
    backgroundMode: env.backgroundMode || (env.backgroundImage ? "image" : "color"),
    backgroundImage: env.backgroundImage || "",
    floorImage: env.floorImage || "",
    dayNightCycle: normalizeDayNightCycle(env.dayNightCycle ?? DEFAULT_ENVIRONMENT.dayNightCycle),
    gasMaterialId: env.gasMaterialId || DEFAULT_ENVIRONMENT.gasMaterialId,
    gasMaterialFile: env.gasMaterialFile || DEFAULT_ENVIRONMENT.gasMaterialFile
  };
}



