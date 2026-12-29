import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles} = await build({
  entryPoints:[fileURLToPath(new URL('../client/workspace-list.jsx',import.meta.url))],
  bundle:true, write:false, format:'cjs', external:['react','react-dom'],
});

// Render the real list and row components, skipping Host subscriptions and DOM layout.
function render(mode,touch=false) {
  const area = {};
  const document = {body:{}}, window = {localStorage:{getItem:()=>mode},matchMedia:()=>({matches:touch})};
  const react = {
    createElement(type,props,...children) {
      return typeof type==='function' ? type({...props,children}) : {type,props,children};
    },
    useEffect(){},
    useSyncExternalStore:(_,get)=>get(),
    useRef:current=>({current}),
    useState(initial) {
      // Only the list's first hook starts as a missing sidebar region.
      const value = typeof initial==='function' ? initial() : initial;
      return [value,()=>{}];
    },
  };
  const module = {exports:{}};
  new Function('module','require','window','document',outputFiles[0].text)(
    module, id=>id==='react' ? react : {createPortal:child=>child},window,document);
  const peers = [
    {id:'here',name:'Local workstation',local:true},
    {id:'there',name:'Remote name / very long',local:false},
    {id:'no-name',local:false},
  ];
  const rows = peers.map(peer=>({id:'same-id',peer,title:'Same title',workspaceName:'Work',workspaceId:'ws'}));
  const groups = rows.map(row=>({peer:{...row.peer,online:true,capable:true},rows:[row]}));
  const opened = [];
  const state = react.useState;
  react.useState = initial=>{react.useState=state;return [area,()=>{}];};
  const root = module.exports.WorkspaceList({
    desk:{get:()=>({panes:[],inView:false})},index:{get:()=>({rows,groups})},
    onLocal:id=>opened.push(['local',id]),
    onOpen:(_,__,r)=>opened.push([r.peer.id,r.id]),
  });
  const nodes = [];
  function visit(node) {
    if(!node || typeof node!=='object') return;
    nodes.push(node);
    node.children.flat(Infinity).forEach(visit);
  }
  visit(root);
  return {find:cls=>nodes.filter(node=>node.props?.className===cls),opened};
}

test('Flat rows reserve one icon per host and keep the device name accessible',()=>{
  const {find,opened} = render('flat');
  assert.deepEqual(find('rmDevice').map(n=>n.props['data-kind']),['local','remote','remote']);
  const icons = find('rmDevice');
  const colors = icons.map(icon=>icon.props.style);
  assert.equal(new Set(colors.map(c=>c['--rm-light'])).size,3);
  assert.equal(new Set(colors.map(c=>c['--rm-dark'])).size,3);
  assert.deepEqual(render('machines').find('rmGlyph').map(icon=>icon.props.style),colors);
  const rows = find('rmRow');
  assert.deepEqual(rows.map(r=>r.props['aria-label']),[
    'Same title · Local workstation','Same title · Remote name / very long','Same title · no-name',
  ]);
  for(const row of rows) {
    const [title,icon] = row.children;
    assert.deepEqual(title.children,['Same title']);
    assert.equal(icon.props.title,'');
    assert.equal(icon.children[0].type,'svg');
    assert.equal(icon.props['aria-hidden'],'true');
    assert.equal(typeof icon.props.onPointerMove,'function');
    assert.equal(typeof icon.props.onPointerLeave,'function');
    assert.equal(typeof row.props.onFocus,'function');
    row.props.onClick();
  }
  assert.deepEqual(opened,[['local','same-id'],['there','same-id'],['no-name','same-id']]);
});

test('Touch rows separate the device hint from session navigation',()=>{
  const {find,opened} = render('flat',true);
  const row = find('rmRow')[1], icon = find('rmDevice')[1];
  assert.equal(row.type,'div');
  assert.equal(icon.type,'button');
  assert.equal(icon.props['aria-label'],'Remote name / very long');
  assert.equal(icon.props['aria-expanded'],false);
  icon.props.onClick({currentTarget:{}});
  assert.deepEqual(opened,[]);
  find('rmOpen')[1].props.onClick();
  assert.deepEqual(opened,[['there','same-id']]);
  assert.equal(render('machines',true).find('rmDevice').length,0);
});

test('Grouped rows leave the device name in the heading',()=>{
  const {find} = render('machines');
  assert.equal(find('rmFold').length,3);
  assert.equal(find('rmRow').length,3);
  assert.equal(find('rmDevice').length,0);
});
