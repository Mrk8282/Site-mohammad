(() => {
  'use strict'
function bubble(unread) {
  const button=document.createElement('a')
  button.href='/support'
  button.id='support-bubble'
  button.setAttribute('aria-label',unread?`Support, ${unread} unread tickets`:'Support')
  button.innerHTML=`<span class="orb-motion"><span class="water-orb" aria-hidden="true">
    <svg viewBox="0 0 32 32" width="31" height="31" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 18v-3a11 11 0 0 1 22 0v5c0 5-3 7-8 7"/><path d="M5 14h2a3 3 0 0 1 3 3v4a2 2 0 0 1-2 2H7a3 3 0 0 1-3-3v-4a2 2 0 0 1 1-2ZM27 14h-2a3 3 0 0 0-3 3v4a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2v-5a2 2 0 0 0-1-2Z"/><rect x="14" y="25.3" width="6" height="3.5" rx="1.75" fill="currentColor" stroke="none"/></svg>
    </span>${unread?`<b>${Number(unread)}</b>`:''}</span><span class="orb-label">Support</span>`
  document.body.append(button)
  let busy=false
  button.addEventListener('click',e=>{
    if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0)return
    e.preventDefault()
    if(busy)return
    busy=true
    const orb=button.querySelector('.water-orb')
    const rect=orb.getBoundingClientRect()
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
    const x=rect.left+rect.width/2,y=rect.top+rect.height/2
    const w=innerWidth,h=innerHeight,r=rect.width/2
    const distance=Math.hypot(Math.max(x,w-x),Math.max(y,h-y))
    const dpr=Math.min(devicePixelRatio||1,1.7)
    canvas.id='support-splash';canvas.setAttribute('aria-hidden','true')
    canvas.width=w*dpr;canvas.height=h*dpr
    document.body.append(canvas)
    button.classList.add('bursting')
    button.setAttribute('aria-busy','true')
    const start=performance.now()
    const navigate=()=>location.assign('/support')
    setTimeout(navigate,2000)
    if(!ctx||reduced||!orb.animate){canvas.classList.add('quiet');return}
    ctx.scale(dpr,dpr)
    // Compress the bubble and pull the membrane taut just before rupture.
    orb.animate([{transform:'scale(1)'},{transform:'scale(1.18,.74)',offset:.42},{transform:'scale(.88,1.11)',offset:.65},
      {transform:'scale(1.29,1.22)',opacity:1,offset:.93},{transform:'scale(1.34)',opacity:0}],{duration:280,easing:'ease-in-out',fill:'forwards'})
    const tau=Math.PI*2
    const drops=Array.from({length:64},(_,i)=>{
      const angle=tau*(i+Math.random()*.62)/64
      const speed=(.14+Math.random()**1.25*.78)*Math.min(1,w/480+.29)
      return {dx:Math.cos(angle),dy:Math.sin(angle),speed,radius:1.1+Math.random()**2*6,delay:Math.random()*65,drag:.001+Math.random()*.0015}
    })
    function draw(now){
      const elapsed=now-start
      if(elapsed<249){requestAnimationFrame(draw);return}
      const t=elapsed-249
      ctx.clearRect(0,0,w,h)
      // Let the red wave travel out from the exact position of the moving orb.
      const k=Math.min(1,Math.max(0,(t-120)/955))
      if(k>0) {
        const radius=(distance+85)*(1-(1-k)**2)
        const wash=ctx.createRadialGradient(x,y,0,x,y,Math.max(1,radius))
        wash.addColorStop(0,'#61091b');wash.addColorStop(.64,'#ac102a')
        wash.addColorStop(.91,'#b61732');wash.addColorStop(.975,'#e44654');wash.addColorStop(1,'#da264500')
        ctx.globalAlpha=Math.min(1,k*3.2)
        ctx.fillStyle=wash;ctx.fillRect(0,0,w,h);ctx.globalAlpha=1
      }
      // Three thin, progressively slower crests of the broken film.
      for(let i=0;i<3;i++) {
        const phase=(t-76*i)/790
        if(phase<0||phase>=1)continue
        const reach=r*1.25+(220-i*35)*(1-(1-phase)**3)
        ctx.beginPath()
        for(let j=0;j<=96;j++){
          const a=tau*j/96
          const length=reach+Math.sin(7*a+phase*6)*phase*6+Math.cos(5*a-phase*3)*phase*5
          const px=x+Math.cos(a)*length,py=y+Math.sin(a)*length
          if(j)ctx.lineTo(px,py);else ctx.moveTo(px,py)
        }
        ctx.lineWidth=1+3*(1-phase)
        ctx.strokeStyle=`rgba(255,215,198,${.74*(1-phase)**2})`
        ctx.stroke()
      }
      // Detached drops slow in air, fall, then disappear into the red field.
      for(const drop of drops){
        const age=t-drop.delay
        if(age<0||age>1180)continue
        const v=drop.speed*Math.exp(-age*drop.drag)
        const reach=r*1.19+(drop.speed-v)/drop.drag
        const px=x+drop.dx*reach,py=y+drop.dy*reach+.00044*age*age
        const size=drop.radius*(1-age/1400)
        if(px<-20||px>w+20||py>h+20)continue
        ctx.save();ctx.translate(px,py);ctx.rotate(Math.atan2(drop.dy*v+.00088*age,drop.dx*v))
        ctx.scale(1+v*1.8,1);ctx.globalAlpha=Math.min(1,(1180-age)/540)
        const shine=ctx.createRadialGradient(-size*.3,-size*.47,0,0,0,size)
        shine.addColorStop(0,'#fff6dd');shine.addColorStop(.27,'#ed94a8');shine.addColorStop(.68,'#55132a99');shine.addColorStop(1,'#ffb0ac')
        ctx.fillStyle=shine;ctx.beginPath();ctx.arc(0,0,size,0,tau);ctx.fill();ctx.restore()
      }
      if(t<1210)requestAnimationFrame(draw)
    }
    requestAnimationFrame(draw)
  })
}

function tickets({api,esc,time,desk=false}) {
  const box=document.querySelector('#tickets')
  const txt=(en,fa)=>desk?fa:en
  const fmt=t=>desk?time(t):new Date(t*1000).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'})
  const status=s=>({open:txt('Open','باز'),answered:txt('Answered','پاسخ داده شده'),closed:txt('Closed','بسته')})[s]
  const chapter=desk?'صندوق پشتیبانی':'My tickets'
  const refreshIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="17" height="17" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6v5h-5M4 18v-5h5"/><path d="M20 11a8 8 0 0 0-14-4M4 13a8 8 0 0 0 14 4"/></svg>'
  box.innerHTML=`<div class="support-tools"><h2>${chapter} <span id="ticket-count"></span></h2>
    <div><button id="support-refresh" type="button" aria-label="${txt('Refresh tickets','به‌روزرسانی تیکت‌ها')}">${refreshIcon}</button>
    ${desk?'':'<button id="write-ticket" type="button">＋ New ticket</button>'}</div></div>
    <div class="ticket-feedback" role="status" hidden tabindex="-1"></div>
    <div class="support-workspace">
      <div class="ticket-nav"><div id="ticket-list"></div>
        <div class="case-paging" hidden><button type="button" id="older-page">${txt('Previous','قبلی')}</button><span></span><button type="button" id="newer-page">${txt('Next','بعدی')}</button></div>
      </div>
      <section id="ticket-reader" tabindex="-1" aria-live="polite"></section>
    </div>`
  const $=s=>box.querySelector(s)
  const reader=$('#ticket-reader'), info=$('.ticket-feedback')
  let selected='',page=0,sequence=0,openSequence=0
  function report(message,error=false){
    info.hidden=!message
    info.classList.toggle('bad',error)
    info.textContent=message
    if(error)info.focus()
  }
  async function action(btn,fn) {
    if(btn.disabled)return
    btn.disabled=true
    report('')
    try{await fn()}catch(err){report(err.message,true)}finally{btn.disabled=false}
  }
  const offline=err=>report(err.message,true)
  const stateTag=t=>`<span class="case-status ${t.state}">${status(t.state)}</span>`
  function focusReader(){
    reader.focus({preventScroll:true})
    if(innerWidth<760 || reader.getBoundingClientRect().top<0) reader.scrollIntoView({block:'start'})
  }
  async function list(){
    const seq=++sequence
    const r=await api('tickets',{desk,page})
    if(sequence!==seq)return
    if(!r.items.length && page>0){page--;return list()}
    $('#ticket-count').textContent=r.unread?txt(`${r.unread} new`,`${r.unread} خوانده‌نشده`):String(r.total)
    $('#ticket-list').innerHTML=r.items.map(t=>`<button type="button" class="case-link" data-ticket="${t.id}" aria-current="${t.id===selected}" aria-label="${esc(t.subject)}">
      <span>${stateTag(t)}${t.unread?`<i>${txt('New','جدید')}</i>`:''}</span>
      <strong dir="auto">${esc(t.subject)}</strong>
      ${desk?`<bdi dir="ltr">@${esc(t.username)}</bdi>`:''}
      <small>${esc(fmt(t.updated))}</small></button>`).join('')||`<p class="empty-case">${txt('Your conversations with the studio will appear here.','هنوز تیکتی دریافت نشده است.')}</p>`
    const pages=Math.max(1,Math.ceil(r.total/r.size))
    $('.case-paging').hidden=pages===1
    $('.case-paging span').textContent=`${page+1} / ${pages}`
    $('#older-page').disabled=page===0
    $('#newer-page').disabled=page+1>=pages
  }
  const messageField=label=>`<label class="case-field">${label}
    <textarea name="message" rows="${selected?4:7}" required maxlength="3000" dir="auto" placeholder="${txt('Write your message here…','پیام خود را بنویسید…')}"></textarea></label>
    <div class="case-caption"><span>${txt('Do not include passwords or sensitive information.','رمز یا اطلاعات حساس را در پیام ننویسید.')}</span><output dir="ltr">0 / 3000</output></div>`
  function bindMessage(send) {
    const form=$('#case-form')
    form.elements.message.addEventListener('input',()=>{form.querySelector('output').textContent=form.elements.message.value.length+' / 3000'})
    form.onsubmit=e=>{
      e.preventDefault()
      const data=Object.fromEntries(new FormData(form))
      action(form.querySelector('button[type=submit]'),async()=>{
        if(!data.message.trim() || ('subject' in data&&!data.subject.trim())) throw Error(txt('Please complete each field.','پیام نمی‌تواند خالی باشد.'))
        await send(data)
      })
    }
  }
  function compose() {
    selected=''
    openSequence++
    reader.innerHTML=`<div class="case-heading"><h2>Send a ticket</h2></div>
      <p class="case-help">Your conversation is private. Come back here to read replies from the studio.</p>
      <form method="post" id="case-form"><label class="case-field">Subject
        <input type="text" name="subject" required maxlength="110" dir="auto" placeholder="How can we help?"></label>
        ${messageField('Message')}
        <button type="submit" class="primary">Send ticket <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19 19 5M6 5h13v13"/></svg></button>
      </form>`
    bindMessage(async d=>{
      const r=await api('ticket-new',d)
      page=0
      await view(r.id)
      report('Ticket sent. You can follow the conversation here.')
    })
  }
  function posts(items){
    return items.map(m=>`<article class="ticket-post ${Boolean(m.staff)===desk?'mine':''}">
      <header><strong>${m.staff?txt('Studio support','پشتیبانی'):txt('You','کاربر')}</strong><time>${esc(fmt(m.sent))}</time></header>
      <p dir="auto">${esc(m.body)}</p></article>`).join('')
  }
  async function view(id,focus=true){
    const seq=++openSequence
    const t=await api('ticket-view',{id,desk})
    if(seq!==openSequence)return
    selected=id
    const closed=t.state==='closed'
    reader.innerHTML=`<div class="case-heading"><h2 dir="auto">${esc(t.subject)}</h2>${stateTag(t)}</div>
      <div class="case-byline"><span><bdi dir="ltr">@${esc(t.username)}</bdi> · ${esc(fmt(t.created))}</span>
      ${desk?`<button id="toggle-case" type="button">${closed?'بازگشایی تیکت':'بستن تیکت'}</button>`:''}</div>
      <button id="earlier-posts" type="button" ${t.more?'':'hidden'}>${txt('Load earlier replies','پیام‌های قبلی')}</button>
      <div class="ticket-thread">${posts(t.messages)}</div>
      ${closed?`<p class="case-help">${txt('This ticket is closed. You can open a new ticket if you still need help.','این تیکت بسته شده است.')}</p>`:
       `<form method="post" id="case-form">${messageField(txt('Reply','پاسخ به کاربر'))}
        <button type="submit" class="primary">${txt('Send reply','ارسال پاسخ')}</button></form>`}`
    const thread=$('.ticket-thread')
    thread.scrollTop=thread.scrollHeight
    let before=t.messages[0]?.id
    $('#earlier-posts').onclick=e=>action(e.currentTarget,async()=>{
      const r=await api('ticket-view',{id,desk,before})
      if(seq!==openSequence)return
      const old=thread.scrollHeight
      thread.insertAdjacentHTML('afterbegin',posts(r.messages))
      thread.scrollTop=thread.scrollHeight-old
      before=r.messages[0]?.id
      $('#earlier-posts').hidden=!r.more
    })
    if(desk)$('#toggle-case').onclick=e=>action(e.currentTarget,async()=>{
      await api('ticket-state',{desk,id,state:closed?'open':'closed'})
      await view(id,false)
    })
    if(!closed)bindMessage(async d=>{
      await api('ticket-reply',{id,desk,message:d.message})
      if(selected===id)await view(id,false)
      report(txt('Reply sent.','پاسخ ارسال شد.'))
    })
    if(focus)focusReader()
    await list()
  }
  function canLeave(){
    return !$('#case-form textarea')?.value.trim() && !$('#case-form input')?.value.trim() ||
      confirm(txt('Discard your unsent draft?','پیش‌نویس ارسال‌نشده کنار گذاشته شود؟'))
  }
  $('#ticket-list').onclick=e=>{
    const btn=e.target.closest('[data-ticket]')
    if(btn&&canLeave())action(btn,()=>view(btn.dataset.ticket))
  }
  $('#support-refresh').onclick=()=> {
    if(selected&&canLeave())view(selected,false).catch(offline)
    else list().catch(offline)
  }
  $('#older-page').onclick=()=>{page=Math.max(0,page-1);list().catch(offline)}
  $('#newer-page').onclick=()=>{page++;list().catch(offline)}
  if(!desk){
    $('#write-ticket').onclick=()=>{if(canLeave()){report('');compose();focusReader();list().catch(offline)}}
    compose()
  } else reader.innerHTML='<p class="empty-case">برای مشاهدهٔ پیام‌ها و پاسخ دادن، یک تیکت را باز کنید.</p>'
  list().catch(offline)
  setInterval(()=>{if(!document.hidden&&!$('#ticket-list').contains(document.activeElement))list().catch(offline)},45000)
}
  window.StudioSupport=Object.freeze({bubble,tickets})
})()
