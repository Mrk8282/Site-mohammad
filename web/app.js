(() => {

  'use strict'
  const $ = (s, root=document) => root.querySelector(s)
  const $$ = (s, root=document) => Array.from(root.querySelectorAll(s))
  const path = location.pathname.replace(/\/$/,'') || '/'
  const root = $('#full-site-wrapper'), screen = $('#screen')
  const query = new URLSearchParams(location.search)
  const hosted = ['/', '/index.html','/portfolio','/auth','/admin','/portal','/account','/support'].includes(path) && !location.hostname.endsWith('.github.io') && location.protocol!=='file:'
  if (!hosted) return
  $$('[data-auth]').forEach(a=>a.href='/auth'+(a.dataset.auth==='signup'?'?view=signup':''))
  $$('a[href*="/contact/"]').forEach(a=>a.href=new URL(a.href).pathname)
  if (['/admin','/auth','/account','/support'].includes(path)) {
    root.remove()
    screen.hidden=false
    screen.innerHTML='<main class="auth-box-root"><p role="status">Opening your account…</p></main>'
  }
  if(path==='/portal') document.body.classList.add('logged-in')
  const esc = text => String(text??'').replace(/[<>"'&]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
  const icon = key => $(`[data-icon="${key}"]`,$('#symbols').content)?.innerHTML || ''
  const time = stamp => stamp ? new Date(stamp*1000).toLocaleString('fa-IR',{dateStyle:'short',timeStyle:'short'}) : '—'
  const hex = data => Array.from(new Uint8Array(data),b=>b.toString(16).padStart(2,'0')).join('')
  const newSalt = () => hex(crypto.getRandomValues(new Uint8Array(16)))
  async function proof(password,salt) {
    if (!window.isSecureContext || !crypto.subtle) throw Error('Open the secure HTTPS site to sign in.')
    const enc=new TextEncoder()
    const key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits'])
    return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode('mrk-v1:'+salt),iterations:600000},key,256))
  }
  async function api(endpoint,body) {
    const response=await fetch('/api/'+endpoint,{credentials:'same-origin',cache:'no-store',
      ...(body?{method:'POST',headers:{'Content-Type':'application/json','X-MRK':'1'},body:JSON.stringify(body)}:{})})
    const data=await response.json().catch(()=>({error:'Connection interrupted. Please try again.'}))
    if(response.status===401 && path!=='/auth' && endpoint!=='login') location.replace('/auth')
    if(!response.ok || data.error) throw Object.assign(Error(data.error||'Please try again.'),{status:response.status})
    return data
  }
  const go = href => location.replace(href)
  const showError = (err, base=screen) => {
    const box=$('[role=alert]',base)
    if (!box) return
    box.textContent=err.message
    box.hidden=false
    box.focus()
  }
  const alertBox='<div class="mrk-message error" role="alert" hidden tabindex="-1"></div>'
  const field = (name,label,type='text',autocomplete='off',placeholder='',attrs='',value='') => {
    const secret=type==='password'
    return `<div class="form-row field-item"><label for="field-${name}">${label}</label>
    <div class="input-wrap${secret?' has-password':''}">${icon(secret?'password':type==='email'?'email':type==='tel'?'phone':'user')}
    <input id="field-${name}" name="${name}" type="${type}" autocomplete="${autocomplete}" placeholder="${esc(placeholder)}" value="${esc(value)}" ${attrs}>
    ${secret?`<button type="button" class="mrk-reveal" data-show="field-${name}" aria-label="Show ${label}" aria-pressed="false">Show</button>`:''}</div></div>`
  }
  const passFields = (required=true) => field('password',required?'Password':'New Password (optional)','password','new-password','12–128 characters',`${required?'required':''} minlength="12" maxlength="128"`)
    +field('confirm','Confirm Password','password','new-password','Repeat your password',`${required?'required':''} maxlength="128"`)
  const usernameField = name => field('username','Username','text','username','Choose a unique username','required minlength="3" maxlength="60" autocapitalize="none" spellcheck="false"',name)
  function checkPasswords(d){
    if(d.password!==d.confirm) throw Error('The two passwords do not match.')
    if(d.password && (d.password.length<12 || d.password.length>128)) throw Error('Use 12 to 128 characters.')
  }
  function submit(form,handler) {
    form.addEventListener('submit',async e=>{
      e.preventDefault()
      const btn=$('button[type=submit]',form)
      if(btn.disabled) return
      const label=btn.textContent
      const error=$('[role=alert]',screen)
      if(error) error.hidden=true
      btn.disabled=true
      btn.textContent=btn.dataset.busy||'Please wait…'
      try { await handler(Object.fromEntries(new FormData(form))) }
      catch(err) { showError(err) }
      finally { btn.disabled=false; btn.textContent=label }
    })
  }
  window.addEventListener('pageshow',e=>{ if(e.persisted) location.reload() })
  document.addEventListener('click',async e=>{
    const button=e.target.closest('button')
    if(!button) return
    if(button.matches('[data-logout]')){
      button.disabled=true
      try { await api('logout',{}); go('/') }
      catch { button.textContent='Retry sign out'; button.disabled=false }
    }
    if(button.dataset.show) {
      const input=document.getElementById(button.dataset.show)
      const visible=input.type==='password'
      input.type=visible?'text':'password'
      button.textContent=visible?'Hide':'Show'
      button.setAttribute('aria-pressed',String(visible))
    }
  })
  let state

  const phoneField=value=>field('mobile','Mobile number (optional)','tel','tel','09… or +country code','maxlength="35" dir="ltr" inputmode="tel"',value)+
    '<p class="mrk-mobile-note">For contact with the studio only. Visible to you and the site manager.</p>'
  function auth(mode) {
    const signup=mode==='signup'
    const heading=signup?'Create your account':'Sign in to your account'
    const cta=signup?'Create Account':'Sign In'
    document.title=heading+' · Mohammadreza Khaki'
    const content=signup?
      field('display','Full Name','text','name','Your full name','required minlength="2" maxlength="80" dir="auto"')+
      field('email','Email address','email','email','you@example.com','required maxlength="254"')+
      phoneField('')+usernameField('')+'<p class="mrk-hint">3–60 letters, numbers, underscores, dots or dashes. Start with a letter or number.</p>'+passFields():
      field('login','Username or Email','text','username','Username or you@example.com','required maxlength="254" autocapitalize="none" spellcheck="false"')+
      field('password','Password','password','current-password','Your password','required maxlength="128"')+
      `<div class="mrk-login-options"><label><input type="checkbox" name="remember"> Remember me</label></div>`
    screen.innerHTML=`<main class="auth-box-root"><section class="auth-card">
      <a class="brand-badge" href="/"><span class="dot-indicator"></span><span class="brand-text">MOHAMMADREZA KHAKI</span></a>
      <h1 class="mrk-heading">${heading}</h1>
      <nav class="tab-control" aria-label="Account options"><a href="/auth" class="tab-pill ${signup?'':'active'}">Sign In</a><a href="/auth?view=signup" class="tab-pill ${signup?'active':''}">Sign Up</a></nav>
      ${alertBox}
      <form class="auth-panel-form active" method="post">${content}
      <div id="second" hidden></div><div id="bot-check" aria-live="polite"></div>
      <button class="mrk-submit" type="submit">${cta}</button></form>
      <nav class="footer-return"><a href="/">← Home</a><a href="/admin">Site management</a></nav>
    </section></main>`
    const slot=$('#bot-check'), btn=$('.mrk-submit')
    let widget,challenge='',required=!!(signup&&state.sitekey),loading=false
    function botError(){
      challenge=''
      slot.setAttribute('aria-label','Anti-bot check failed.')
      showError(Error('Could not complete the anti-bot check. Refresh this page or try a different network.'))
      return true
    }
    function renderBot(){
      if(!state.sitekey || loading) return
      loading=true
      const script=document.createElement('script')
      script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      script.async=true
      script.onerror=botError
      script.onload=()=>{
        widget=window.turnstile.render(slot,{
          sitekey:state.sitekey,action:signup?'signup':'login',
          theme:'dark',size:slot.parentElement.clientWidth<300?'compact':'flexible',
          callback:value=>{challenge=value;btn.disabled=false},
          'expired-callback':()=>{challenge='';window.turnstile.reset(widget)},
          'error-callback':botError
        })
      }
      document.head.append(script)
    }
    if(required)renderBot()
    submit($('form',screen),async d=>{
      if(required&&!challenge) throw Error('Complete the anti-bot check to continue.')
      if(signup)checkPasswords(d)
      try {
        if(!signup) {
          const {salt}=await api('salt',{login:d.login})
          const r=await api('login',{login:d.login,proof:await proof(d.password,salt),remember:!!d.remember,challenge,factor:d.factor?.trim().replace(/[۰-۹٠-٩]/g,v=>String(v.charCodeAt(0)&15))})

          if(r.second) {
            const box=$('#second')
            box.hidden=false
            box.innerHTML=field('factor','Authenticator code or recovery key','text','one-time-code','6 digits or your recovery key','required maxlength="32" spellcheck="false"')
            $('#field-factor').focus()
            if(widget!==undefined){challenge='';window.turnstile.reset(widget)}
            return
          }
          go(r.admin?'/admin':'/portal')
        } else {
          const salt=newSalt()
          await api('signup',{display:d.display,email:d.email,mobile:d.mobile,username:d.username,salt,proof:await proof(d.password,salt),challenge})
          go('/portal')
        }
      } catch(err){
        if(!signup && state.sitekey && (err.status===401 || err.status===403)){
          required=true
          renderBot()
        }
        if(widget!==undefined){challenge='';window.turnstile.reset(widget)}
        throw err
      }
    })
  }
  async function account(u){
    const contact=await api('mobile',{})
    document.title='Account settings · Mohammadreza Khaki'
    const choices=['spark','code','crown','design','bolt','shield'].map(key=>`<label class="icon-option" title="${key}"><input type="radio" name="avatar" value="${key}" aria-label="${key}" ${u.avatar===key?'checked':''}><span class="icon-tile">${icon(key)}</span></label>`).join('')
    screen.innerHTML=`<main id="user-mgmt-portal"><div class="mgmt-card">
      <div class="mgmt-header"><div class="avatar-stage"><div id="preview" class="avatar-preview-box">${icon(u.avatar)}</div><span class="online-indicator"></span></div>
        <h1 class="user-greeting" dir="auto">${esc(u.display)}</h1><p class="user-desc">Username <bdi>${esc(u.username)}</bdi></p>
        <div class="discount-pill">${u.admin?'ADMINISTRATOR':'★ 10% WELCOME DISCOUNT'}</div></div>
      ${alertBox}<form method="post" id="profile">
      <fieldset class="mrk-choices"><legend class="sec-label">Choose Profile Graphic</legend>
      <div class="icon-selector-wrapper"><div class="icon-selector-grid">${choices}</div></div></fieldset>
      ${field('display','Display Name','text','nickname','Your display name','required minlength="2" maxlength="80" dir="auto"',u.display)}
      ${phoneField(contact.mobile)}
      <details class="mrk-change"><summary>${u.admin?'Change password':'Change username or password'}</summary>
        ${u.admin?'':usernameField(u.username)}
        ${field('current','Current Password','password','current-password','Your current password','maxlength="128"')}
        ${passFields(false)}
        <p class="mrk-hint">Changing your sign-in details requires your current password and signs out other devices.</p>
      </details><button type="submit" class="mgmt-btn">Save Changes</button></form>
      <nav class="mgmt-links-footer"><a href="/portal" class="f-link">← Return to Portal</a>${u.admin?'<a href="/admin" class="f-link">Dashboard</a>':''}<button type="button" class="f-link logout" data-logout>Sign Out</button></nav>
    </div></main>`
    $$('.mrk-choices input').forEach(el=>el.addEventListener('change',()=>{
      $('#preview').replaceChildren($('svg',el.closest('label')).cloneNode(true))
      $('#preview').animate([{transform:'scale(1.13) rotate(5deg)'},{transform:'none'}],{duration:280})
    }))
    const details=$('.mrk-change')
    const sync=()=>$$('input',details).forEach(i=>{i.disabled=!details.open;if(i.disabled)i.value=i.defaultValue})
    details.addEventListener('toggle',sync)
    sync()
    submit($('#profile'),async d=>{
      checkPasswords(d)
      const data={display:d.display,username:d.username,avatar:d.avatar,mobile:d.mobile}
      if((d.username && d.username!==u.username)||d.password) {
        if(!d.current) throw Error('Enter your current password.')
        data.current=await proof(d.current,u.salt)
        if(d.password) {
          data.salt=newSalt()
          data.proof=await proof(d.password,data.salt)
        }
      }
      await api('profile',data)
      go('/portal?saved=1')
    })
  }
  function home(u) {
    if(!u) return
    const inbox=state.inbox
    const portal=path==='/portal'
    $('#account-slot').innerHTML=`${u.admin?'<a href="/admin" class="mrk-admin-link">Dashboard</a>':''}
      <a href="/account" class="mrk-profile-shortcut" aria-label="Account settings" title="Account settings"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.8"><path d="M3 6h6m4 0h8M3 12h11m4 0h5M3 18h3m4 0h11"/><circle cx="11" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="8" cy="18" r="2"/></svg></a>
      <div class="dynamic-island-capsule"><a href="${portal?'/account':'/portal'}" class="di-main-link"><span class="di-avatar-circle">${icon(u.avatar)}</span><bdi class="di-username">${esc(u.username)}</bdi>${u.admin?'':'<span class="di-badge-pulse">10% OFF</span>'}</a>
      <button type="button" data-logout class="di-logout-trigger" title="Sign out" aria-label="Sign out">${icon('leave')}</button></div>`
    if (!portal) return
    document.title='Your portal · Mohammadreza Khaki'
    const box=$('#welcome')
    box.hidden=false
    box.innerHTML=`${inbox.length?`<details class="mrk-inbox"><summary>Messages (${inbox.length})</summary><div>${inbox.map(m=>`<article dir="auto"><strong>${esc(m.title)}</strong><time>${esc(new Date(m.sent*1000).toLocaleString())}</time><p dir="auto">${esc(m.body)}</p></article>`).join('')}</div></details>`:''}
      <div class="portal-welcome-toast" role="status"><span class="toast-indicator"></span><span class="toast-message">${query.has('saved')?'Your settings have been saved.':'Welcome to your portal.'} ${u.admin?'':'Your 10% welcome discount is active.'}</span></div>
      <nav class="mrk-portal-nav"><a href="/account">Account settings</a> <a href="/">Home</a></nav>`
  }


  function dashboard() {
    document.title='مدیریت سایت | محمدرضا خاکی'
    screen.innerHTML=`<main id="console" dir="rtl" lang="fa">
      <header class="dash-head"><div><a class="brand-badge" href="/"><span class="dot-indicator"></span><span class="brand-text">MOHAMMADREZA KHAKI</span></a><h1>مدیریت سایت</h1></div>
        <nav><a href="/portal">صفحهٔ من</a><a href="/account">تنظیمات حساب</a><button type="button" data-logout>خروج</button></nav>
      </header>
      <div class="metrics" id="stats" aria-live="polite"></div>
      ${alertBox}<p class="mrk-message" role="status" id="notice" hidden></p>
      <details class="pane" id="two-step"></details>
      <section id="tickets" class="pane"></section>
      <section class="pane"><div class="toolbar"><h2>کاربران</h2><button id="refresh" type="button">به‌روزرسانی</button></div>
        <p>کاربر آنلاین در پنج دقیقهٔ اخیر صفحه‌ای فعال و نشست معتبر داشته است. فهرست هر ۴۵ ثانیه به‌روز می‌شود. ایمیل‌ها را کاربران وارد کرده‌اند و مالکیت آن‌ها تأیید نشده است.</p>
        <div class="toolbar"><label><input id="online" type="checkbox"> فقط آنلاین‌ها</label><span id="updated"></span></div>
        <div id="roster"></div>
        <div class="toolbar"><button id="prev">قبلی</button><span id="page"></span><button id="next">بعدی</button></div>
      </section>
      <div class="dash-grid">
        <section class="pane"><h2>پیام گروهی</h2><p>پیام در صندوق اعضا نمایش داده می‌شود.</p>
          <form id="compose" method="post">
            <label><input name="all" type="checkbox" checked> همهٔ اعضای مسدودنشده</label>
            <span id="selection"></span>
            <label>عنوان<input type="text" name="title" dir="auto" required maxlength="120"></label>
            <label>متن پیام<textarea name="message" rows="6" required maxlength="2000" dir="auto"></textarea></label>
            <button type="submit" class="primary" data-busy="در حال ارسال">ارسال به صندوق اعضا</button>
          </form>
        </section>
        <section class="pane"><h2>پیام‌های اخیر</h2><div id="history"></div></section>
      </div>
    </main>`

    window.StudioSupport.tickets({api,esc,time,desk:true})
    const area=$('#two-step')
    const on=state.protectedAdmin
    const codeField=`<label>کد برنامه یا کلید بازیابی<input type="text" name="factor" required dir="ltr" spellcheck="false" maxlength="32" autocomplete="one-time-code"></label>`
    area.innerHTML=`<summary>ورود دومرحله‌ای مدیر <span>${on?'فعال':'غیرفعال'}</span></summary>
      <p>${on?'برای غیرفعال‌سازی، رمز فعلی و یک کد تازه از برنامه را وارد کنید.':'با یک برنامهٔ Authenticator از ورود به پنل محافظت کنید. این تنظیم فقط برای مدیر است.'}</p>
      <form method="post"><label>رمز فعلی مدیر<input type="password" dir="ltr" autocomplete="current-password" maxlength="128" name="current" required></label>
      ${on?codeField:''}
      <button type="submit" data-busy="لطفاً صبر کنید">${on?'غیرفعال‌سازی':'راه‌اندازی برنامه'}</button></form>`
    const digits=s=>s.trim().replace(/[۰-۹٠-٩]/g,v=>String(v.charCodeAt(0)&15))
    submit($('form',area),async d=>{
      const current=await proof(d.current,state.user.salt)
      if(on){
        await api('factor-disable',{current,factor:digits(d.factor)})
        return location.reload()
      }
      const setup=await api('factor-prepare',{current})
      area.innerHTML=`<summary>راه‌اندازی ورود دومرحله‌ای مدیر</summary>
        <p>در برنامهٔ Authenticator یک حساب با نام mohammad بسازید. گزینهٔ ورود دستی کلید و کد مبتنی بر زمان را انتخاب کنید. این کلید را وارد کنید.</p>
        <code dir="ltr">${esc(setup.seed)}</code>
        <p>کلید بازیابی زیر را در جای امن جداگانه نگه دارید. اگر به برنامه دسترسی نداشتید، این کلید را همراه رمز وارد کنید. با استفاده از آن، ورود دومرحله‌ای غیرفعال می‌شود.</p>
        <code dir="ltr">${esc(setup.backup)}</code>
        <form method="post">
          <label><input type="checkbox" required> کلید بازیابی را ذخیره کردم</label>
          <label>کد شش‌رقمی برنامه<input type="text" dir="ltr" name="factor" required inputmode="numeric" autocomplete="one-time-code" maxlength="6" minlength="6"></label>
          <button type="submit" data-busy="لطفاً صبر کنید">فعال کردن ورود دومرحله‌ای</button>
          <a href="/admin">انصراف</a>
        </form>`
      const timer=setTimeout(()=>location.reload(),600000)
      submit($('form',area),async values=>{
        await api('factor-enable',{ticket:setup.ticket,factor:digits(values.factor)})
        clearTimeout(timer)
        location.reload()
      })
    })
    let page=0,seq=0
    const selected=new Set()
    const alert=$('#console [role="alert"]')
    function notify(s) {
      alert.hidden=true
      $('#notice').textContent=s
      $('#notice').hidden=false
      $('#notice').scrollIntoView({block:'nearest'})
    }
    function selection(){
      $('#selection').textContent=$('#compose [name=all]').checked?'':`${selected.size} کاربر انتخاب شده است`
    }
    async function refresh() {
      const current=++seq
      const filter=$('#online').checked
      const r=await api('admin?page='+page+'&online='+(filter?1:0))
      if(current!==seq)return
      const s=r.stats, pages=Math.max(1,Math.ceil((filter?s.online:s.total)/50))
      if(page>=pages){page=pages-1;return refresh()}
      $('#stats').innerHTML=[['کل حساب‌ها',s.total],['آنلاین',s.online],['مسدود',s.suspended]].map(([label,n])=>`<div><span>${label}</span><strong>${n}</strong></div>`).join('')
      $('#updated').textContent=new Date().toLocaleTimeString('fa-IR')
      $('#page').textContent=`صفحهٔ ${page+1} از ${pages}`
      $('#prev').disabled=page===0
      $('#next').disabled=page>=pages-1
      $('#roster').innerHTML=r.members.map(m=>{
        const manager=m.role==='admin'
        return `<article class="member">
          <div class="member-name"><label>
          ${manager||m.suspended?'':`<input data-member="${m.id}" type="checkbox" aria-label="انتخاب ${esc(m.username)}" ${selected.has(m.id)?'checked':''}>`}
          <bdi>${esc(m.display_name)}</bdi></label><small><bdi dir="ltr">@${esc(m.username)}</bdi> ${manager?' · مدیر':''}</small>
          <small dir="ltr">${esc(m.email)}</small>
          ${m.has_mobile?'<button type="button" class="show-number" data-phone="'+m.id+'">نمایش شمارهٔ همراه</button>':''}</div>
          <div><span class="state ${m.online?'active':''}">${m.suspended?'مسدود':m.online?'آنلاین':'آفلاین'}</span><small>آخرین حضور ${time(m.last_seen)}</small><small>ورود ${time(m.last_login)}</small></div>
          <div class="commands">${manager?'':`<button data-id="${m.id}" data-manage="logout">خروج از همهٔ دستگاه‌ها</button>
            <button data-id="${m.id}" data-manage="${m.suspended?'resume':'suspend'}">${m.suspended?'رفع مسدودی':'مسدود کردن'}</button>`}</div></article>`
      }).join('') || '<p>کاربری پیدا نشد.</p>'
      $('#history').innerHTML=r.history.map(m=>`<article><strong dir="auto">${esc(m.title)}</strong><small>${time(m.sent)} · ${m.audience} نفر</small>
        <p dir="auto">${esc(m.body)}</p><button data-withdraw="${m.id}">حذف از صندوق‌ها</button></article>`).join('')||'<p>هنوز پیامی ارسال نشده است.</p>'
    }
    const reload=()=>refresh().catch(e=>showError(e))
    $('#online').onchange=()=>{page=0;reload()}
    $('#prev').onclick=()=>{page--;reload()}
    $('#next').onclick=()=>{page++;reload()}
    $('#refresh').onclick=reload
    $('#compose [name=all]').onchange=selection
    $('#roster').onchange=e=>{
      const id=e.target.dataset.member
      if(!id)return
      if(e.target.checked && selected.size>=50){e.target.checked=false;return showError(Error('در هر نوبت تا ۵۰ نفر را انتخاب کنید.'))}
      if(e.target.checked) selected.add(id)
      else selected.delete(id)
      $('#compose [name=all]').checked=false
      selection()
    }
    $('#console').addEventListener('click',async e=>{
      const phone=e.target.closest('button[data-phone]')
      if(phone){
        phone.disabled=true
        try{
          const {mobile}=await api('mobile',{desk:true,id:phone.dataset.phone})
          const display=document.createElement('bdi')
          display.dir='ltr';display.className='phone-result';display.textContent=mobile
          phone.replaceWith(display)
        }catch(err){showError(err);phone.disabled=false}
        return
      }
      const btn=e.target.closest('button[data-manage],button[data-withdraw]')
      if(!btn)return
      btn.disabled=true
      try {
        const {id,manage,withdraw}=btn.dataset
        if(manage){
          if(!confirm(`${btn.textContent} برای این کاربر انجام شود؟`))return
          await api('manage',{id,action:manage})
          selected.delete(id);selection();notify('تغییرات کاربر ذخیره شد.')
        }
        if(withdraw){
          if(!confirm('پیام از تمام صندوق‌ها حذف شود؟'))return
          await api('withdraw',{id:withdraw});notify('پیام حذف شد.')
        }
        await refresh()
      } catch(err){ showError(err) }
      finally { btn.disabled=false }
    })
    submit($('#compose'),async d=>{
      if(!d.all&&!selected.size)throw Error('ابتدا اعضا را در فهرست بالا انتخاب کنید.')
      if(!confirm(d.all?'پیام به همهٔ اعضای مسدودنشده ارسال شود؟':`پیام برای ${selected.size} نفر ارسال شود؟`)) return
      const result=await api('send',{title:d.title,message:d.message,all:!!d.all,ids:[...selected]})
      $('#compose').reset(); selected.clear();selection()
      notify(`پیام به ${result.sent} نفر ارسال شد.`)
      await refresh()
    })
    reload()
    setInterval(()=>{if(!document.hidden)reload()},45000)
  }
  async function boot(){
    state=await api('session')
    const u=state.user
    if (path==='/auth') {
      if(u) return go(u.admin?'/admin':'/portal')
      return auth(query.get('view'))
    }
    if (!u && ['/admin','/account','/portal'].includes(path)) return go('/auth')
    if (u) {
      document.body.classList.add('logged-in')
      $('#ios-welcome-screen')?.remove()
      const pulse=()=>{ if(!document.hidden)api('pulse',{}).catch(()=>{}) }
      setInterval(pulse,60000)
      document.addEventListener('visibilitychange',pulse)
    }
    if(path==='/admin') return u.admin ? dashboard() : go('/portal')
    if(path==='/support'){
      document.title='Support · Mohammadreza Khaki'
      screen.innerHTML=`<main class="support-page">
        <header><a class="brand-badge" href="/portal"><span class="dot-indicator"></span><span class="brand-text">MOHAMMADREZA KHAKI</span></a>
        <nav><a href="/portal">← My portal</a><a href="/account">Account settings</a> ${u.admin?'<a href="/admin">Dashboard</a>':''}</nav></header>
        <h1><span>Studio support</span>How can we help?</h1>
        <section id="tickets"></section></main>`
      return window.StudioSupport.tickets({api,esc,time})
    }
    if(u)window.StudioSupport.bubble(state.supportUnread)
    if(path==='/account')return account(u)
    home(u)
  }
  boot().catch(err=>{
    if(!screen.hidden)screen.innerHTML=`<div class="auth-box-root"><div class="auth-card"><p>${esc(err.message)}</p><a class="f-link" href="/">Return home</a></div></div>`
  })

})()
