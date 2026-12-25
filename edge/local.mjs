import { DatabaseSync } from 'node:sqlite'
import { createServer } from 'node:http'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { resolve, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomBytes } from 'node:crypto'
import worker from './worker.mjs'
import { makeOwner } from './bootstrap.mjs'
import { token } from './security.mjs'
import allowed from './public.json' with {type:'json'}

const root=fileURLToPath(new URL('../',import.meta.url))
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.jpg':'image/jpeg','.svg':'image/svg+xml'}
const read=file=>readFileSync(resolve(root,file))
export function localDB(path=':memory:') {
  const db=new DatabaseSync(path)
  db.exec('PRAGMA foreign_keys=ON;')
  db.exec(read('edge/schema.sql').toString())
  if(!db.prepare('PRAGMA table_info(users)').all().some(col=>col.name==='mobile')) db.exec('ALTER TABLE users ADD COLUMN mobile TEXT')
  const prepare=(sql,params=[])=>{
    const statement=db.prepare(sql)
    function exec(){
      const write=!/^SELECT\b/i.test(sql.trim())
      const results=statement.all(...params)
      return {results,meta:{changes:write?db.prepare('SELECT changes() n').get().n:0}}
    }
    return {
      bind:(...values)=>prepare(sql,values),
      first:()=>statement.get(...params)||null,
      run:exec,all:exec
    }
  }
  return {
    prepare,close:()=>db.close(),
    batch(statements){
      db.exec('BEGIN IMMEDIATE')
      try{
        const out=statements.map(s=>s.run())
        db.exec('COMMIT')
        return out
      }catch(err){db.exec('ROLLBACK');throw err}
    }
  }
}
export const ASSETS={
  fetch(req){
    const file=new URL(req.url).pathname.slice(1)
    if(!allowed.includes(file))return new Response('Not found',{status:404})
    return new Response(req.method==='HEAD'?null:read(file),{headers:{'Content-Type':types[extname(file)]}})
  }
}
async function serve(){
  process.umask(0o077)
  const port=Number(process.env.PORT||8080)
  const local=resolve(root,'.preview')
  mkdirSync(local,{recursive:true,mode:0o700})
  function persistent(name,init) {
    const path=resolve(local,name)
    if(!existsSync(path))writeFileSync(path,init()+'\n',{mode:0o600,flag:'wx'})
    return readFileSync(path,'utf8').trim()
  }
  const PEPPER=persistent('pepper',token)
  const DB=localDB(resolve(local,'data.sqlite'))
  if(!DB.prepare("SELECT id FROM users WHERE role='admin'").first()){
    const password=process.env.MRK_PREVIEW_PASSWORD||persistent('admin-password',()=>randomBytes(20).toString('base64url'))
    const {sql,params}=await makeOwner(password,PEPPER)
    DB.prepare(sql).bind(...params).run()
  }
  const env={DB,ASSETS,PEPPER,PUBLIC_SITE:'https://mohammadrk-en.mohammadrezakhaki82.workers.dev'}
  env.localCheck=()=>true // isolated developer preview only
  const name=process.env.CODESPACE_NAME, domain=process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN
  const forwarded=name && domain && /^[a-z0-9-]+$/.test(name) && /^[a-z0-9.-]+$/.test(domain)
    ? 'https://'+name+'-'+port+'.'+domain : ''
  const base='http://127.0.0.1:'+port
  const server=createServer(async (req,res)=>{
    try{
      const host=req.headers.host
      const origin=forwarded&&[host,req.headers['x-forwarded-host']].includes(new URL(forwarded).host)
        ? forwarded : host==='localhost:'+port ? 'http://'+host : host==='127.0.0.1:'+port ? base : ''
      if(!origin || !req.url.startsWith('/') || req.url.startsWith('//')){res.writeHead(400);return res.end()}
      const headers=new Headers()
      for(const [key,value] of Object.entries(req.headers)) if(value)headers.set(key,String(value))
      headers.set('CF-Connecting-IP','127.0.0.1')
      const request=new Request(origin+req.url,{method:req.method,headers,...(req.method==='POST'?{body:req,duplex:'half'}:{})})
      const out=await worker.fetch(request,env,{waitUntil:promise=>Promise.resolve(promise).catch(()=>{})})
      res.statusCode=out.status
      for(const [key,v] of out.headers) if(key!=='set-cookie') res.setHeader(key,v)
      if(out.headers.has('set-cookie'))res.setHeader('Set-Cookie',out.headers.getSetCookie())
      res.end(Buffer.from(await out.arrayBuffer()))
    }catch{res.writeHead(500);res.end()}
  })
  server.listen(port,'127.0.0.1',()=>console.log('Private local preview:',forwarded||base))
}
if(process.argv[1]===fileURLToPath(import.meta.url))await serve()
