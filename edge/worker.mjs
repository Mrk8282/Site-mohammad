import { support,encodePhone } from './support.mjs'
import { token, digest, proofFormat, saltFormat, seal, passwordData, passwordValid } from './security.mjs'
import { beginSetup,confirmSetup,verifyFactor } from './admin-factor.mjs'
import { human } from './bot.mjs'

const protections = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'",
  'Cross-Origin-Resource-Policy':'same-origin', 'X-Permitted-Cross-Domain-Policies':'none',
  'Origin-Agent-Cluster':'?1', 'X-DNS-Prefetch-Control':'off',
  'Strict-Transport-Security': 'max-age=31536000',
  'Referrer-Policy': 'no-referrer', 'X-Frame-Options':'DENY',
  'X-Content-Type-Options':'nosniff', 'Cross-Origin-Opener-Policy':'same-origin',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=(), usb=()'
}
const privateHeaders = {...protections, 'Cache-Control':'private, no-store', 'X-Robots-Tag':'noindex, nofollow'}
const avatars = ['spark','code','crown','design','bolt','shield']
const minute = 60, hour = 3600, day = 86400
const clean = v => typeof v === 'string' ? v.trim() : ''
const emailOk = v => v.length <= 254 && /^[a-z0-9_+-]+(?:\.[a-z0-9_+-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(v)
const validName = s => s.length >= 2 && s.length <= 80 && !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(s)
const validUsername = s => /^[A-Za-z0-9][A-Za-z0-9_.-]{2,59}$/.test(s) && !/^(?:admin|administrator|mohammad|root|support|moderator)$/i.test(s)
const changes = result => result?.meta?.changes || 0
class Expected extends Error {
  constructor(status, msg) { super(msg); this.status = status }
}
function requireThat(condition, message = 'Invalid request.', status = 400) {
  if (!condition) throw new Expected(status,message)
}
const denied = 'Sign in to continue.'
const genericLogin = 'Sign-in failed. Check your username and password.'
const botMessage = 'Please complete the anti-bot check and try again.'
const conflict = 'The username or email is unavailable. Try a different username or sign in.'
function cookie(req, name) {
  const part = (req.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(s=>s.startsWith(name+'='))
  const value = part?.slice(name.length+1)
  return proofFormat.test(value) ? value : ''
}
async function bodyOf(req) {
  requireThat(req.headers.get('content-type')?.split(';')[0] === 'application/json' && req.headers.get('x-mrk') === '1', 'JSON required.',415)
  requireThat(Number(req.headers.get('content-length')||0) <= 16384, 'Request too large.',413)
  let length = 0, text = ''
  const reader = req.body?.getReader(), decoder = new TextDecoder()
  requireThat(reader)
  for (;;) {
    const {value,done} = await reader.read()
    if (done) break
    length += value.length
    if (length>16384) { await reader.cancel(); throw new Expected(413,'Request too large.') }
    text += decoder.decode(value,{stream:true})
  }
  let body
  try { body = JSON.parse(text+decoder.decode()) } catch { throw new Expected(400,'Invalid JSON.') }
  requireThat(body && typeof body === 'object' && !Array.isArray(body))
  return body
}

async function activeUser(env,now,tokenId) {
  if (!tokenId) return null
  return env.DB.prepare('SELECT u.*,s.seen FROM users u JOIN sessions s ON s.user_id=u.id AND s.revision=u.revision WHERE s.token=? AND s.expires>? AND u.suspended=0 AND (u.role!=? OR s.seen>?)').bind(tokenId,now,'admin',now-30*minute).first()
}

async function api(req,env,ctx,url) {
  const now = Math.floor(Date.now()/1000), db = env.DB, secret = env.PEPPER
  const post = req.method === 'POST'
  const method = req.method+' '+url.pathname.slice(5)
  requireThat(post || req.method === 'GET','Method not allowed.',405)
  if (post) requireThat(req.headers.get('origin') === url.origin && ['same-origin','none',null].includes(req.headers.get('sec-fetch-site')), 'Untrusted origin.',403)
  // Reject excess traffic before parsing a body or touching the database.
  const ip = req.headers.get('CF-Connecting-IP') || 'local'
  const limiter = ['POST salt','POST login','POST signup'].includes(method)?env.AUTH_RATE:env.API_RATE
  if (limiter) {
    const key=await seal(secret,'portfolio-rate:'+ip)
    const result=await limiter.limit({key})
    requireThat(result.success,'Please wait a minute before retrying.',429)
  }
  const b = post ? await bodyOf(req) : {}
  const stmt = (sql,...args) => args.length ? db.prepare(sql).bind(...args) : db.prepare(sql)
  const one = (sql,...args) => stmt(sql,...args).first()
  const run = (sql,...args) => stmt(sql,...args).run()
  const headers = new Headers(privateHeaders)
  const json = (v={ok:true}) => Response.json(v,{headers})
  const prefix = url.protocol === 'https:' ? '__Host-mrk-' : 'mrk-local-'
  const set = (name,val,age) => headers.append('Set-Cookie',prefix+name+'='+val+'; Path=/; Max-Age='+age+'; HttpOnly; SameSite=Lax'+(url.protocol==='https:'?'; Secure':''))
  const sid = await digest(cookie(req,prefix+'sid'))
  const batch = (...queries) => db.batch(queries)
  async function limit(...rules) {
    const queries = await Promise.all(rules.map(async ([name,value,max,period]) => {
      const bucket = await seal(secret,'rate:'+name+':'+value)
      return stmt('INSERT INTO limits(bucket,uses,until_at) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET uses=CASE WHEN until_at<=? THEN 1 ELSE uses+1 END, until_at=CASE WHEN until_at<=? THEN excluded.until_at ELSE until_at END RETURNING uses',bucket,now+period,now,now)
    }))
    const results = await db.batch(queries)
    requireThat(results.every((r,i)=>r.results[0].uses <= rules[i][2]), 'Too many requests. Wait a few minutes before retrying.',429)
    return results.map(r=>r.results[0].uses)
  }
  const userByLogin = login => one('SELECT * FROM users WHERE username=? OR email=? LIMIT 1',login,login)
  const current = () => activeUser(env,now,cookie(req,prefix+'sid')?sid:null)
  const factor = id => one('SELECT * FROM admin_factors WHERE user_id=?',id)
  const publicUser = u => u && ({username:u.username,display:u.display_name,avatar:u.avatar,admin:u.role==='admin',salt:u.salt})
  const touch = async u => {
    if (u && now-u.seen >= 40) await batch(
      stmt('UPDATE sessions SET seen=? WHERE token=? AND expires>?',now,sid,now),
      stmt('UPDATE users SET last_seen=? WHERE id=? AND revision=?',now,u.id,u.revision))
  }
  async function login(u,remember=false) {
    const session = token(), hash = await digest(session)
    const ttl = u.role==='admin' ? 8*hour : (remember?14*day:day)
    const [insert] = await batch(
      stmt('INSERT INTO sessions(token,user_id,expires,seen,revision) SELECT ?,id,?,?,revision FROM users WHERE id=? AND revision=? AND suspended=0',hash,now+ttl,now,u.id,u.revision),
      stmt('UPDATE users SET last_login=?, last_seen=? WHERE id=? AND revision=? AND suspended=0',now,now,u.id,u.revision),
      stmt('DELETE FROM sessions WHERE token=?',sid),
      stmt('DELETE FROM sessions WHERE user_id=? AND token NOT IN (SELECT token FROM sessions WHERE user_id=? ORDER BY seen DESC,rowid DESC LIMIT 10)',u.id,u.id)
    )
    requireThat(changes(insert),genericLogin,401)
    set('sid',session,ttl)
    return json({admin:u.role==='admin'})
  }
  const sweep = () => batch(...[['sessions','expires'],['limits','until_at']].map(([table,col])=>stmt('DELETE FROM '+table+' WHERE '+col+'<=?',now)))
  if (method==='GET session') {
    const u = await current()
    await touch(u)
    const inbox = u ? (await stmt('SELECT title,body,sent FROM messages JOIN recipients ON message=id WHERE member=? ORDER BY sent DESC, messages.rowid DESC LIMIT 60',u.id).all()).results : []
    const protectedAdmin=u?.role==='admin' && Boolean(await factor(u.id))
    const supportUnread=u?(await one('SELECT count(*) n FROM tickets WHERE owner=? AND unread_owner=1',u.id)).n:0
    return json({user:publicUser(u),inbox,protectedAdmin,supportUnread,sitekey:env.TURNSTILE_SITEKEY||null})
  }
  if (method==='POST logout') {
    await run('DELETE FROM sessions WHERE token=?',sid)
    set('sid','',0)
    return json()
  }
  if (method==='POST salt' || method==='POST login') {
    const loginName = clean(b.login).toLowerCase()
    requireThat(loginName && loginName.length<=254,genericLogin,401)
    if (method==='POST salt') {
      await limit(['salt',ip,60,10*minute])
      const row = await userByLogin(loginName)
      const other = (await seal(secret,'missing:'+loginName)).slice(0,32)
      return json({salt:row?.salt || other})
    }
    const counts=await limit(['login',ip,35,10*minute],['pair',ip+':'+loginName,8,10*minute],['user',loginName,80,hour])
    if(counts[0]>8 || counts[1]>3 || counts[2]>10)
      requireThat(await human(env,url,'login',b.challenge,ip),botMessage,403)
    requireThat(proofFormat.test(clean(b.proof)),genericLogin,401)
    const row = await userByLogin(loginName)
    const ok = await passwordValid(secret,row,b.proof)
    requireThat(ok && row && !row.suspended,genericLogin,401)
    ctx.waitUntil(sweep())
    if (row.role==='admin') {
      const auth=await factor(row.id)
      if (auth) {
        const code=clean(b.factor)
        if (!code) return json({second:true})
        const accepted=await verifyFactor(secret,auth,code,now,run)
        requireThat(accepted,'Invalid or already used authenticator code. Try the next code.',401)
        if (code.length===32) await run('DELETE FROM sessions WHERE user_id=?',row.id)
      }
    }
    return login(row,b.remember===true)
  }
  if (method==='POST signup') {
    requireThat(!await current(),'Sign out before creating a new account.',409)
    await limit(['register',ip,15,10*minute],['daily',ip,50,day])
    requireThat(await human(env,url,'signup',b.challenge,ip),botMessage,403)
    const email=clean(b.email).toLowerCase(), name=clean(b.display)
    const username=clean(b.username), id=token(16)
    requireThat(emailOk(email),'Enter a valid email address.')
    requireThat(validName(name),'Enter your full name (2–80 characters).')
    requireThat(validUsername(username),'Choose a different username. Use 3–60 letters, numbers, dots, underscores or dashes.')
    requireThat(saltFormat.test(clean(b.salt)) && proofFormat.test(clean(b.proof)))
    const verifier=await seal(secret,await passwordData(b.proof,b.salt))
    // The address is a login identifier only. Never use it to authorize recovery.
    const mobile=await encodePhone(b.mobile??'',id,secret,requireThat)
    const created=await run('INSERT OR IGNORE INTO users(id,username,email,display_name,salt,verifier,created,mobile) VALUES(?,?,?,?,?,?,?,?)',id,username,email,name,b.salt,verifier,now,mobile)
    requireThat(changes(created),conflict,409)
    ctx.waitUntil(sweep())
    return login({id,role:'member',revision:0})
  }
  const u = await current()
  requireThat(u,denied,401)
  if (method==='POST pulse') { await touch(u); return json() }
  if (['POST mobile','POST tickets','POST ticket-new','POST ticket-view','POST ticket-reply','POST ticket-state'].includes(method)){
    return support({method,b,u,secret,now,stmt,one,run,batch,limit,json,requireThat})
  }
  if (method==='POST profile') {
    await limit(['profile',u.id,20,60])
    const mobile=Object.hasOwn(b,'mobile')?await encodePhone(b.mobile,u.id,secret,requireThat):u.mobile
    const username = clean(b.username)||u.username, display=clean(b.display)
    requireThat(validName(display) && avatars.includes(b.avatar),'Choose a profile graphic and a display name between 2 and 80 characters.')
    const rename = username!==u.username, change = !!b.proof
    if (rename) requireThat(u.role==='member' && validUsername(username),'Choose a valid, unreserved username.')
    const edit = rename || change
    if (edit) {
      await limit(['edit',u.id,8,10*minute])
      requireThat(proofFormat.test(clean(b.current)) && await passwordValid(secret,u,b.current),'Current password is incorrect.')
    }
    if (change) requireThat(proofFormat.test(clean(b.proof)) && saltFormat.test(clean(b.salt)))
    const verifier = change ? await seal(secret,await passwordData(b.proof,b.salt)) : u.verifier
    const updated = await run('UPDATE OR IGNORE users SET display_name=?,avatar=?,username=?,mobile=?,salt=?,verifier=?,revision=revision+? WHERE id=? AND suspended=0 AND revision=? AND EXISTS(SELECT 1 FROM sessions WHERE token=? AND user_id=users.id AND revision=users.revision)',display,b.avatar,username,mobile,change?b.salt:u.salt,verifier,edit?1:0,u.id,u.revision,sid)
    requireThat(changes(updated),'Username unavailable or your session changed. Refresh and retry.',409)
    if (edit) {
      await run('DELETE FROM sessions WHERE user_id=? AND revision=?',u.id,u.revision)
      return login({...u,revision:u.revision+1})
    }
    return json()
  }
  requireThat(u.role==='admin','Administrator access required.',403)
  await touch(u)
  if (['POST factor-prepare','POST factor-enable','POST factor-disable'].includes(method)) {
    await limit(['factor',u.id,10,10*minute])
    const auth=await factor(u.id)
    if (method==='POST factor-enable') {
      requireThat(!auth,'Two-step sign-in is already enabled.',409)
      const pending=await confirmSetup(secret,sid,u.id,clean(b.ticket),clean(b.factor),now)
      requireThat(pending,'The code is incorrect or setup expired.')
      const result=await run('INSERT OR IGNORE INTO admin_factors(user_id,encrypted,recovery,last_step) SELECT id,?,?,? FROM users WHERE id=? AND revision=?',pending.encrypted,pending.recovery,pending.step,u.id,u.revision)
      requireThat(changes(result),'Settings have changed. Refresh first.',409)
    } else {
      requireThat(proofFormat.test(clean(b.current)) && await passwordValid(secret,u,b.current),'Current password is incorrect.')
      if (method==='POST factor-prepare') {
        requireThat(!auth,'Two-step sign-in is already enabled.',409)
        return json(await beginSetup(secret,sid,now))
      }
      requireThat(auth && await verifyFactor(secret,auth,clean(b.factor),now,run,true),'Use a fresh authenticator code or your recovery key.')
    }
    await batch(
      stmt('UPDATE users SET revision=revision+1 WHERE id=? AND revision=?',u.id,u.revision),
      stmt('UPDATE sessions SET revision=revision+1 WHERE user_id=? AND token=? AND revision=?',u.id,sid,u.revision),
      stmt('DELETE FROM sessions WHERE user_id=? AND token<>?',u.id,sid))
    return json()
  }
  if (method==='GET admin') {
    const page = Math.max(0,Math.min(100000,parseInt(url.searchParams.get('page'),10)||0))
    const online = url.searchParams.get('online')==='1'
    const active = 'EXISTS(SELECT 1 FROM sessions s WHERE s.user_id=u.id AND s.revision=u.revision AND s.expires>? AND s.seen>? AND u.suspended=0)'
    const [members,stats,history] = await batch(
      stmt('SELECT id,username,display_name,email,role,suspended,created,last_login,last_seen,mobile IS NOT NULL AS has_mobile,'+active+' AS online FROM users u '+(online?'WHERE online=1 ':'')+'ORDER BY online DESC,last_seen DESC,created DESC,id LIMIT 50 OFFSET ?',now,now-300,page*50),
      stmt('SELECT count(*) AS total,sum(suspended) AS suspended,sum('+active+') AS online FROM users u',now,now-300),
      stmt('SELECT id,title,body,sent,(SELECT count(*) FROM recipients r WHERE r.message=m.id) AS audience FROM messages m ORDER BY sent DESC,rowid DESC LIMIT 40'))
    return json({members:members.results,stats:stats.results[0],history:history.results})
  }
  if (method==='POST manage') {
    await limit(['manage',u.id,40,60])
    requireThat(saltFormat.test(clean(b.id)) && ['suspend','resume','logout'].includes(b.action))
    const [updated] = await batch(
      stmt("UPDATE users SET suspended=CASE WHEN ?='logout' THEN suspended ELSE ? END,revision=revision+1 WHERE id=? AND role='member'",b.action,b.action==='suspend'?1:0,b.id),
      stmt("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE id=? AND role='member')",b.id))
    requireThat(changes(updated),'Unknown member.',404)
    return json()
  }
  if (method==='POST send') {
    await limit(['broadcast',u.id,10,60])
    const title=clean(b.title), message=clean(b.message), id=token(16)
    requireThat(title && title.length<=120 && message && message.length<=2000,'Enter a subject and message.')
    const selected = b.all===true ? [] : [...new Set(Array.isArray(b.ids)?b.ids:[])]
    requireThat(b.all===true || (selected.length>0 && selected.length<=50 && selected.every(x=>typeof x==='string' && saltFormat.test(x))),'Choose at least one recipient.')
    const where = selected.length ? ' AND id IN ('+selected.map(()=>'?').join(',')+')' : ''
    const [,sent] = await batch(
      stmt('INSERT INTO messages(id,title,body,sent) VALUES (?,?,?,?)',id,title,message,now),
      stmt("INSERT INTO recipients(message,member) SELECT ?,id FROM users WHERE role='member' AND suspended=0"+where,id,...selected),
      stmt('DELETE FROM messages WHERE id=? AND NOT EXISTS(SELECT 1 FROM recipients WHERE message=?)',id,id))
    requireThat(changes(sent),'No active members matched.')
    return json({sent:changes(sent)})
  }
  if (method==='POST withdraw') {
    requireThat(saltFormat.test(clean(b.id)))
    await batch(stmt('DELETE FROM recipients WHERE message=?',b.id),stmt('DELETE FROM messages WHERE id=?',b.id))
    return json()
  }
  throw new Expected(404,'Not found.')
}

const paths = new Set(['/','/auth','/admin','/account','/portal','/support','/portfolio','/index.html'])
export default {
  async fetch(req,env,ctx) {
    try {
      const url = new URL(req.url)
      if (url.protocol!=='https:' && url.hostname!=='127.0.0.1' && url.hostname!=='localhost') {
        url.protocol = 'https:'
        return Response.redirect(url,308)
      }
      if(env.HOSTS)requireThat(env.HOSTS.split(',').includes(url.hostname),'Unknown site.',421)
      const path = url.pathname.replace(/\/$/,'') || '/'
      if (path.startsWith('/api/')) return await api(req,env,ctx,url)
      requireThat(['GET','HEAD'].includes(req.method),'Method not allowed.',405)
      const shortcuts = {'/wp-admin':'/admin/','/wp-login.php':'/auth/','/wp-admin/admin.php':'/admin/'}
      if (Object.hasOwn(shortcuts,path)) return Response.redirect(url.origin+shortcuts[path],302)
      if (path.startsWith('/contact/')) {
        const links = {'/contact/telegram':['https://t.me/',env.TELEGRAM],'/contact/instagram':['https://instagram.com/',env.INSTAGRAM],'/contact/whatsapp':['https://wa.me/',env.WHATSAPP]}
        const link = links[path]
        if (link?.[1]) return Response.redirect(link[0]+encodeURIComponent(link[1]),302)
        if (env.PUBLIC_SITE && Object.hasOwn(links,path)) return Response.redirect(env.PUBLIC_SITE+path,302)
        throw new Expected(404,'Unknown contact.')
      }
      if (['/admin','/portal','/account','/support'].includes(path)) {
        const raw=cookie(req,url.protocol==='https:'?'__Host-mrk-sid':'mrk-local-sid')
        const user=await activeUser(env,Math.floor(Date.now()/1000),raw?await digest(raw):null)
        const dest=!user?'/auth':path==='/admin' && user.role!=='admin'?'/portal':null
        if(dest) return new Response(null,{status:302,headers:{...privateHeaders,Location:url.origin+dest}})
      }
      const page = paths.has(path)
      if (page && url.pathname!==path) return Response.redirect(url.origin+path+url.search,302)
      if(!page && !/^\/(web|media|plugins\/mrk-portal\/assets)\/[a-zA-Z0-9._-]+\.(?:css|js|svg|jpg)$/.test(path)) {
        throw new Expected(404,'Not found.')
      }
      const asset = page ? '/index.html' : path
      const result = await env.ASSETS.fetch(new Request(url.origin+asset,{method:req.method}))
      const response = new Response(result.body,result)
      for (const [k,v] of Object.entries(protections)) response.headers.set(k,v)
      if (page && path!=='/auth') {
        response.headers.set('Content-Security-Policy',protections['Content-Security-Policy'].replace("script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com;", "script-src 'self'; frame-src 'none';"))
      }
      if (page) {
        response.headers.set('Cache-Control','private, no-store')
        if (path!=='/') response.headers.set('X-Robots-Tag','noindex, nofollow')
      }
      return response
    } catch (e) {
      if (!(e instanceof Expected)) console.error(JSON.stringify({event:'request_failed',error:e.name}))
      return Response.json({error:e instanceof Expected ? e.message : 'Service unavailable. Try again shortly.'},
        {status:e instanceof Expected?e.status:500,headers:privateHeaders})
    }
  }
}
