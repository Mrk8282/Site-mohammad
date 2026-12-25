import {token, saltFormat} from './security.mjs'
import {protect,open} from './private-data.mjs'

// A mobile number is optional contact information, never a login or recovery factor.
export function mobileValue(value) {
  if(typeof value!=='string' || value.length>35)return null
  let number=value.trim().replace(/[۰-۹٠-٩]/g,d=>String(d.charCodeAt(0)&15)).replace(/[ ()-]/g,'')
  if(!number)return ''
  if(/^09\d{9}$/.test(number))number='+98'+number.slice(1)
  if(/^989\d{9}$/.test(number))number='+'+number
  if(number.startsWith('00'))number='+'+number.slice(2)
  if(number.startsWith('+98'))return /^\+989\d{9}$/.test(number)?number:null
  return /^\+[1-9]\d{7,14}$/.test(number)?number:null
}
export async function encodePhone(value,id,secret,requireThat) {
  const number=mobileValue(value)
  requireThat(number!==null,'Enter an Iranian mobile number starting with 09 or an international number with + and a country code.')
  return number?protect(secret,'mobile:'+id,number):null
}
const cleanText=v=>typeof v==='string'?v.replace(/\r\n?/g,'\n').trim():''
const valid=(value,max)=>value.length>0 && value.length<=max && !/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(value)
const size=12, depth=20
export async function support({method,b,u,secret,now,stmt,one,run,batch,limit,json,requireThat}) {
  const desk=b.desk===true
  const admin=u.role==='admin'
  requireThat(!desk||admin,'Administrator access required.',403)
  if(method==='POST mobile'){
    const id=desk?b.id:u.id
    requireThat(saltFormat.test(id) && typeof id==='string')
    if(desk) await limit(['contact',u.id,40,60])
    const person=await one('SELECT mobile FROM users WHERE id=?',id)
    requireThat(person,'Account not found.',404)
    return json({mobile:person.mobile?await open(secret,'mobile:'+id,person.mobile):''})
  }
  if(method==='POST tickets'){
    const page=Number.isSafeInteger(b.page) && b.page>=0 && b.page<100000?b.page:0
    const condition=desk?'':' WHERE t.owner=?'
    const args=desk?[]:[u.id]
    const flag=desk?'unread_admin':'unread_owner'
    const [tickets,stats]=await batch(
      stmt('SELECT t.id,t.subject,t.state,t.created,t.updated,t.'+flag+' AS unread,x.username FROM tickets t JOIN users x ON x.id=t.owner'+condition+' ORDER BY t.updated DESC,t.rowid DESC LIMIT ? OFFSET ?',...args,size,page*size),
      stmt('SELECT COUNT(*) AS total,COALESCE(SUM('+flag+'),0) AS unread FROM tickets t'+condition,...args))
    const items=await Promise.all(tickets.results.map(async t=>({...t,subject:await open(secret,'ticket:'+t.id+':title',t.subject)})))
    return json({...stats.results[0],items,page,size})
  }
  const msg=cleanText(b.message)
  if(method==='POST ticket-new'){
    requireThat(!desk,'Use the member form.')
    const subject=cleanText(b.subject)
    requireThat(valid(subject,110)&&!subject.includes('\n')&&valid(msg,3000),'Enter a subject (up to 110 characters) and a message (up to 3,000).')
    await limit(['new-ticket',u.id,5,600],['tickets-day',u.id,20,86400])
    const id=token(16), scope='ticket:'+id
    const [title,body]=await Promise.all([protect(secret,scope+':title',subject),protect(secret,scope+':member',msg)])
    await batch(
      stmt('INSERT INTO tickets(id,owner,subject,created,updated) VALUES(?,?,?,?,?)',id,u.id,title,now,now),
      stmt('INSERT INTO ticket_posts(ticket,staff,body,sent) VALUES(?,0,?,?)',id,body,now))
    return json({id})
  }
  const id=b.id
  requireThat(typeof id==='string' && saltFormat.test(id),'Ticket not found.',404)
  const ticket=await one('SELECT t.id,t.subject,t.state,t.created,t.updated,x.username FROM tickets t JOIN users x ON x.id=t.owner WHERE t.id=? AND (t.owner=? OR ?=1)',id,u.id,desk?1:0)
  requireThat(ticket,'Ticket not found.',404)
  const scope='ticket:'+id
  if(method==='POST ticket-view'){
    const before=Number.isSafeInteger(b.before)&&b.before>0?b.before:Number.MAX_SAFE_INTEGER
    const rows=(await stmt('SELECT id,staff,body,sent FROM ticket_posts WHERE ticket=? AND id<? ORDER BY id DESC LIMIT ?',id,before,depth+1).all()).results
    // A reply arriving between the read and acknowledgement stays unread.
    if(!b.before && rows.length) {
      const field=desk?'unread_admin':'unread_owner'
      await run('UPDATE tickets SET '+field+'=0 WHERE id=? AND '+field+'=1 AND ?=(SELECT MAX(id) FROM ticket_posts WHERE ticket=?) AND state=?',id,rows[0].id,id,ticket.state)
    }
    const messages=await Promise.all(rows.slice(0,depth).reverse().map(async row=>({...row,body:await open(secret,scope+(row.staff?':staff':':member'),row.body)})))
    return json({...ticket,subject:await open(secret,scope+':title',ticket.subject),messages,more:rows.length>depth})
  }
  if(method==='POST ticket-state'){
    requireThat(admin && desk,'Administrator access required.',403)
    requireThat(['open','closed'].includes(b.state))
    await limit(['ticket-state',u.id,60,60])
    await run('UPDATE tickets SET state=?,updated=?,unread_admin=0,unread_owner=1 WHERE id=?',b.state,now,id)
    return json()
  }
  if(method==='POST ticket-reply'){
    requireThat(valid(msg,3000),'Enter a message of up to 3,000 characters.')
    requireThat(ticket.state!=='closed','This ticket is closed.',409)
    await limit(['ticket-reply',u.id,desk?60:12,60],['replies-day',u.id,desk?1000:100,86400])
    const body=await protect(secret,scope+(desk?':staff':':member'),msg)
    const [insert]=await batch(
      stmt("INSERT INTO ticket_posts(ticket,staff,body,sent) SELECT id,?,?,? FROM tickets WHERE id=? AND state!='closed' AND (owner=? OR ?=1)",desk?1:0,body,now,id,u.id,desk?1:0),
      stmt("UPDATE tickets SET state=?,unread_admin=?,unread_owner=?,updated=? WHERE id=? AND state!='closed' AND (owner=? OR ?=1)",desk?'answered':'open',desk?0:1,desk?1:0,now,id,u.id,desk?1:0))
    requireThat(insert.meta.changes>0,'This ticket is closed.',409)
    return json()
  }
  requireThat(false,'Not found.',404)
}
