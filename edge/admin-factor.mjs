// OTPAuth 9.6.0 (MIT), distributed ESM build. See otpauth-LICENSE.md.
import {Secret,TOTP} from './otpauth.mjs'
import {token,seal,check} from './security.mjs'
const enc = new TextEncoder()
const bin = s => Uint8Array.from(atob(s),x=>x.charCodeAt(0))
const b64 = a => btoa(String.fromCharCode(...new Uint8Array(a)))

async function key(secret) {
  const root=await crypto.subtle.importKey('raw',enc.encode(secret),'HKDF',false,['deriveKey'])
  return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:enc.encode('portfolio-admin-v1'),info:enc.encode('authenticator')},
    root,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
async function protect(secret,scope,payload) {
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(scope)},await key(secret),enc.encode(JSON.stringify(payload)))
  return b64(iv)+'.'+b64(ciphertext)
}
async function open(secret,scope,value) {
  const [iv,body]=value.split('.')
  const decoded=await crypto.subtle.decrypt({name:'AES-GCM',iv:bin(iv),additionalData:enc.encode(scope)},await key(secret),bin(body))
  return JSON.parse(new TextDecoder().decode(decoded))
}
function timeStep(seed,code,now) {
  if(!/^[0-9]{6}$/.test(code))return null
  const factor=new TOTP({secret:Secret.fromBase32(seed),period:30,algorithm:'SHA1',digits:6})
  const delta=factor.validate({token:code,window:1,timestamp:now*1000})
  return delta===null?null:Math.floor(now/30)+delta
}
export async function beginSetup(secret,session,now) {
  const seed=new Secret({size:20}).base32, backup=token(16)
  const recovery=await seal(secret,'recovery:'+backup)
  const ticket=await protect(secret,'setup:'+session,{seed,recovery,until:now+600})
  return {seed,backup,ticket}
}
export async function confirmSetup(secret,session,id,ticket,code,now) {
  let data
  try { data=await open(secret,'setup:'+session,ticket) } catch { return null }
  if(now>=data.until)return null
  const step=timeStep(data.seed,code,now)
  if(step===null)return null
  return {step,recovery:data.recovery,encrypted:await protect(secret,'auth:'+id,data.seed)}
}
export async function verifyFactor(secret,row,code,now,run,disable=false) {
  const backup=/^[0-9a-f]{32}$/i.test(code) && await check(secret,'recovery:'+code.toLowerCase(),row.recovery)
  const step=backup ? null : timeStep(await open(secret,'auth:'+row.user_id,row.encrypted),code,now)
  if(!backup && (step===null || step<=row.last_step))return false
  // Only the first successful use of this time step or recovery key can win.
  const result=disable || backup ?
    await run('DELETE FROM admin_factors WHERE user_id=? AND encrypted=? AND last_step=?',row.user_id,row.encrypted,row.last_step):
    await run('UPDATE admin_factors SET last_step=? WHERE user_id=? AND encrypted=? AND last_step<?',step,row.user_id,row.encrypted,step)
  return result.meta.changes===1
}
