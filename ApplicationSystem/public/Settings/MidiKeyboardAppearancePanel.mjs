// Nodevision/ApplicationSystem/public/Settings/MidiKeyboardAppearancePanel.mjs
// This module displays MIDI virtual keyboard appearance settings and a live, nonplaying keyboard preview. It saves changes through Nodevision's user-preference record and leaves the active MIDI document untouched.
import { DEFAULT_MIDI_APPEARANCE, MIDI_APPEARANCE_KEY, PITCH_CLASSES, USER_PREFERENCES_KEY, normalizeMidiAppearance, readMidiAppearance, saveMidiAppearance } from '../PanelInstances/ControlPanels/MidiKeyboardAppearance.mjs';
import { renderMidiPiano } from '../PanelInstances/ControlPanels/VirtualMidiPiano.mjs';

const ID='nv-midi-appearance-settings';
const order=[9,10,11,0,1,2,3,4,5,6,7,8];
function markup() {
  return `<style>
    #${ID}{position:fixed;z-index:35000;right:16px;top:64px;width:min(560px,calc(100vw - 32px));max-height:calc(100vh - 80px);overflow:auto;box-sizing:border-box;padding:16px;background:Canvas;color:CanvasText;border:1px solid #888;border-radius:8px;box-shadow:0 12px 32px #0006;font:14px system-ui,sans-serif;color-scheme:light dark}
    :root[data-nodevision-theme="dark"] #${ID}{color-scheme:dark} :root[data-nodevision-theme="light"] #${ID}{color-scheme:light}
    #${ID} *{box-sizing:border-box} #${ID} header{display:flex;align-items:center;justify-content:space-between;gap:12px}
    #${ID} h2{font-size:1.1rem;margin:0} #${ID} h3{font-size:1rem;margin:12px 0 6px}
    #${ID} label{display:flex;align-items:center;gap:8px} #${ID} select,#${ID} button{font:inherit;padding:6px}
    #${ID} .nv-midi-colors{display:grid;grid-template-columns:repeat(auto-fit,minmax(112px,1fr));gap:5px 10px;margin:10px 0}
    #${ID} input[type=color]{width:38px;height:32px;padding:0;border:1px solid #888} #${ID} input[type=number]{width:68px}
    #${ID} .nv-midi-brightness{display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin:10px 0}
    #${ID} .nv-midi-preview{height:100px;overflow:hidden;position:relative;background:#d9d9d9;padding:6px;box-sizing:border-box;border:1px solid #888}
    #${ID} [data-midi-settings-status]{min-height:1.3em;margin:8px 0 0} #${ID} [hidden]{display:none!important}
  </style><header><h2>MIDI · Virtual Keyboard Appearance</h2><button type="button" data-close aria-label="Close MIDI keyboard appearance settings">Close</button></header>
  <p>Pitch colors are a visual convention. Changes apply immediately and do not change MIDI files.</p>
  <label>Color scheme <select data-scheme><option value="traditional">Traditional</option><option value="spectrum">Spectrum</option><option value="custom">Custom</option></select></label>
  <label data-spectrum><input type="checkbox" data-spectrum-opacity> Fade lower spectrum octaves against a light key base</label>
  <section data-custom><h3>Pitch-class colors</h3><div class="nv-midi-colors">${order.map(index=>`<label>${PITCH_CLASSES[index]} <input type="color" data-pitch-class="${index}" aria-label="${PITCH_CLASSES[index]} color"></label>`).join('')}</div>
  <label><input type="checkbox" data-octave-brightness> Adjust brightness by octave</label>
  <div class="nv-midi-brightness"><label>Minimum brightness <input type="number" min="20" max="80" step="1" data-min-brightness> %</label><label>Maximum brightness <input type="number" min="20" max="80" step="1" data-max-brightness> %</label></div></section>
  <h3>Live keyboard preview</h3><div class="nv-midi-preview" data-preview aria-label="Keyboard appearance preview"></div>
  <p><button type="button" data-reset>Reset to defaults</button></p><p role="status" data-midi-settings-status></p>`;
}

export function openMidiKeyboardAppearance() {
  const existing=document.getElementById(ID); if (existing) { existing.querySelector('[data-scheme]')?.focus(); return existing; }
  const root=document.createElement('section');root.id=ID;root.setAttribute('role','dialog');root.setAttribute('aria-label','MIDI virtual keyboard appearance');root.innerHTML=markup();
  document.body.appendChild(root);
  let prefs=readMidiAppearance(), writing=false;
  const scheme=root.querySelector('[data-scheme]'), custom=root.querySelector('[data-custom]'), preview=root.querySelector('[data-preview]');
  const toggle=root.querySelector('[data-octave-brightness]'), min=root.querySelector('[data-min-brightness]'), max=root.querySelector('[data-max-brightness]'), status=root.querySelector('[data-midi-settings-status]');
  const spectrum=root.querySelector('[data-spectrum]'),opacity=root.querySelector('[data-spectrum-opacity]');
  const colors=[...root.querySelectorAll('[data-pitch-class]')];
  function renderPreview() {
    const down=document.createElement('button'),up=document.createElement('button');down.textContent='−';up.textContent='+';
    renderMidiPiano(preview,48,'note',down,up,key=>{key.tabIndex=-1;key.style.pointerEvents='none';},prefs);
    down.disabled=up.disabled=true;down.tabIndex=up.tabIndex=-1;preview.setAttribute('aria-hidden','true');
  }
  function refresh() {
    scheme.value=prefs.scheme;custom.hidden=prefs.scheme!=='custom';spectrum.hidden=prefs.scheme!=='spectrum';opacity.checked=prefs.spectrumOctaveOpacity;toggle.checked=prefs.octaveBrightness;
    min.value=prefs.minBrightness;max.value=prefs.maxBrightness;min.disabled=max.disabled=!prefs.octaveBrightness;
    for (const input of colors) input.value=prefs.colors[Number(input.dataset.pitchClass)];
    renderPreview();
  }
  function commit(next) {
    try { writing=true;prefs=saveMidiAppearance(next);status.textContent='Saved.';refresh(); }
    catch (error) { status.textContent=error.message || 'Unable to save appearance settings.';refresh(); }
    finally { writing=false; }
  }
  root.addEventListener('change',event=>{
    const target=event.target;
    if (target===scheme) commit({...prefs,scheme:scheme.value});
    else if (target===toggle) commit({...prefs,octaveBrightness:toggle.checked});
    else if (target===opacity) commit({...prefs,spectrumOctaveOpacity:opacity.checked});
  });
  root.addEventListener('input',event=>{
    const target=event.target;
    if (target.matches('[data-pitch-class]')) { const next=[...prefs.colors];next[Number(target.dataset.pitchClass)]=target.value;commit({...prefs,colors:next}); }
    if (target===min || target===max) {
      const value=Math.max(20,Math.min(80,Number(target.value)));if (!Number.isFinite(value) || target.value==='') return;
      commit({...prefs,minBrightness:target===min?value:Math.min(prefs.minBrightness,value),maxBrightness:target===max?value:Math.max(prefs.maxBrightness,value)});
    }
  });
  root.querySelector('[data-reset]').addEventListener('click',()=>commit(DEFAULT_MIDI_APPEARANCE));
  const changed=event=>{if (!writing) {prefs=normalizeMidiAppearance(event.detail?.preferences?.[MIDI_APPEARANCE_KEY]);refresh();}};
  const storage=event=>{if (event.key===USER_PREFERENCES_KEY || event.key===null) {prefs=readMidiAppearance();refresh();}};
  window.addEventListener('nodevision-user-preferences-changed',changed);window.addEventListener('storage',storage);
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(renderPreview):null;observer?.observe(preview);
  function close() { observer?.disconnect();window.removeEventListener('nodevision-user-preferences-changed',changed);window.removeEventListener('storage',storage);root.remove(); }
  root.querySelector('[data-close]').addEventListener('click',close);
  root.addEventListener('keydown',event=>{if (event.key==='Escape') { event.preventDefault();close(); }});
  refresh();scheme.focus();return root;
}
