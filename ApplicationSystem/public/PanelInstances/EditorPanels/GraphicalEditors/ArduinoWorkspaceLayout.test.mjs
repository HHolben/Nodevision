import test from 'node:test';
import assert from 'node:assert/strict';
import { findAvailableBlockPosition } from './ArduinoWorkspaceLayout.mjs';

test('initial roots avoid existing graph and procedure boundaries', () => {
  const occupied = [{x:10,y:20,width:300,height:140}, {x:30,y:220,width:250,height:100}];
  const size = {width:280,height:80};
  const setup = findAvailableBlockPosition(size, occupied);
  assert.deepEqual(setup, {x:35,y:365});
  const loop = findAvailableBlockPosition(size, [...occupied, {...setup,...size}]);
  assert.deepEqual(loop, {x:35,y:490});
  assert.deepEqual(occupied, [{x:10,y:20,width:300,height:140}, {x:30,y:220,width:250,height:100}]);
});

test('roots can use a column beside unrelated blocks', () => {
  assert.deepEqual(findAvailableBlockPosition({width:100,height:50}, [{x:400,y:0,width:100,height:500}]), {x:35,y:30});
});
