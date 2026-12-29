import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';

// Exercise the public slots without rebuilding the installed client.
const {outputFiles} = await build({
  entryPoints:[fileURLToPath(new URL('../client/settings.jsx',import.meta.url))],
  write:false,bundle:true,format:'cjs',platform:'browser',external:['react','react-dom'],
});

async function renderSlots(t, width = 320, height = 550) {
  const host = Object.assign(new EventTarget(), {
    innerWidth:width,innerHeight:height,location:{origin:'https://example.org'},
    visualViewport:Object.assign(new EventTarget(), {width,height,offsetTop:0,offsetLeft:0}),
  });
  const doc = new EventTarget();
  const longName = 'machine-name-'.repeat(6);
  const status = {
    self:'here', peers:[{id:'here',name:longName,online:true},
      ...Array.from({length:17},(_,i)=>({id:'remote'+i,name:longName+i,online:i!==0}))],
    sessionDevices:['remote1'],mode:'relay',relayRunning:true,relayUrl:host.location.origin,
    relayConfig:{url:host.location.origin,tokenSet:true},lanUrl:'http://example.local:8000',
    lanCandidates:['abcd:'.repeat(7)+'0001'],
  };
  let current, first;
  const dispose = fn => { if (typeof fn === 'function') t.after(fn); };
  const react = {
    createElement(type,props,...children) {
      if (typeof type === 'function') return type({...props,children});
      return {type,props:props || {},children:children.flat().filter(Boolean)};
    },
    useSyncExternalStore:(_,get)=>get(),
    useEffect:fn=>{if(current==='dsh-relay.location-panel')dispose(fn());},
    useRef:value=>({current:value}),
    useState(value){
      if (first && current==='dsh-relay' && value===null) { first=false;return [status,()=>{}]; }
      return [typeof value==='function' ? value() : value,()=>{}];
    },
  };
  const mod={exports:{}};
  new Function('module','require','window','document',outputFiles[0].text)(mod,id=>id==='react'?react:{},host,doc);
  const slots=new Map(), navigated=[];
  mod.exports.apply({
    connection:{rpc:{call:async()=>({ok:true,value:status})}},
    effect:fn=>dispose(fn()),
    layout:{selectPanel:id=>navigated.push(id)},
    slots:{inject:(_,fn)=>fn(),register:({id},fn)=>{slots.set(id,fn);}},
  });
  await new Promise(resolve=>setImmediate(resolve));
  function render(id) {
    first=true; current='dsh-relay'+(id?'.'+id:'');
    return slots.get(current)({t:(k,v)=>v?.name || k});
  }
  const anchor = {getBoundingClientRect:()=>({left:width-80,bottom:height-8,top:height-52})};
  const chip=render('location').children[0];
  chip.props.onClick({currentTarget:anchor});
  return {host,doc,chip,render,navigated};
}

test('a near-bottom phone picker fits above the keyboard and scrolls through every peer', async t=>{
  const {host,chip,render,navigated}=await renderSlots(t);
  Object.assign(host.visualViewport,{width:268,height:250,offsetLeft:18,offsetTop:27});
  const menu=render('location-panel');
  const s=menu.props.style;
  assert.ok(parseFloat(s.left)>=18 && parseFloat(s.left)+parseFloat(s.maxWidth)<=286);
  assert.ok(parseFloat(s.top)>=27 && parseFloat(s.top)+parseFloat(s.maxHeight)<=277);
  assert.equal(s.overflowY,'auto');
  assert.ok(Math.max(chip.props.style.height || 0,chip.props.style.minHeight || 0)>=44);
  const rows=menu.children.filter(n=>n.props.role==='menuitem');
  assert.equal(rows.length,19);
  assert(rows.every(row=>row.props.style.minHeight>=44));
  const find=id=>rows.find(row=>row.props['data-dsh-relay-location-row']===id);
  assert(find('remote0').props.disabled);
  find('remote1').props.onClick();
  assert.deepEqual(navigated,['dsh-relay.sessions']);
});

test('touching outside dismisses the picker, while touching a row leaves its own click in charge', async t=>{
  const {render,doc,host} = await renderSlots(t);
  host.visualViewport.height = 550;
  const menu = render('location-panel');
  const s = menu.props.style;
  assert.equal(s.transform,'translateY(-100%)');
  assert(parseFloat(s.top)<=498 && parseFloat(s.top)-parseFloat(s.maxHeight)>=0);
  const inside = new Event('pointerdown');
  doc.closest = selector => selector==='[data-dsh-relay-location-panel]';
  doc.dispatchEvent(inside);
  assert(render('location-panel'));
  doc.closest = ()=>false;
  doc.dispatchEvent(new Event('pointerdown'));
  assert.equal(render('location-panel'),null);
  assert.equal(render('location').children[0].props['aria-expanded'],false);
});

function nodes(n) {
  if (!n?.props) return [];
  return [n,...n.children.flatMap(nodes)];
}

test('long names and QR settings fit on a phone, controls stay tappable and PINs stay masked', async t=>{
  const {render,chip}=await renderSlots(t);
  assert.equal(chip.children.at(-1).props.style.textOverflow,'ellipsis');
  assert.equal(render('origin').children.at(-1).props.style.textOverflow,'ellipsis');
  const settings=nodes(render());
  const qr=settings.filter(n=>n.children.some(c=>c.type==='img'));
  assert.equal(qr.length,2);
  for (const grid of qr) assert.equal(grid.props.style.gridTemplateColumns,'minmax(0, 1fr)');
  const controls=settings.filter(n=>['button','input','select'].includes(n.type));
  assert(controls.some(n=>n.props.role==='switch'));
  assert(controls.some(n=>n.type==='select'));
  for (const el of controls) {
    const style=el.props.style;
    assert(Math.max(style.minHeight || 0, Number(style.height) || 0)>=44,el.type+' touch height');
  }
  assert.equal(settings.filter(n=>n.children.includes('········')).length,2);
});

test('desktop still uses the original compact trigger, split QR cards and keyboard dismissal',async t=>{
  const {chip,render,doc}=await renderSlots(t,1200,900);
  assert.equal(chip.props.style.height,28);
  const qr=nodes(render()).find(n=>n.children.some(c=>c.type==='img'));
  assert.equal(qr.props.style.gridTemplateColumns,'132px 1fr');
  assert(render('location-panel'));
  doc.dispatchEvent(Object.assign(new Event('keydown'),{key:'Escape'}));
  assert.equal(render('location-panel'),null);
});
