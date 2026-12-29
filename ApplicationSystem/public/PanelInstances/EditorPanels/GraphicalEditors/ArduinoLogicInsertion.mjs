// Connect a clicked Blockly preview to the selected compatible destination.
// Use Blockly's connections, so their normal type checks and move events apply.
// When inserting after a statement, retain the remainder of its original stack.
export function connectInsertedLogicBlock(workspace, block, selected) {
  if (selected && block.outputConnection) {
    for (const input of selected.inputList || []) {
      const destination=input.connection, target=destination?.targetBlock();
      // A statement input is not a value socket even when both are untyped.
      if (destination?.type !== 1 || (target && !target.isShadow()) || !workspace.connectionChecker.doTypeChecks(destination,block.outputConnection)) continue;
      destination.connect(block.outputConnection);return true;
    }
    return false;
  }
  // Blockly's NEXT_STATEMENT connection is type 3. Inspect the selected
  // block's actual inputs so event containers and future toolbox blocks work
  // without another list of block types to maintain.
  const container = selected?.inputList?.find(input => input.connection?.type === 3)?.connection;
  let destination = container || selected?.nextConnection;
  if (container) while (destination?.targetBlock()) destination = destination.targetBlock().nextConnection;
  if (!destination || !block.previousConnection || !workspace.connectionChecker.doTypeChecks(destination, block.previousConnection)) return false;
  const remainder = destination.targetConnection;
  if (remainder && (!block.nextConnection || !workspace.connectionChecker.doTypeChecks(block.nextConnection, remainder))) return false;
  if (remainder) destination.disconnect();
  destination.connect(block.previousConnection);
  if (remainder && block.nextConnection) block.nextConnection.connect(remainder);
  return true;
}
