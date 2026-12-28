// Blockly state for the statements that can be translated to Arduino source.
const number = value => ({ shadow:{ type:'math_number', fields:{ NUM:value } } });
const text = value => ({ shadow:{ type:'text', fields:{ TEXT:value } } });
const boolean = value => ({ shadow:{ type:'logic_boolean', fields:{ BOOL:value ? 'TRUE' : 'FALSE' } } });

export const logicInsertions = {
  iotInsertLogicWifi:{ type:'nv_proc_wifi_begin', inputs:{ SSID:text(''), PASSWORD:text(''), CHANNEL:number(1) } },
  iotInsertLogicPinMode:{ type:'nv_proc_pin_mode', inputs:{ PIN:number(5) } },
  iotInsertLogicDigitalWrite:{ type:'nv_proc_digital_write', inputs:{ PIN:number(5), VALUE:boolean(true) } },
  iotInsertLogicDelay:{ type:'nv_proc_delay', inputs:{ TIME:number(500) } },
  iotInsertLogicSerialBegin:{ type:'nv_proc_serial_begin', inputs:{ VALUE:number(9600) } },
  iotInsertLogicSerialPrint:{ type:'nv_proc_serial_print', inputs:{ VALUE:text('') } },
  iotInsertLogicSerialPrintln:{ type:'nv_proc_serial_println', inputs:{ VALUE:text('') } },
  iotInsertLogicSetBoolean:{ type:'nv_proc_set_boolean', inputs:{ VALUE:boolean(false) } },
  iotInsertLogicSetNumber:{ type:'nv_proc_set_uint32', inputs:{ VALUE:number(0) } },
  iotInsertLogicIf:{ type:'nv_proc_if', inputs:{ CONDITION:boolean(false) } },
  iotInsertLogicIfElse:{ type:'nv_proc_if_else', inputs:{ CONDITION:boolean(false) } },
  iotInsertLogicWhile:{ type:'nv_proc_while', inputs:{ CONDITION:boolean(false) } },
  iotInsertLogicRepeat:{ type:'nv_proc_repeat', inputs:{ COUNT:number(10) } },
};

// Use Blockly's connections, so their normal type checks and move events apply.
// When inserting after a statement, retain the remainder of its original stack.
export function connectInsertedLogicBlock(workspace, block, selected) {
  const isContainer = selected && ['nv_proc_setup','nv_proc_loop','nv_proc_if','nv_proc_if_else','nv_proc_while','nv_proc_repeat'].includes(selected.type);
  let destination = isContainer ? selected.getInput('DO')?.connection : selected?.nextConnection;
  if (isContainer) while (destination?.targetBlock()) destination = destination.targetBlock().nextConnection;
  if (!destination || !block.previousConnection || !workspace.connectionChecker.doTypeChecks(destination, block.previousConnection)) return false;
  const remainder = destination.targetConnection;
  if (remainder) destination.disconnect();
  destination.connect(block.previousConnection);
  if (remainder && block.nextConnection) block.nextConnection.connect(remainder);
  return true;
}

export function insertLogicBlock(Blockly, workspace, action, selected) {
  const state = logicInsertions[action];
  if (!state) return false;
  Blockly.Events.setGroup(true);
  try {
    const block = Blockly.serialization.blocks.append(structuredClone(state), workspace);
    if (!connectInsertedLogicBlock(workspace, block, selected)) {
      const metrics = workspace.getMetrics?.();
      const scale = workspace.scale || 1;
      block.moveBy(metrics ? (metrics.viewLeft + metrics.viewWidth / 2) / scale : 40,
        metrics ? (metrics.viewTop + metrics.viewHeight / 2) / scale : 40);
    }
    block.select?.();
    return true;
  } finally { Blockly.Events.setGroup(false); }
}
