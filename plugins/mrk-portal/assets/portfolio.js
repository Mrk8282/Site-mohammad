(() => {
    'use strict';
    const root = document.getElementById('full-site-wrapper');
    if (!root) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const overlay = root.querySelector('#ios-welcome-screen');
    const welcome = root.querySelector('#ios-hello-text');
    let visited = false;
    try { visited = sessionStorage.getItem('mrk-welcome') === 'seen'; } catch (ignore) {}
    if (overlay && welcome && !visited && !reduced.matches && !location.hash && !document.body.classList.contains('logged-in')) {
        const words = ['Hello','Bonjour','Hola','Ciao','سلام','Hallo','Olá','Konnichiwa'];
        let word = 0;
        overlay.hidden = false;
        overlay.focus({preventScroll:true});
        const timer = setInterval(() => {
            welcome.classList.add('fade-swap');
            setTimeout(() => {
                word = (word + 1) % words.length;
                welcome.textContent = words[word];
                welcome.classList.remove('fade-swap');
            }, 350);
        }, 1600);
        const dismiss = () => {
            clearInterval(timer);
            overlay.classList.add('dismissed');
            overlay.setAttribute('aria-hidden', 'true');
            overlay.tabIndex = -1;
            try { sessionStorage.setItem('mrk-welcome', 'seen'); } catch (ignore) {}
            setTimeout(() => overlay.remove(), 900);
        };
        overlay.addEventListener('click', dismiss, {once:true});
        overlay.addEventListener('keydown', e => {
            if (['Enter',' ','Escape','Tab'].includes(e.key)) {
                if (e.key !== 'Tab') e.preventDefault();
                dismiss();
            }
        });
    }

    const stage = root.querySelector('#cards-stage');
    const services = root.querySelector('#services');
    const cards = [...root.querySelectorAll('.slide-card')];
    const dots = [...root.querySelectorAll('.dot-btn')];
    const captions = [...root.querySelectorAll('.mrk-caption')];
    let active = 0, phase = 0, target = 0, tween;
    function placeCards() {
        const radius = Math.min(204, stage.clientWidth * .42);
        cards.forEach((card, i) => {
            const angle = 2 * Math.PI * (i - phase) / cards.length;
            const x = Math.sin(angle), depth = (1 - Math.cos(angle)) / 2;
            card.style.transform = 'perspective(920px) translate3d(' + (radius*x) + 'px,' +
                (-13*depth) + 'px,' + (-195*depth) + 'px) rotateY(' + (-30*x) + 'deg) scale(' + (1-.08*depth) + ')';
            card.style.opacity = String(1 - .78*depth);
            card.style.zIndex = String(Math.round(5 + (1-depth)*15));
        });
    }
    function select(index) {
        const n = cards.length;
        const next = ((index % n) + n) % n;
        // Keep a continuous angle across the last/first boundary, including rapid input.
        const delta = next - active;
        target += Math.abs(delta) > n/2 ? delta - Math.sign(delta)*n : delta;
        active = next;
        cards.forEach((card,i) => {
            const current = i === active;
            const prev = i === (active+n-1) % n;
            card.className = 'slide-card ' + (current ? 'active' : prev ? 'prev' : 'next');
            card.setAttribute('aria-hidden', String(!current));
            dots[i].classList.toggle('active', current);
            dots[i].setAttribute('aria-pressed', String(current));
            captions[i].hidden = !current;
        });
        cancelAnimationFrame(tween);
        if (phase === target || reduced.matches) {
            phase = target;
            placeCards();
            return;
        }
        const from = phase, start = performance.now();
        const duration = Math.max(300,Math.min(800, 720*Math.abs(target - from)));
        const turn = time => {
            const t = Math.max(0, Math.min(1, (time-start)/duration));
            const eased = 1 - (1-t)**3 * (1+3*t);
            phase = reduced.matches || t>=1 ? target : from + (target-from)*eased;
            placeCards();
            if (t<1 && !reduced.matches) tween = requestAnimationFrame(turn);
        };
        tween = requestAnimationFrame(turn);
    }
    if (stage && services && cards.length && dots.length === cards.length && captions.length === cards.length) {
        stage.classList.add('rotating');
        select(0);
        window.addEventListener('resize',placeCards,{passive:true});
        stage.addEventListener('touchcancel', () => {start=null;}, {passive:true});
        root.querySelector('#btn-prev-slide').addEventListener('click', () => select(active - 1));
        root.querySelector('#btn-next-slide').addEventListener('click', () => select(active + 1));
        [...cards,...dots].forEach(item => item.addEventListener('click', () => select(Number(item.dataset.slide))));
        services.addEventListener('keydown', e => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            select(active + (e.key === 'ArrowRight' ? 1 : -1));
            if (e.target.classList.contains('dot-btn')) dots[active].focus();
        });
        let start = null;
        stage.addEventListener('touchstart', event => { start = event.touches[0]; }, {passive:true});
        stage.addEventListener('touchend', event => {
            if (!start) return;
            const dx = event.changedTouches[0].clientX - start.clientX;
            const dy = event.changedTouches[0].clientY - start.clientY;
            if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) select(active + (dx < 0 ? 1 : -1));
            start = null;
        }, {passive:true});
    }
    const jump = root.querySelector('#nxt-arrow-btn');
    if (jump && services) jump.addEventListener('click', event => {
        event.preventDefault();
        services.scrollIntoView({behavior:reduced.matches ? 'instant' : 'smooth'});
    });

    const canvas = root.querySelector('#nxt-canvas');
    const ctx = canvas && canvas.getContext('2d');
    if (!ctx) return;
    const particles = [], waves = [];
    let width, height, frame, last = 0, pointer = null;
    const tau = Math.PI * 2;
    function resize() {
        const rect = canvas.getBoundingClientRect();
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        width = rect.width;
        height = rect.height;
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        ctx.setTransform(ratio,0,0,ratio,0,0);
        particles.length = waves.length = 0;
        const count = Math.min(112, Math.max(34,Math.floor(width*height/8300)));
        for (let i=0; i<count; i++) {
            const x = Math.random()*width, y = Math.random()*height;
            particles.push({
                x, y, baseX:x, baseY:y, vx:0, vy:0,
                driftX:(Math.random()-.5)*.49, driftY:(Math.random()-.5)*.49,
                size: Math.random()*1.9+1.25, color:Math.random()>.4 ? '#ebd6b9' : '#d64565'
            });
        }
    }
    function spread(time) {
        for (let i=waves.length-1;i>=0;i--) {
            const wave = waves[i];
            const t = (time-wave.start)/1500;
            if (t>=1) { waves.splice(i,1); continue; }
            wave.r = 6 + wave.range*(1 - (1-Math.max(0,t))**1.65);
            wave.fade = (1-t)**1.25;
            for (let crest=0;crest<3;crest++) {
                const radius = wave.r - 28*crest;
                if (radius<=0) continue;
                ctx.beginPath();
                ctx.arc(wave.x,wave.y,radius,0,tau);
                ctx.lineWidth = 1.6 - crest*.4;
                ctx.strokeStyle = 'rgba(248,216,185,'+(.57*wave.fade/(crest+1))+')';
                ctx.stroke();
            }
            const glow=ctx.createRadialGradient(wave.x,wave.y,Math.max(0,wave.r-62),wave.x,wave.y,wave.r+18);
            glow.addColorStop(0,'rgba(173,32,63,0)');
            glow.addColorStop(.7,'rgba(239,151,154,'+.145*wave.fade+')');
            glow.addColorStop(1,'rgba(235,214,185,0)');
            ctx.fillStyle = glow;
            ctx.fillRect(wave.x-wave.r-18,wave.y-wave.r-18,2*wave.r+36,2*wave.r+36);
        }
    }
    function push(p, source, radius, strength, front=0) {
        const dx = p.x-source.x, dy = p.y-source.y;
        const distance = Math.hypot(dx,dy);
        const offset = Math.abs(distance-front);
        if (offset >= radius) return;
        const force = strength * (1-offset/radius)**2;
        p.vx += force * (distance ? dx/distance : 1);
        p.vy += force * (distance ? dy/distance : 0);
    }
    function draw(time) {
        frame = requestAnimationFrame(draw);
        if (time-last < 14) return;
        const dt = Math.min(2.2,(time-last)/16.67);
        last=time;
        ctx.clearRect(0,0,width,height);
        spread(time);
        for (const p of particles) {
            p.baseX += dt*p.driftX;
            p.baseY += dt*p.driftY;
            if (p.baseX < 0 || p.baseX > width) p.driftX *= -1;
            if (p.baseY < 0 || p.baseY > height) p.driftY *= -1;
            if (pointer) push(p,pointer,Math.min(170,width*.33),3.35*dt);
            for (const wave of waves) push(p,wave,52,2.4*wave.fade*dt,wave.r);
            const damping = .88**dt;
            p.vx = (p.vx + (p.baseX-p.x)*.011*dt)*damping;
            p.vy = (p.vy + (p.baseY-p.y)*.011*dt)*damping;
            p.x += p.vx*dt;
            p.y += p.vy*dt;
        }
        for (let i=0; i<particles.length; i++) {
            const p=particles[i];
            for (let j=i+1; j<particles.length; j++) {
                const b=particles[j], dx=b.x-p.x, dy=b.y-p.y;
                if (Math.abs(dx)>126 || Math.abs(dy)>126) continue;
                const d = Math.sqrt(dx*dx+dy*dy);
                if (d>=126) continue;
                ctx.beginPath(); ctx.moveTo(p.x,p.y); ctx.lineTo(b.x,b.y);
                ctx.strokeStyle='rgba(235,214,185,'+(1-d/126)*.36+')';
                ctx.lineWidth=.85; ctx.stroke();
            }
            ctx.beginPath(); ctx.arc(p.x,p.y,p.size,0,tau);
            ctx.shadowColor=ctx.fillStyle=p.color;
            ctx.shadowBlur=7; ctx.fill(); ctx.shadowBlur=0;
        }
    }
    function play() {
        cancelAnimationFrame(frame);
        if (reduced.matches) {
            ctx.clearRect(0,0,width,height);
            waves.length=0;
        } else if (!document.hidden) {
            last=performance.now();
            frame=requestAnimationFrame(draw);
        }
    }
    function point(e) {
        const rect=canvas.getBoundingClientRect();
        return {x:e.clientX-rect.left,y:e.clientY-rect.top};
    }
    window.addEventListener('resize',resize,{passive:true});
    root.addEventListener('pointermove',e => { if (!reduced.matches) pointer=point(e); },{passive:true});
    root.addEventListener('pointerleave',()=>{pointer=null;});
    window.addEventListener('blur',()=>{pointer=null;});
    window.addEventListener('pointerup',e=>{if(e.pointerType!=='mouse')pointer=null;});
    window.addEventListener('pointercancel',()=>{pointer=null;});
    document.addEventListener('visibilitychange',play);
    reduced.addEventListener?.('change',play);
    root.addEventListener('pointerdown', e => {
        if (e.button!==0 || reduced.matches || e.target.closest('button,a,input,details,.slide-card,#ios-welcome-screen')) return;
        if (waves.length>=5) waves.shift();
        waves.push({...point(e),start:performance.now(),range:Math.min(720,.79*Math.max(width,height))});
    },{passive:true});
    resize(); play();
})();
