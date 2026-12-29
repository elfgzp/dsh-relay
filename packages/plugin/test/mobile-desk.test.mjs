import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles} = await build({entryPoints:[fileURLToPath(new URL('../client/session-desk.jsx',import.meta.url))],
  bundle:true,write:false,format:'cjs',external:['react','react-dom']});
function render(){
  const nodes=[], calls=[], module={exports:{}};
  const react={
    createElement(type,props,...children){
      if(typeof type==='function')return type({...props,children});
      const node={type,props:props||{},children};nodes.push(node);return node;
    },
    useEffect(){},useRef:current=>({current}),useState:v=>[v,()=>{}],useSyncExternalStore:(_,get)=>get(),
  };
  new Function('module','require','window',outputFiles[0].text)(module,()=>react,{matchMedia:()=>({matches:true})});
  const panes=['one','two'].map(key=>({key,target:key,name:key,title:'Test chat',messages:[],draft:''}));
  const desk={get:()=>({panes,visible:['one','two'],focused:'two',devices:{peers:[]}}),
    preferences(){},focus:key=>calls.push(key)};
  module.exports.SessionDesk({desk,request:{entry:{}}});
  return {nodes,calls};
}

test('The compact switcher follows focus, not the first pane, and selects by key',()=>{
  const {nodes,calls}=render();
  const select=nodes.find(n=>n.type==='select'&&n.props['data-desk-switch']!==undefined);
  assert.ok(select);
  assert.equal(select.props.value,'two');
  select.props.onChange({target:{value:'one'}});
  assert.deepEqual(calls,['one']);
});

test('Reserve room for the mobile Host CPU launcher only when present',()=>{
  const css=render().nodes.find(n=>n.type==='style').children.join('');
  assert.match(css,/body:has\(button\[aria-label\*="Host CPU"\]\) \.rdCompose\{margin-right:58px/);
});

test('The mobile composer fits a reduced viewport and avoids input zoom',()=>{
  const css=render().nodes.find(n=>n.type==='style').children.join('');
  assert.match(css,/--rd-available-height/);
  assert.match(css,/\.rdCompose textarea\s*\{[^}]*font-size:16px/);
});
