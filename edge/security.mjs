const enc = new TextEncoder()
const hex = data => Array.from(new Uint8Array(data), b => b.toString(16).padStart(2, '0')).join('')
const bytes = s => Uint8Array.from(s.match(/../g), pair => parseInt(pair,16))
export const token = (size = 32) => hex(crypto.getRandomValues(new Uint8Array(size)))
export const digest = async text => hex(await crypto.subtle.digest('SHA-256', enc.encode(text)))
export const proofFormat = /^[0-9a-f]{64}$/
export const saltFormat = /^[0-9a-f]{32}$/
function key(secret) {
  if (!secret || secret.length < 40) throw new Error('Missing secret')
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign','verify'])
}
export async function seal(secret, data) {
  return hex(await crypto.subtle.sign('HMAC', await key(secret), enc.encode(data)))
}
export async function check(secret, data, expected) {
  if (!proofFormat.test(expected)) return false
  return crypto.subtle.verify('HMAC', await key(secret), bytes(expected), enc.encode(data))
}
// The browser first stretches the password with a per-password random salt and
// 600,000 PBKDF2-SHA256 rounds. Its output is a credential: TLS only, never log it.
// Apply a second independent work factor and a server-only HMAC before storage.
export async function passwordData(proof,salt) {
  if (!proofFormat.test(proof) || !saltFormat.test(salt)) throw new Error('Invalid inputs')
  const k = await crypto.subtle.importKey('raw',bytes(proof),'PBKDF2',false,['deriveBits'])
  const result = await crypto.subtle.deriveBits({
    name:'PBKDF2', hash:'SHA-256', salt:enc.encode('mrk-server-v1:'+salt), iterations:10000
  },k,256)
  return 'password:v1:'+salt+':'+hex(result)
}
export async function passwordValid(secret, user, proof) {
  const data = await passwordData(proof,user?.salt || '0'.repeat(32))
  return check(secret,data,user?.verifier || '0'.repeat(64))
}
