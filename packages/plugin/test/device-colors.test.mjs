import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deviceColors} from '../client/device-colors.js';

test('Device colors follow IDs across clients, duplicate names, offline changes and rank order',()=>{
  const peers = Array.from({length:32},(_,i)=>({id:'device-'+i, name:'Workstation',local:i===0,online:i%2===0}));
  const colors = deviceColors(peers);
  const reversed = peers.slice().reverse().map(p=>({...p,local:!p.local,online:!p.online,name:'Changed'}));
  assert.deepEqual(colors,deviceColors(reversed));
  for(const theme of ['--rm-light','--rm-dark']){
    const values = peers.map(p=>colors.get(p.id)[theme]);
    assert.ok(values.every(Boolean));
    assert.equal(new Set(values).size,peers.length);
  }
  assert.equal(deviceColors([peers[0],peers[0]]).size,1);
  assert.equal(deviceColors([]).size,0);
});
