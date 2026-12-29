import { iotVariableType } from './IoTLogic.mjs';

let registered = false;

// Extend Blockly's own layout measurements so the rendered C shape and its
// connection geometry agree. The bundled Blockly version is pinned locally.
export function registerIoTBlocklyRenderer(Blockly) {
  if (Blockly.__nvStatementRendererRegistered) return;
  class StatementRenderInfo extends Blockly.geras.RenderInfo {
    computeBounds_() {
      super.computeBounds_();
      if (this.rows.some(row=>row.hasStatement)) {
        this.width=Math.max(this.width,this.statementEdge+100);
        this.widthWithChildren=Math.max(this.widthWithChildren,this.width);
      }
    }
  }
  class StatementRenderer extends Blockly.geras.Renderer {
    makeRenderInfo_(block) { return new StatementRenderInfo(this,block); }
  }
  Blockly.blockRendering.register('nodevision-statements',StatementRenderer);
  Blockly.__nvStatementRendererRegistered=true;
}

export function registerIoTBlocklyBlocks(Blockly) {
  if (registered) return;
  function dropdown(kind) {
    return new Blockly.FieldDropdown(function() {
      const block = this.getSourceBlock(), workspace = block?.workspace;
      const model = (workspace?.targetWorkspace || workspace)?.nvModelProvider?.();
      let entries = [];
      if (model) {
        if (kind === 'variable' || kind === 'changedVariable') entries = model.variables.filter(v=>kind==='changedVariable' && model.version===4 || iotVariableType(v)==='bool').map(v => [v.name, v.id]);
        else if (kind === 'button') entries = model.widgets.filter(w => w.type === 'button').map(w => [w.label || w.id, w.id]);
        else entries = model.pins.filter(p => p.direction === 'output').map(p => [`${p.name} (GPIO ${p.gpio})`, p.name]);
      }
      const selected = this.nvRestoringValue || this.getValue();
      if (selected && selected !== '__none__' && !entries.some(([, value]) => value === selected)) entries.push([`Missing: ${selected}`, selected]);
      return [['Select…', '__none__'], ...entries];
    });
  }
  function define(type, label, kind, shape, colour) {
    Blockly.Blocks[type] = { init() {
      this.appendDummyInput().appendField(label).appendField(dropdown(kind), 'REF');
      if (shape === 'event') {
        const workspace=this.workspace?.targetWorkspace || this.workspace;
        this.appendStatementInput('DO').setCheck(workspace?.nvModelProvider?.()?.version===4?'nv_procedure':'nv_event').appendField('do');
      }
      if (shape === 'value') this.setOutput(true, 'Boolean');
      if (shape === 'statement' || shape === 'terminal' || shape === 'input') this.setPreviousStatement(true, shape === 'terminal' ? ['nv_event','nv_procedure'] : 'nv_event');
      if (shape === 'statement' || shape === 'input') this.setNextStatement(true, 'nv_event');
      if (shape === 'terminal' || shape === 'input') this.appendValueInput('VALUE').setCheck('Boolean').appendField('value');
      if (type === 'nv_button_clicked') this.customContextMenu = options => {
        options.push({text:'Reveal associated webpage button',enabled:Boolean(this.getFieldValue('REF')),callback:()=>this.workspace.nvRevealWebWidget?.(this.getFieldValue('REF'))});
      };
      this.setColour(colour);
    } };
  }
  define('nv_button_clicked', 'When button clicked', 'button', 'event', 35);
  define('nv_variable_changed', 'When variable changes', 'changedVariable', 'event', 35);
  define('nv_toggle_boolean', 'Toggle Boolean', 'variable', 'statement', 280);
  define('nv_read_variable', 'Read Boolean', 'variable', 'value', 280);
  define('nv_set_variable', 'Set Boolean', 'variable', 'input', 280);
  define('nv_digital_write', 'Digital write', 'pin', 'terminal', 210);
  registered = true;
}

