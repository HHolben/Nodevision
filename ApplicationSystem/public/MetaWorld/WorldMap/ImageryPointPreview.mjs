// Nodevision/ApplicationSystem/public/MetaWorld/WorldMap/ImageryPointPreview.mjs
// This module presents an image and editable bounded list of its registration points without owning image or world data.

export function createImageryPointPreview({onSelect, onRemove}) {
  const preview = document.createElement('canvas');
  preview.width = 320;
  preview.height = 240;
  preview.setAttribute('aria-label', 'Image control-point preview');
  Object.assign(preview.style, {maxWidth: '100%', height: 'auto', background: '#20262a', touchAction: 'none'});
  const pairList = document.createElement('ol');
  pairList.setAttribute('aria-label', 'Imagery control-point pairs');
  preview.addEventListener('pointerdown', onSelect);
  function update(image, layout, points) {
    pairList.replaceChildren();
    if (image && layout) {
      const context = preview.getContext('2d');
      context.clearRect(0, 0, preview.width, preview.height);
      context.drawImage(image, layout.x, layout.y, image.naturalWidth * layout.scale, image.naturalHeight * layout.scale);
      context.fillStyle = '#ffcb55';
      for (const point of points) context.fillRect(layout.x + point.source[0] * layout.scale - 3, layout.y + point.source[1] * layout.scale - 3, 6, 6);
    }
    points.forEach((point, index) => {
      const row = document.createElement('li');
      row.textContent = `Image (${point.source.map(value => value.toFixed(1)).join(', ')}) → map (${point.target.map(value => value.toFixed(2)).join(', ')}) m `;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Remove pair ' + (index + 1);
      remove.onclick = () => onRemove(index);
      row.append(remove);
      pairList.append(row);
    });
  }
  return {preview, pairList, update, dispose() { preview.removeEventListener('pointerdown', onSelect); }};
}
