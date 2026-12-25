import test from 'node:test'
import assert from 'node:assert/strict'
import {pbkdf2Sync, randomBytes} from 'node:crypto'
import {TOTP,Secret} from './otpauth.mjs'
import worker from './worker.mjs'
import {localDB, ASSETS} from './local.mjs'
import {makeOwner} from './bootstrap.mjs'
import {token} from './security.mjs'
import {human} from './bot.mjs'
import files from './public.json' with {type:'json'}

const origin='https://portfolio.example'
const ctx={waitUntil(task){return task}}
const frontendProof=(pw,salt)=>pbkdf2Sync(pw,'mrk-v1:'+salt,600000,32,'sha256').toString('hex')
const password=()=>randomBytes(20).toString('base64url')
async function fixture(t) {
  const DB=localDB(), PEPPER=token(), pw=password()
  t.after(()=>DB.close())
  const owner=await makeOwner(pw,PEPPER)
  DB.prepare(owner.sql).bind(...owner.params).run()
  const env={DB,ASSETS,PEPPER,localCheck:(action,value)=>value===action+'-passed'}
  function browser(){
    let session=''
    async function req(path,data,status=200,headers={}){
      const response=await worker.fetch(new Request(origin+'/api/'+path,{
        method:data?'POST':'GET',body:data?JSON.stringify(data):undefined,
        headers:{'Cookie':session,'Content-Type':'application/json','Origin':origin,'X-MRK':'1','CF-Connecting-IP':'192.0.2.1',...headers}
      }),env,ctx)
      const json=await response.json()
      assert.equal(response.status,status,path+' '+(json.error||''))
      assert.match(response.headers.get('cache-control'),/no-store/)
      const cookies=response.headers.getSetCookie()
      if(cookies.length){
        for(const v of ['__Host-','HttpOnly','Secure','SameSite=Lax'])assert.ok(cookies[0].includes(v))
        session=cookies[0].split(';')[0]
      }
      return json
    }
    const signup=async(username='Mina',email='mina@example.org',status=200,props={})=>{
      const salt=token(16),pw=password()
      await req('signup',{display:'Mina K',username,email,salt,proof:frontendProof(pw,salt),challenge:'signup-passed',...props},status)
      return pw
    }
    const login=async(login,pw,status=200)=>{
      const {salt}=await req('salt',{login})
      return req('login',{login,proof:frontendProof(pw,salt),challenge:'login-passed'},status)
    }
    const get=async()=>req('session')
    return {get,req,login,signup}
  }
  return {env,browser,pw,DB}
}

test('standalone files, CSP and public route responses',async()=>{
  for(const file of [...files,'auth','']){
    const r=await worker.fetch(new Request(origin+'/'+file),{ASSETS},ctx)
    assert.equal(r.status,200,file)
    assert.match(r.headers.get('content-security-policy'),/frame-ancestors 'none'/)
    assert.ok((await r.arrayBuffer()).byteLength>0)
  }
  for (const route of ['/account','/portal','/admin','/support']) {
    const guest=await worker.fetch(new Request(origin+route),{ASSETS},ctx)
    assert.equal(guest.status,302)
    assert.equal(guest.headers.get('Location'),origin+'/auth')
  }
  const home=await (await ASSETS.fetch(new Request(origin+'/index.html'))).text()
  assert.match(home,/Sign up for 10% off/)
  assert.match(home,/Mohammadreza Khaki/)
  assert.equal((home.match(/class="slide-card /g)||[]).length,3)
})
test('direct registration, role isolation, uniqueness and login by either identifier',async t=>{
  const {browser}=await fixture(t), member=browser(), other=browser()
  await member.req('admin',null,401)
  const pass=await member.signup('Mina','mina+demo@example.org',200,{role:'admin'})
  const me=(await member.get()).user
  assert.equal(me.admin,false)
  assert.equal(me.username,'Mina')
  await member.req('admin',null,403)
  await member.req('manage',{action:'logout'},403)
  await other.signup('mInA','second@example.org',409)
  await other.signup('Other','MINA+DEMO@example.org',409)
  await other.signup('MOHAMMAD','else@example.org',400)
  await other.signup('Other','invalid',400)
  await member.req('logout',{})
  assert.equal((await member.get()).user,null)
  await member.login('MINA',pass)
  await other.login('mina+demo@example.org',pass)
  assert.equal((await other.get()).user.username,'Mina')
})
test('profile, login changes and revocation of other sessions',async t=>{
  const {browser}=await fixture(t), a=browser(), b=browser()
  const pw=await a.signup()
  await b.login('Mina',pw)
  const u=(await a.get()).user
  const draft={display:'سمیرا',avatar:'design'}
  await a.req('profile',draft)
  assert.equal((await a.get()).user.display,draft.display)
  await a.req('profile',{...draft,username:'Changed'},400)
  const salt=token(16), changed=password()
  await a.req('profile',{...draft,username:'Changed',salt,current:frontendProof(pw,u.salt),proof:frontendProof(changed,salt)})
  assert.equal((await a.get()).user.username,'Changed')
  assert.equal((await b.get()).user,null)
  await b.login('Mina',pw,401)
  await b.login('Changed',changed)
  assert.equal((await b.get()).user.avatar,'design')
})
test('management, live status, selected and all-members mail, withdrawal, suspend and resume',async t=>{
  const {browser,pw}=await fixture(t), a=browser(), b=browser(), owner=browser()
  const mp=await a.signup()
  await b.signup('Sina','sina@example.org')
  assert.ok((await owner.login('mohammad',pw)).admin)
  const roster=await owner.req('admin?page=0&online=1')
  assert.equal(roster.stats.online,3)
  const id=roster.members.find(m=>m.username==='Mina').id
  const message={title:'Hello',message:'خوش آمدید'}
  assert.equal((await owner.req('send',{...message,ids:[id]})).sent,1)
  assert.equal((await a.get()).inbox[0].body,message.message)
  assert.equal((await b.get()).inbox.length,0)
  const sent=(await owner.req('admin')).history[0]
  await owner.req('withdraw',{id:sent.id})
  assert.equal((await a.get()).inbox.length,0)
  assert.equal((await owner.req('send',{...message,all:true})).sent,2)
  assert.equal((await b.get()).inbox.length,1)
  await owner.req('manage',{id,action:'logout'})
  assert.equal((await a.get()).user,null)
  await a.login('Mina',mp)
  await owner.req('manage',{id,action:'suspend'})
  await a.login('Mina',mp,401)
  await owner.req('manage',{id,action:'resume'})
  await a.login('Mina',mp)
  assert.ok((await a.get()).user)
})
test('anti-bot, cross-site, rate and verification errors never create accounts',async t=>{
  const {browser,DB}=await fixture(t), a=browser()
  await a.req('signup',{},403,{Origin:'https://other.invalid'})
  await a.req('signup',{},415,{'Content-Type':'text/plain'})
  await a.signup('Mina','mina@example.org',403,{challenge:''})
  for(let i=0;i<14;i++)await a.req('signup',{},403)
  await a.req('signup',{},429)
  assert.equal(DB.prepare('SELECT count(*) n FROM users').first().n,1)
})
test('Turnstile verification is bound to the action and current hostname',async t=>{
  const env={TURNSTILE_SECRET:'mock',TURNSTILE_SITEKEY:'mock',HOSTS:'portfolio.example'}
  const url=new URL(origin)
  let result={success:true,hostname:url.hostname,action:'signup'}
  t.mock.method(globalThis,'fetch',async()=>Response.json(result))
  assert.equal(await human(env,url,'signup','test'),true)
  assert.equal(await human(env,url,'login','test'),false)
  assert.equal(await human(env,url,'signup',''),false)
  result={...result,hostname:'other.example'}
  assert.equal(await human(env,url,'signup','test'),false)
  result={...result,hostname:url.hostname,success:false}
  assert.equal(await human(env,url,'signup','test'),false)
})

test('optional administrator authenticator enrollment, time check, replay guard and recovery',async t=>{
  const {browser,pw,DB}=await fixture(t),owner=browser(),other=browser(),fresh=browser()
  await owner.login('mohammad',pw)
  await other.login('mohammad',pw)
  const me=(await owner.get()).user
  const current=frontendProof(pw,me.salt)
  const {seed,ticket,backup}=await owner.req('factor-prepare',{current})
  const generator=new TOTP({secret:Secret.fromBase32(seed)})
  const factor=generator.generate({timestamp:Date.now()-30000})
  await other.req('factor-enable',{ticket,factor},400)
  await owner.req('factor-enable',{ticket,factor:'x'},400)
  await owner.req('factor-enable',{ticket,factor})
  assert.equal((await owner.get()).protectedAdmin,true)
  assert.equal((await other.get()).user,null)
  assert.equal((await fresh.login('mohammad',pw)).second,true)
  await fresh.req('admin',null,401)
  const opts={login:'mohammad',proof:current,challenge:'login-passed',factor:generator.generate()}
  await fresh.req('login',opts)
  assert.equal((await fresh.get()).user.admin,true)
  await other.req('login',opts,401)
  await other.req('login',{...opts,factor:backup})
  assert.equal((await other.get()).protectedAdmin,false)
  assert.equal((await fresh.get()).user,null)
  assert.equal(DB.prepare('SELECT count(*) n FROM admin_factors').first().n,0)
})

test('mobile is optional, normalized, encrypted, removable and visible only to its owner and manager',async t=>{
  const {browser,pw,DB}=await fixture(t),owner=browser(),first=browser(),second=browser()
  await first.signup('Mina','mina@example.org',200,{mobile:'۰۹۱۲ ۳۴۵ ۶۷۸۹'})
  const mobile='+989123456789'
  assert.equal((await first.req('mobile',{})).mobile,mobile)
  await second.signup('Nima','nima@example.org')
  await owner.login('mohammad',pw)
  const roster=await owner.req('admin')
  const member=roster.members.find(m=>m.username==='Mina')
  assert.equal(member.has_mobile,1)
  assert.ok(!JSON.stringify(roster).includes(mobile))
  const id=member.id
  assert.ok(!DB.prepare('SELECT mobile FROM users WHERE id=?').bind(id).first().mobile.includes(mobile))
  await second.req('mobile',{desk:true,id},403)
  assert.equal((await second.req('mobile',{id})).mobile,'')
  assert.equal((await owner.req('mobile',{desk:true,id})).mobile,mobile)
  const person={display:'Mina',avatar:'design'}
  await first.req('profile',{...person,mobile:'invalid'},400)
  await first.req('profile',{...person,mobile:'+44 7700 900123'})
  assert.equal((await first.req('mobile',{})).mobile,'+447700900123')
  await first.req('profile',{...person,mobile:''})
  assert.equal((await owner.req('mobile',{desk:true,id})).mobile,'')
})
test('tickets are private, encrypted, threaded, acknowledged, closable and rate-limited',async t=>{
  const {browser,pw,DB}=await fixture(t), a=browser(), b=browser(), manager=browser()
  await a.req('tickets',{},401)
  await a.signup()
  await b.signup('Sina','sina@example.org')
  await manager.login('mohammad',pw)
  const draft={subject:'یک پرسش',message:'سلام، درخواست پشتیبانی دارم.'}
  await a.req('ticket-new',{...draft,message:'  '},400)
  const {id}=await a.req('ticket-new',draft)
  assert.ok(!DB.prepare('SELECT body FROM ticket_posts WHERE ticket=?').bind(id).first().body.includes(draft.message))
  assert.ok(!DB.prepare('SELECT subject FROM tickets WHERE id=?').bind(id).first().subject.includes(draft.subject))
  assert.equal((await b.req('tickets',{})).total,0)
  await b.req('ticket-view',{id},404)
  await b.req('ticket-reply',{id,message:'Hello'},404)
  await b.req('tickets',{desk:true},403)
  await a.req('ticket-state',{id,state:'closed'},403)
  await a.req('ticket-reply',{id,desk:true,message:'Hello'},403)
  const inbox=await manager.req('tickets',{desk:true})
  assert.equal(inbox.unread,1)
  assert.equal(inbox.items[0].username,'Mina')
  assert.equal(inbox.items[0].subject,draft.subject)
  assert.equal((await manager.req('ticket-view',{id,desk:true})).messages[0].body,draft.message)
  assert.equal((await manager.req('tickets',{desk:true})).unread,0)
  await manager.req('ticket-reply',{id,desk:true,message:'پاسخ پشتیبانی'})
  assert.equal((await a.get()).supportUnread,1)
  const thread=await a.req('ticket-view',{id})
  assert.equal(thread.state,'answered')
  assert.equal(thread.messages[1].body,'پاسخ پشتیبانی')
  assert.equal((await a.get()).supportUnread,0)
  await a.req('ticket-reply',{id,message:'Thanks!'})
  assert.equal((await manager.req('tickets',{desk:true})).unread,1)
  await manager.req('ticket-state',{id,desk:true,state:'closed'})
  await a.req('ticket-reply',{id,message:'Hello'},409)
  await manager.req('ticket-state',{id,desk:true,state:'open'})
  await a.req('ticket-reply',{id,message:'One more question'})
  for(let i=0;i<4;i++)await a.req('ticket-new',draft)
  await a.req('ticket-new',draft,429)
})
test('edge rate limits are checked before database work',async()=>{
  const request=new Request(origin+'/api/session')
  const result=await worker.fetch(request,{PEPPER:token(),API_RATE:{limit:async()=>({success:false})}},ctx)
  assert.equal(result.status,429)
})
