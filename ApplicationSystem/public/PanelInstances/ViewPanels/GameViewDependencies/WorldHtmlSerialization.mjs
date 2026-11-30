// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldHtmlSerialization.mjs
// This module embeds a world definition into its existing HTML document while retaining surrounding page content.

function makeWorldDefinitionScript(worldDefinition) {
  return `<script id="nodevision-metaworld" type="application/json" data-nodevision-meta-world>
${JSON.stringify(worldDefinition, null, 2).replace(/</g, "\\u003c")}
</script>`;
}

export function injectWorldDefinitionIntoHtml(html, worldDefinition) {
  const scriptBlock = makeWorldDefinitionScript(worldDefinition);
  const scriptPatterns = [
    /<script\b(?=[^>]*\bdata-nodevision-meta-world\b)[^>]*>[\s\S]*?<\/script>/i,
    /<script\b(?=[^>]*\bid=["']nodevision-metaworld["'])[^>]*>[\s\S]*?<\/script>/i,
    /<script\b(?=[^>]*\btype=["']application\/json["'])[^>]*>[\s\S]*?<\/script>/i
  ];

  for (const pattern of scriptPatterns) {
    if (pattern.test(html)) return html.replace(pattern, () => scriptBlock);
  }
  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, () => `  ${scriptBlock}
</body>`);
  }
  return `${html}
${scriptBlock}
`;
}


