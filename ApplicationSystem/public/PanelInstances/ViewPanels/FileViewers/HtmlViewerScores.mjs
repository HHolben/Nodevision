// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/HtmlViewerScores.mjs
// Verify publication identity and prepare bounded layout anchors for trusted parent-owned score widgets.

import { scoreRuntimeDigest, scoreRuntimeReferences } from '../../../ToolbarJSONfiles/publishedMidiIntegrity.mjs';
import { toNotebookAssetUrl } from '../../../utils/notebookPath.mjs';
import { resolveHtmlMidiScoreSource } from '../../EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlMidiScoreSource.mjs';
import { randomId } from '../../../utils/randomId.mjs';
import { readBoundedResource } from '../../../Resources/ReadBoundedResource.mjs';

async function publicationText(response) {
  return new TextDecoder().decode(await readBoundedResource(response,16*1024*1024));
}

export async function prepareViewerScores(nodes, sourcePath, request, signal) {
  const elements=nodes.filter(node=>node.namespaceURI==='http://www.w3.org/1999/xhtml' && node.tagName==='div' && node.attrs?.some(attr=>attr.name==='data-nv-midi-score') && node.sourceCodeLocation?.startTag);
  if (!elements.length || elements.length>32) return [];
  const records=nodes.filter(node=>node.tagName==='script').map(node=>({dataset:{script:(node.childNodes || []).map(child=>child.value || '').join('')}}));
  try {
    const paths=scoreRuntimeReferences(records,sourcePath);
    if (!paths.length) return [];
    const currentResponse=await request('/api/published-midi-runtime',{credentials:'same-origin',cache:'no-store',signal});
    if (!currentResponse.ok) return [];
    const current=await publicationText(currentResponse), claimed=currentResponse.headers?.get?.('x-nodevision-published-midi-sha256') || '';
    const digest=globalThis.crypto?.subtle ? await scoreRuntimeDigest(current) : claimed;
    if (!/^[a-f0-9]{64}$/.test(digest) || (claimed && claimed !== digest)) return [];
    for (const path of paths) {
      if (path !== `NodevisionDependencies/score-${digest}.mjs`) return [];
      const response=await request(toNotebookAssetUrl(path),{credentials:'same-origin',cache:'no-store',signal});
      if (!response.ok || await publicationText(response) !== current) return [];
    }
    const scores=[];
    for (const node of elements) {
      const reference=node.attrs.find(attr=>attr.name==='data-nv-midi-score')?.value || '';
      resolveHtmlMidiScoreSource(sourcePath,reference);
      const config=node.attrs.find(attr=>attr.name==='data-nv-midi-config')?.value || '';
      if (config.length>65536) return [];
      scores.push({node,id:randomId(),reference,config});
    }
    return scores;
  } catch { return []; }
}

export function viewerScoreBridge(ids) {
  const selected=JSON.stringify(ids);
  return `<script>(()=>{const ids=${selected};let queued=false;function send(){queued=false;const items=[];for(const id of ids){const el=document.querySelector('[data-nv-view-score="'+id+'"]');if(!el)continue;const r=el.getBoundingClientRect();items.push({id,x:r.x,y:r.y,width:r.width,height:r.height})}parent.postMessage({kind:'nodevision-score-layout',items},'*')}function schedule(){if(!queued){queued=true;requestAnimationFrame(send)}}function start(){for(const id of ids){const el=document.querySelector('[data-nv-view-score="'+id+'"]');if(el&&el.getBoundingClientRect().height<160)el.style.minHeight='180px'}schedule();new ResizeObserver(schedule).observe(document.documentElement)}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();addEventListener('scroll',schedule,true);addEventListener('resize',schedule)})()</script>`;
}
