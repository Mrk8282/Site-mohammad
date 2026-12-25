import {token,seal,passwordData} from './security.mjs'
import {pbkdf2Sync} from 'node:crypto'

export async function makeOwner(password,pepper) {
  if(!password || password.length<12 || password.length>128) throw Error('Use 12 to 128 characters.')
  const salt=token(16)
  const proof=pbkdf2Sync(password,'mrk-v1:'+salt,600000,32,'sha256').toString('hex')
  const verifier=await seal(pepper,await passwordData(proof,salt))
  return {
    sql:"INSERT INTO users (id,username,display_name,avatar,role,salt,verifier,created) VALUES (?,'mohammad','Mohammadreza Khaki','crown','admin',?,?,?)",
    params:[token(16),salt,verifier,Math.floor(Date.now()/1000)]
  }
}
