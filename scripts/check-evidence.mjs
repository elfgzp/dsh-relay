// Local verification only. Inspect every image visually before recording its digest.
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {strict as assert} from 'node:assert'

const repo=path.resolve(import.meta.dirname,'..')
const manifest=path.join(repo,'docs','reviewed.sha256')
const approved=new Map(fs.readFileSync(manifest,'utf8').trim().split(/\r?\n/).map(line=>{
  const [hash,file]=line.split('  ')
  assert.match(hash,/^[a-f0-9]{64}$/)
  assert.match(file,/^docs\/[A-Za-z0-9._/-]+\.png$/)
  return [file,hash]
}))
const policy=process.env.DOCS_EXCLUDE_FILE
const excluded=policy?fs.readFileSync(policy,'utf8').toLowerCase().split(/\r?\n/).map(s=>s.trim()).filter(Boolean):[]
const privateData=/(?:-----BEGIN [^\r\n]*PRIVATE KEY|(?:ghp_|github_pat_)[a-z0-9_]{15,}|bearer\s+[a-z0-9._-]{12,}|[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:\d{1,3}\.){3}\d{1,3}\b|[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}|\/(?:Users|home)\/[^\s/]+\/|\b(?:[a-f\d]{2}:){5}[a-f\d]{2}\b)/i
let images=0, pages=0, links=0
function inspect(rel) {
  const file=path.join(repo,rel)
  const entry=fs.lstatSync(file)
  assert.ok(!entry.isSymbolicLink(),rel)
  if(entry.isDirectory()){
    for(const part of fs.readdirSync(file))inspect(rel+'/'+part)
    return
  }
  assert.ok(entry.isFile(),rel)
  if(file===manifest)return
  const b=fs.readFileSync(file)
  if(rel.endsWith('.png')){
    assert.equal(approved.get(rel),createHash('sha256').update(b).digest('hex'),'Review changed screenshot: '+rel)
    assert.equal(b.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
    let end=false
    for(let i=8;i<b.length;){
      const n=b.readUInt32BE(i),k=b.toString('ascii',i+4,i+8)
      assert.ok(!end&&['IHDR','PLTE','IDAT','IEND','sRGB','pHYs','gAMA','cHRM','tRNS'].includes(k),rel+' unexpected metadata')
      i+=12+n
      assert.ok(i<=b.length)
      end=k==='IEND'
    }
    assert.ok(end)
    images++
    return
  }
  assert.ok(rel.endsWith('.md'),'Only reviewed Markdown and PNG files are accepted: '+rel)
  const text=b.toString('utf8')
  assert.ok(!privateData.test(text.replace(/\b(?:127\.0\.0\.1|0\.0\.0\.0|192\.0\.2\.\d{1,3}|you@example\.com)\b/g,''))&&!excluded.some(t=>(rel+'\n'+text).toLowerCase().includes(t)),'Review content: '+rel)
  pages++
  for(const [,ref] of text.matchAll(/\]\(([^)\s]+)(?:\s+[^)]*)?\)/g)){
    if(ref.startsWith('#')||/^https:\/\//.test(ref))continue
    const target=fs.realpathSync(path.resolve(path.dirname(file),decodeURIComponent(ref.split('#')[0])))
    assert.ok(target.startsWith(repo+path.sep)&&fs.statSync(target).isFile(),rel)
    links++
  }
}
inspect('docs')
assert.equal(images,approved.size)
console.log({pages,links,images})
