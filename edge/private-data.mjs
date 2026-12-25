const enc = new TextEncoder()
const bin = s => Uint8Array.from(atob(s),x=>x.charCodeAt(0))
const b64 = a => btoa(String.fromCharCode(...new Uint8Array(a)))

async function key(secret,scope) {
  const root=await crypto.subtle.importKey('raw',enc.encode(secret),'HKDF',false,['deriveKey'])
  return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:enc.encode('portfolio-admin-v1'),info:enc.encode(scope.startsWith('mobile:')?'contact':scope.startsWith('ticket:')?'support':'authenticator')},
    root,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
export async function protect(secret,scope,payload) {
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(scope)},await key(secret,scope),enc.encode(JSON.stringify(payload)))
  return b64(iv)+'.'+b64(ciphertext)
}
export async function open(secret,scope,value) {
  const [iv,body]=value.split('.')
  const decoded=await crypto.subtle.decrypt({name:'AES-GCM',iv:bin(iv),additionalData:enc.encode(scope)},await key(secret,scope),bin(body))
  return JSON.parse(new TextDecoder().decode(decoded))
}
