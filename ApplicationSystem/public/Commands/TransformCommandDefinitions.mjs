// Nodevision/ApplicationSystem/public/Commands/TransformCommandDefinitions.mjs
// Defines shared transformation command metadata for the existing command registry and Controls reference.
export const TRANSFORM_COMMANDS = Object.freeze([
  { id:'transform.grab', category:'Transform', label:'Grab Selection', defaultShortcut:'G', locations:['Draw > Transform'], description:'Interactively translate the selected pixels or supported graphical objects.', sessionSafe:false, arguments:[] },
  { id:'transform.rotate', category:'Transform', label:'Rotate Selection', defaultShortcut:'R', locations:['Draw > Transform'], description:'Begin an interactive rotation around the selection pivot.', sessionSafe:false, arguments:[] },
  { id:'transform.scale', category:'Transform', label:'Scale Selection', defaultShortcut:'S', locations:['Draw > Transform'], description:'Interactively scale the current selection.', sessionSafe:false, arguments:[] },
  { id:'transform.confirm', category:'Transform', label:'Confirm Transformation', defaultShortcut:'Enter', locations:['Draw > Transform'], description:'Commit the active transformation as one edit.', sessionSafe:false, arguments:[] },
  { id:'transform.cancel', category:'Transform', label:'Cancel Transformation', defaultShortcut:'Escape', locations:['Draw > Transform'], description:'Cancel the active transformation and restore its previous state.', sessionSafe:false, arguments:[] },
  { id:'transform.axisX', category:'Transform', label:'Constrain to X', defaultShortcut:'X', locations:['Draw > Transform'], description:'Constrain a compatible active transformation to its X axis.', sessionSafe:false, arguments:[] },
  { id:'transform.axisY', category:'Transform', label:'Constrain to Y', defaultShortcut:'Y', locations:['Draw > Transform'], description:'Constrain a compatible active transformation to its Y axis.', sessionSafe:false, arguments:[] },
  { id:'transform.axisZ', category:'Transform', label:'Constrain to Z', defaultShortcut:'Z', locations:['Draw > Transform'], description:'Constrain a compatible three-dimensional transformation to its Z axis.', sessionSafe:false, arguments:[] },
]);
