import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles}=await build({
  stdin:{contents:"export * from './device-settings.jsx'; export * from './notices.jsx';",
    resolveDir:fileURLToPath(new URL('../client/',import.meta.url))},
  bundle:true,write:false,format:'cjs',external:['react','react-dom'],
});

// Exercise the actual component handlers without a Host, timers or a network.
function fixture(initial=[],touch=false) {
  const nodes=[];
  const react={
    createElement(type,props,...children) {
      const node={type,props:props||{},children};
      nodes.push(node);
      return node;
    },
    useState:value=>[initial.length?initial.shift():value,()=>{}],
    useRef:current=>({current}),useEffect(){},useSyncExternalStore:(_,get)=>get(),
  };
  const module={exports:{}};
  new Function('module','require','document','window',outputFiles[0].text)(
    module,id=>id==='react'?react:{createPortal:n=>n},{body:{}},{matchMedia:()=>({matches:touch})});
  return {...module.exports,find:(type,key)=>nodes.find(n=>n.type===type && (!key || key in n.props))?.props};
}

test('Pairing offers a numeric Go key and closes the keyboard only for a complete code',()=>{
  for(const [code,touch] of [['012',true],['01234567',true],['01234567',false]]) {
    const status={self:{id:'local'},members:[]};
    const {DeviceSettings,find}=fixture([status,false,code],touch);
    const calls=[];
    DeviceSettings({text:zh=>zh,target:'peer',call:async req=>{calls.push(req);return status;},
      index:{get:()=>({})},desk:{sync(){}}});
    const input=find('input','data-pair-input');
    assert.equal(input.inputMode,'numeric');
    assert.equal(input.enterKeyHint,'go');
    let blurred=false;
    find('form').onSubmit({preventDefault(){},currentTarget:{elements:{[input.name]:{blur(){blurred=true;}}}}});
    assert.equal(blurred,touch && code.length===8);
    assert.deepEqual(calls,code.length===8?[{op:'pair',action:'connect',code,target:'peer'}]:[]);
  }
});

test('Icon-only update requests identify the target to assistive technology',()=>{
  const {createNotices}=fixture();
  const notices=createNotices(()=>{},()=> 'en');
  const request=notices.renderUpdate({id:'test-host',name:'Long workstation name',maintenance:true,mutual:true});
  assert.match(request.props['aria-label'],/Long workstation name/);
  assert.match(request.props['aria-label'],/Request update/);
});

test('A status message can be dismissed without responding to a pending upgrade',()=>{
  const {NoticeArea,find}=fixture([{items:[{id:'n',from:'peer',op:'updateNotice'}]}]);
  const calls=[];
  NoticeArea({call:req=>calls.push(req),t:()=> 'en',
    notices:{get:()=> 'Sent',show:value=>calls.push(value)}});
  assert.ok(find('button','data-relay-upgrade'));
  const dismiss=find('button','data-relay-dismiss-toast');
  assert.ok(dismiss?.['aria-label']);
  dismiss.onClick();
  assert.deepEqual(calls,['']);
});
