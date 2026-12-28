// Choose an unoccupied position in workspace units. The caller decides which
// blocks may move: this function never changes manually positioned blocks.
export function findAvailableBlockPosition(size, occupied, origin = { x:35, y:30 }, gap = 45) {
  let y = origin.y;
  for (;;) {
    const overlapping = occupied.filter(rect =>
      origin.x < rect.x + rect.width + gap && origin.x + size.width + gap > rect.x &&
      y < rect.y + rect.height + gap && y + size.height + gap > rect.y);
    if (!overlapping.length) return { x:origin.x, y };
    y = Math.max(...overlapping.map(rect => rect.y + rect.height + gap));
  }
}

export function blockLayoutBounds(block) {
  const position = block.getRelativeToSurfaceXY(), size = block.getHeightWidth();
  return { x:position.x, y:position.y, width:size.width, height:size.height };
}
