// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Viewport/Axes.mjs
// This module draws time and calibrated amplitude axes and grid lines for a waveform viewport using readable engineering-scale time units.
import { xToTime, yToAmplitude } from './Coordinates.mjs';
export function drawAxes(ctx, v, left, top, unit = '') {
  ctx.font = '11px sans-serif'; ctx.strokeStyle = '#303030'; ctx.fillStyle = '#ddd'; ctx.lineWidth = 1;
  const span = v.duration, scale = span < 1e-6 ? 1e9 : span < 1e-3 ? 1e6 : span < 1 ? 1e3 : 1;
  const symbol = scale === 1e9 ? 'ns' : scale === 1e6 ? 'µs' : scale === 1e3 ? 'ms' : 's';
  const divisions = Math.max(1, Math.min(6, Math.floor(v.width / 90)));
  for (let i = 0; i <= divisions; i++) {
    const x = left + v.width * i / divisions; ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, top + v.height); ctx.stroke();
    ctx.textAlign = i === 0 ? 'left' : i === divisions ? 'right' : 'center';
    ctx.fillText(`${Number((xToTime(v, v.width * i / divisions) * scale).toPrecision(5))} ${symbol}`, x, top + v.height + 16);
  }
  ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const y = top + v.height * i / 4; ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(left + v.width, y); ctx.stroke();
    ctx.fillText(`${Number(yToAmplitude(v, v.height * i / 4).toPrecision(4))}${unit ? ' ' + unit : ''}`, left - 5, y + 4);
  }
}
