// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldSpecialMeshShape.mjs
// This module serializes specialized equation, interactive, model and vehicle shapes for world documents.

import { round3 } from "./WorldSerializationMath.mjs";
import { vec3 } from "./WorldMeshMetadata.mjs";
import { expressionUsesTimeVariable, normalizePlaneEquationConfig } from "./equationColliderTool.mjs";
import { readWorldObjectMatterState } from "/MetaWorld/Materials/WorldObjectMaterialDefaults.mjs";

export function applySpecialMeshShape({ def, mesh, type, geometry: g, sx, sy, sz }) {
  if (type === "math-function") {
    const props = mesh.userData?.mathFunctionProperties || {};
    def.equation = typeof props.equation === "string" ? props.equation : "Math.sin(x)";
    const rawResolution = Number.isFinite(props.resolution) ? props.resolution : 96;
    def.resolution = Math.max(16, Math.min(192, Math.floor(rawResolution)));
    def.limits = Array.isArray(props.limits) ? props.limits.slice(0, 2).map(round3) : [-8, 8];
    def.collider = props.collider !== false;
  } else if (type === "flying-carpet") {
    const carpet = mesh.userData?.flyingCarpet && typeof mesh.userData.flyingCarpet === "object" ? mesh.userData.flyingCarpet : {};
    const carpetSize = Array.isArray(carpet.size) ? carpet.size : null;
    const p = g?.parameters || {};
    const width = Number(p.width);
    const height = Number(p.height);
    const depth = Number(p.depth);
    const storedWidth = Number(carpetSize?.[0]);
    const storedHeight = Number(carpetSize?.[1]);
    const storedDepth = Number(carpetSize?.[2]);
    def.shape = "box";
    def.size = [
      round3((Number.isFinite(width) ? width : (Number.isFinite(storedWidth) ? storedWidth : 2)) * sx),
      round3((Number.isFinite(height) ? height : (Number.isFinite(storedHeight) ? storedHeight : 0.08)) * sy),
      round3((Number.isFinite(depth) ? depth : (Number.isFinite(storedDepth) ? storedDepth : 2)) * sz)
    ];
    def.collider = mesh.userData?.colliderRef ? true : mesh.userData?.isSolid !== false;
    def.collidable = def.collider;
    def.isSolid = def.collider;
    def.breakable = mesh.userData?.breakable !== false;
    def.vehicle = true;
    def.mountable = true;
    def.flyingCarpet = {
      speedMultiplier: round3(Number.isFinite(Number(carpet.speedMultiplier)) ? Number(carpet.speedMultiplier) : 0.92),
      verticalSpeedMultiplier: round3(Number.isFinite(Number(carpet.verticalSpeedMultiplier)) ? Number(carpet.verticalSpeedMultiplier) : 0.78),
      riderSurfaceOffset: round3(Number.isFinite(Number(carpet.riderSurfaceOffset)) ? Math.max(0, Number(carpet.riderSurfaceOffset)) : 0.03)
    };
  } else if (type === "equation-collider-plane" || type === "equation-inequality") {
    const props = normalizePlaneEquationConfig(mesh.userData?.equationCollider || {});
    const inequality = type === "equation-inequality" || props.inequality === true;
    const expression = mesh.userData?.equationExpression || props.expression || "";
    const temporal = mesh.userData?.equationTemporal === true || props.equationTemporal === true || expressionUsesTimeVariable(expression);
    const operator = mesh.userData?.equationInequalityOperator || props.operator || "";
    const inequalitySide = mesh.userData?.equationInequalitySide || props.inequalitySide || "negative";
    if (props.infinite) def.scale = vec3(mesh.scale);
    def.equationCollider = {
      infinite: props.infinite || undefined,
      kind: inequality ? "plane-inequality" : "plane",
      a: round3(props.a),
      b: round3(props.b),
      c: round3(props.c),
      d: round3(props.d),
      xmin: round3(props.xmin),
      xmax: round3(props.xmax),
      ymin: round3(props.ymin),
      ymax: round3(props.ymax),
      zmin: round3(props.zmin),
      zmax: round3(props.zmax),
      thickness: round3(props.thickness),
      boundX: props.boundX === true,
      boundY: props.boundY === true,
      boundZ: props.boundZ === true,
      inequality,
      operator,
      inequalitySide,
      expression,
      equationTemporal: temporal || undefined,
      equationBaseExpression: temporal ? expression : undefined
    };
    if (inequality) {
      def.inequality = true;
      def.operator = operator;
      def.inequalitySide = inequalitySide;
      def.equationExpression = expression;
    }
    if (temporal) {
      def.equationTemporal = true;
      def.equationBaseExpression = expression;
    }
    const matterState = readWorldObjectMatterState(mesh.userData || {}, readWorldObjectMatterState(def));
    const liquid = matterState === "liquid";
    if (matterState) def.MatterState = matterState;
    def.isLiquid = liquid || undefined;
    def.collider = liquid || inequality ? false : (mesh.userData?.colliderRef ? true : false);
    def.isSolid = liquid || inequality ? false : mesh.userData?.isSolid !== false;
    if (liquid) {
      def.equationLiquidSide = mesh.userData?.equationLiquidSide || mesh.userData?.equationWaterSide || "negative";
      def.equationLiquidInfinite = mesh.userData?.equationLiquidInfinite !== false && mesh.userData?.equationWaterInfinite !== false;
    }
  } else if (type === "console") {
    const props = mesh.userData?.consoleProperties || {};
    def.collider = props.collider !== false;
    if (typeof props.objectFile === "string" && props.objectFile) def.objectFile = props.objectFile;
    if (typeof props.linkedObject === "string" && props.linkedObject) def.linkedObject = props.linkedObject;
    if (Number.isFinite(Number(props.opacity))) def.opacity = round3(Math.max(0, Math.min(1, Number(props.opacity))));
    if (props.inputs && typeof props.inputs === "object") def.inputs = props.inputs;
    if (props.outputs && typeof props.outputs === "object") def.outputs = props.outputs;
    if (props.metaWorldDemo && typeof props.metaWorldDemo === "object") def.metaWorldDemo = props.metaWorldDemo;
    const p = g?.parameters || {};
    def.size = [
      round3((p.width ?? 1) * sx),
      round3((p.height ?? 1) * sy),
      round3((p.depth ?? 1) * sz)
    ];
  } else if (type === "button") {
    const p = g?.parameters || {};
    def.size = [
      round3((p.radiusTop ?? p.radius ?? 0.22) * Math.max(sx, sz)),
      round3((p.height ?? 0.12) * sy)
    ];
  } else if (type === "object-file") {
    const p = g?.parameters || {};
    def.size = [
      round3((p.width ?? 1) * sx),
      round3((p.height ?? 1) * sy),
      round3((p.depth ?? 1) * sz)
    ];
    if (typeof mesh.userData?.objectFilePath === "string" && mesh.userData.objectFilePath) {
      def.objectFile = mesh.userData.objectFilePath;
    }
    if (typeof mesh.userData?.objectFileFormat === "string" && mesh.userData.objectFileFormat) {
      def.objectFormat = mesh.userData.objectFileFormat;
    } else if (typeof mesh.userData?.objectFileExtension === "string" && mesh.userData.objectFileExtension) {
      def.objectFormat = mesh.userData.objectFileExtension;
    }
    if (typeof mesh.userData?.objectFileName === "string" && mesh.userData.objectFileName) {
      def.objectFileName = mesh.userData.objectFileName;
    }
    if (typeof mesh.userData?.objectFileDataUrl === "string" && mesh.userData.objectFileDataUrl) {
      def.objectDataUrl = mesh.userData.objectFileDataUrl;
    }
    if (typeof mesh.userData?.objectFileText === "string" && mesh.userData.objectFileText) {
      def.objectText = mesh.userData.objectFileText;
    }
    def.collider = mesh.userData?.colliderRef ? true : false;
    def.colliderBinding = def.collider ? "geometry" : "none";
    def.collidable = def.collider;
    def.isSolid = def.collider;
  } else {
    return false;
  }
  return true;
}
