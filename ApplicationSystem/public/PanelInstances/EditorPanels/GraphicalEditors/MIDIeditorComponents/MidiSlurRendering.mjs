// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiSlurRendering.mjs
// This module draws track-local slurs from the editor's persistent note associations. It splits curves at system boundaries and preserves score timing and notehead geometry.
import { slursForTrack } from './MidiSlurs.mjs';

export function drawMidiSlurs(doc,track,stave,ctx,vf,anchors,start,end) {
  if (!vf.Curve || !Number.isFinite(start) || !Number.isFinite(end)) return;
  for (const slur of slursForTrack(doc,track)) {
    const first=slur.start.on.tick,last=slur.end.on.tick;
    if(first>=end||last<start)continue;
    const from=first>=start ? anchors.get(slur.start) : null;
    const to=last<end ? anchors.get(slur.end) : null;
    const group=ctx.openGroup?.('midi-slur');group?.setAttribute('data-midi-slur','');
    if(from || to) new vf.Curve(from || null,to || null,{yShift:8,cps:[{x:0,y:12},{x:0,y:12}]}).setContext(ctx).draw();
    else {
      const left=stave.getTieStartX(),right=stave.getTieEndX(),y=stave.getYForLine(0)-8;
      ctx.beginPath();ctx.moveTo(left,y);ctx.bezierCurveTo(left+(right-left)/3,y-10,right-(right-left)/3,y-10,right,y);ctx.stroke();
    }
    if(group)ctx.closeGroup();
  }
}
