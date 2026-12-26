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

    const tau = 2 * Math.PI;
    const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
    const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
    const particles = [], waves = [];
    let width = 0, height = 0, reach, link, fieldTime = 0, last = 0, frame;
    let pointer, previous, tap, pixelLimit = 2, slowTime = 0;
    const colors = ['#ffdaab', '#ff6787', '#fff1db'];

    // Reuse soft glows instead of running a blur on every star in every frame.
    function halo(color) {
        const image = document.createElement('canvas');
        image.width = image.height = 64;
        const g = image.getContext('2d');
        const light = g.createRadialGradient(32,32,0,32,32,32);
        light.addColorStop(0, color + 'ee');
        light.addColorStop(.21, color + '6b');
        light.addColorStop(.52, color + '1c');
        light.addColorStop(1, color + '00');
        g.fillStyle = light;
        g.fillRect(0,0,64,64);
        return image;
    }
    const halos = colors.map(halo);

    function fitCanvas() {
        // Limit fill rate on very large displays, keeping physics in CSS pixels.
        const ratio = Math.min(window.devicePixelRatio || 1, pixelLimit, Math.sqrt(3200000 / (width * height)));
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    }
    function resize() {
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const sx = rect.width / (width || rect.width), sy = rect.height / (height || rect.height);
        width = rect.width;
        height = rect.height;
        fitCanvas();
        reach = clamp(width * .29, 100, 175);
        const count = clamp(Math.round(34 + width * height / 8500), 52, 205);
        link = clamp(Math.sqrt(width * height / count) * 1.48, 96, 156);
        for (const p of particles) {
            p.homeX *= sx;
            p.homeY *= sy;
        }
        for (const wave of waves) {
            wave.x *= sx;
            wave.y *= sy;
        }
        particles.length = Math.min(particles.length, count);
        // A jittered distribution keeps the whole screen responsive, including the corners.
        const cols = clamp(Math.round(Math.sqrt(count * width / height)), 1, count);
        const rows = Math.ceil(count / cols);
        const initial = particles.length === 0;
        while (particles.length < count) {
            const i = particles.length, depth = Math.random(), phase = Math.random() * tau;
            const x = initial ? (i % cols + Math.random()) / cols : Math.random();
            const y = initial ? (Math.floor(i / cols) + Math.random()) / rows : Math.random();
            particles.push({
                homeX: x * width, homeY: y * height, phase, depth,
                dx: 0, dy: 0, vx: 0, vy: 0, color: i % 5 < 3 ? 0 : i % 5 === 3 ? 1 : 2
            });
        }
        previous = null;
        if (reduced.matches) paint(0, 0);
    }

    function ripple(x,y) {
        if (reduced.matches || document.hidden) return;
        if (waves.length >= 6) waves.shift();
        const range = clamp(.75 * Math.hypot(width, height), 490, 1380);
        waves.push({x, y, start:performance.now(), range, duration:1.04 + range / 1550,
            lift:clamp(width * .118, 64, 112)});
    }

    function advanceWaves(time) {
        for (let i=waves.length-1; i>=0; i--) {
            const w = waves[i], t = Math.max(0, (time - w.start) / (1000 * w.duration));
            if (t >= 1) {
                waves.splice(i,1);
                continue;
            }
            w.radius = 3 + w.range * t * (1.42 - .42 * t);
            w.power = (1 - smooth((t - .12) / .88)) * (1 - .38 * t);
            w.spacing = 12 + 37 * Math.sqrt(t);
            w.phase = (w.x + w.y) * .013 + t * 5.2;
            w.swell = Math.min(7, w.radius * .019);
        }
    }

    // A little variation in surface speed breaks up the reflected crest.
    // Both the visible rim and displaced particles use the same wavefront.
    function swell(w, angle, trail) {
        const phase = w.phase - trail * .62;
        return w.swell * (.70 * Math.sin(4*angle + phase)
            + .35 * Math.sin(7*angle - phase) + .16 * Math.cos(13*angle + phase));
    }

    // The pointer follows a swept segment so a fast pass can't jump over the stars.
    // Use the closed-form damped spring to avoid a different feel on 30/60/120 Hz screens.
    function move(p, dt) {
        const a = fieldTime * (.20 + p.depth * .16) + p.phase;
        const x = p.homeX + Math.cos(a) * (18 + 24 * p.depth) + 10 * Math.sin(a * 1.73);
        const y = p.homeY + Math.sin(a * .83 + p.phase) * (14 + 23 * p.depth);
        let tx = 0, ty = 0, heat = 0;
        if (pointer) {
            const u = previous || pointer;
            const sx = pointer.x - u.x, sy = pointer.y - u.y;
            const t = clamp(((x-u.x)*sx + (y-u.y)*sy) / (sx*sx + sy*sy || 1), 0, 1);
            const dx = x - (u.x + sx*t), dy = y - (u.y + sy*t);
            const d = Math.sqrt(dx*dx + dy*dy);
            if (d < reach) {
                const push = .68 * reach * (1 - d / reach) ** 1.28;
                // Keep a star on its current side while the cursor passes its home position.
                const nx = dx + p.dx * .48, ny = dy + p.dy * .48;
                const len = Math.hypot(nx,ny);
                tx = push * (len > .01 ? nx / len : Math.cos(p.phase));
                ty = push * (len > .01 ? ny / len : Math.sin(p.phase));
                heat = push / reach;
            }
        }
        const k = heat ? 31 : 8.5, decay = Math.exp(-k * dt);
        const ax = p.vx + k * (p.dx - tx), ay = p.vy + k * (p.dy - ty);
        p.dx = tx + (p.dx - tx + ax * dt) * decay;
        p.dy = ty + (p.dy - ty + ay * dt) * decay;
        p.vx = (p.vx - k * ax * dt) * decay;
        p.vy = (p.vy - k * ay * dt) * decay;

        // Sample a travelling crest at the star's undisturbed position. The leading
        // edge carries it outward, followed by a much longer, softer return current.
        let wx = 0, wy = 0;
        for (const w of waves) {
            const dx = x + p.dx - w.x, dy = y + p.dy - w.y;
            const d = Math.sqrt(dx*dx + dy*dy);
            const delta = w.radius - d;
            if (delta < -.46 * w.lift - w.swell*1.3 || delta > 4.8 * w.lift + w.swell*1.3) continue;
            const s = (delta + swell(w, Math.atan2(dy,dx), 0)) / w.lift;
            const crest = smooth((s + .46)/1.44) * (1 - smooth((s - 1)/3.8));
            const energy = w.power * crest * smooth(w.radius / 54);
            const push = w.lift * energy * (.85 + .25 * p.depth);
            wx += push * (d > .01 ? dx/d : Math.cos(p.phase));
            wy += push * (d > .01 ? dy/d : Math.sin(p.phase));
            heat += energy;
        }
        // Overlapping impacts add together without throwing particles off the screen.
        const limit = Math.min(1, reach / (Math.sqrt(wx*wx + wy*wy) || 1));
        p.x = x + p.dx + wx * limit;
        p.y = y + p.dy + wy * limit;
        p.heat = Math.min(1, heat);
        p.light = .52 + .34 * p.depth + .095 * Math.sin(3.2 * a);
    }
    function water(w) {
        const {x, y, radius:r, power, spacing} = w;
        // A shaded trough, lit lip and two widening trailing ripples.
        const band = Math.min(r, 1.65 * spacing);
        const shade = ctx.createRadialGradient(x, y, r-band, x, y, r+band);
        shade.addColorStop(0, 'rgba(255,87,121,0)');
        shade.addColorStop(.21, 'rgba(241,87,113,.12)');
        shade.addColorStop(.38, 'rgba(6,0,9,.42)');
        shade.addColorStop(.49, 'rgba(255,143,156,.22)');
        shade.addColorStop(.55, 'rgba(244,64,100,.13)');
        shade.addColorStop(1, 'rgba(255,80,113,0)');
        ctx.globalAlpha = power;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, tau);
        ctx.strokeStyle = shade;
        ctx.lineWidth = band * 2;
        ctx.stroke();

        const crest = ctx.createLinearGradient(x-r, y-r*.55, x+r, y+r*.55);
        crest.addColorStop(0, '#ffb990');
        crest.addColorStop(.18, '#ffe4c5');
        crest.addColorStop(.37, '#cc4164');
        crest.addColorStop(.66, '#ff8b99');
        crest.addColorStop(.86, '#fff0d9');
        crest.addColorStop(1, '#e74266');
        ctx.strokeStyle = crest;
        const segments = clamp(Math.ceil(tau * r / 9), 72, 196);
        for (let i=0; i<3; i++) {
            const radius = r - spacing * i * (1 - .09*i);
            if (radius <= 0) break;
            ctx.globalAlpha = power * (.76 / (1 + 1.25*i)) * smooth(radius/22);
            ctx.beginPath();
            for (let step=0; step<segments; step++) {
                const angle = step * tau / segments;
                const rim = radius + swell(w, angle, i) * smooth(radius/55);
                ctx.lineTo(x + rim * Math.cos(angle), y + rim * Math.sin(angle));
            }
            ctx.closePath();
            ctx.lineWidth = 1.65 - .36*i;
            ctx.stroke();
        }
        ctx.globalAlpha = 1;
    }

    function paint(time, dt) {
        fieldTime += dt;
        ctx.clearRect(0,0,width,height);
        advanceWaves(time);
        for (const w of waves) water(w);
        for (const p of particles) move(p, dt);
        previous = pointer;
        ctx.lineWidth = .85;
        ctx.strokeStyle = '#ffcbad';
        for (let i=0; i<particles.length; i++) {
            const p = particles[i];
            for (let j=i+1; j<particles.length; j++) {
                const b = particles[j], dx = b.x-p.x, dy = b.y-p.y;
                const d2 = dx*dx + dy*dy;
                if (d2 >= link*link) continue;
                ctx.globalAlpha = (.31 + .12 * (p.heat+b.heat)) * (1-Math.sqrt(d2)/link);
                ctx.beginPath();
                ctx.moveTo(p.x,p.y);
                ctx.lineTo(b.x,b.y);
                ctx.stroke();
            }
        }
        for (const p of particles) {
            const r = .95 + 1.5 * p.depth + p.heat * 1.05;
            const size = r * (5.5 + 2 * p.heat);
            ctx.globalAlpha = Math.min(1, p.light + .65 * p.heat);
            ctx.drawImage(halos[p.color], p.x-size,p.y-size,2*size,2*size);
            ctx.fillStyle = p.heat > .55 ? '#fff1db' : colors[p.color];
            ctx.beginPath();
            ctx.arc(p.x,p.y,r,0,tau);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    }
    function draw(time) {
        frame = requestAnimationFrame(draw);
        const elapsed = time - last;
        // Leave the GPU idle behind the welcome screen. Reserve higher refresh rates for interaction.
        if (overlay && !overlay.hidden && overlay.isConnected && !overlay.classList.contains('dismissed')) return;
        const active = waves.length || (pointer && pointer !== previous);
        if (elapsed < (active ? 1000/124 : 1000/65)) return;
        // Step down only the canvas resolution after sustained frame drops on dense screens.
        if (canvas.width > width * 1.26) {
            slowTime = elapsed > 31 && elapsed < 180 ? slowTime + elapsed : Math.max(0, slowTime - 2*elapsed);
            if (slowTime > 1050) {
                pixelLimit = Math.max(1.25, canvas.width / width * .78);
                slowTime = 0;
                fitCanvas();
            }
        }
        last = time;
        paint(time, Math.min(.25, elapsed / 1000));
    }
    function clearPointer() {
        pointer = previous = tap = null;
    }
    function play() {
        cancelAnimationFrame(frame);
        clearPointer();
        waves.length = 0;
        if (document.hidden) return;
        if (reduced.matches) {
            for (const p of particles) p.dx = p.dy = p.vx = p.vy = 0;
            paint(0,0);
        } else {
            last = performance.now() - 17;
            frame = requestAnimationFrame(draw);
        }
    }

    // The canvas is fixed to the viewport. Observe gestures in capture phase without
    // intercepting links, carousel swipes, selection, taps on controls or scrolling.
    const passive = {capture:true, passive:true};
    window.addEventListener('pointermove', e => {
        if (reduced.matches || !e.isPrimary) return;
        if (tap && Math.hypot(e.clientX-tap.x, e.clientY-tap.y) > 12) tap = null;
        pointer = {x:e.clientX, y:e.clientY};
    }, passive);
    window.addEventListener('pointerdown', e => {
        if (reduced.matches || e.button !== 0) return;
        if (!e.isPrimary) { clearPointer(); return; }
        if (e.pointerType === 'touch') {
            tap = {x:e.clientX, y:e.clientY, id:e.pointerId};
        } else {
            pointer = {x:e.clientX, y:e.clientY};
            ripple(e.clientX,e.clientY);
        }
    }, passive);
    window.addEventListener('pointerup', e => {
        if (tap && tap.id === e.pointerId && Math.hypot(e.clientX-tap.x,e.clientY-tap.y) <= 12) {
            ripple(tap.x,tap.y);
        }
        if (e.pointerType !== 'mouse') clearPointer();
    }, passive);
    window.addEventListener('pointercancel',clearPointer,passive);
    document.documentElement.addEventListener('pointerleave',clearPointer);
    window.addEventListener('blur',clearPointer);
    window.addEventListener('resize',resize,{passive:true});
    document.addEventListener('visibilitychange',play);
    reduced.addEventListener?.('change',play);
    resize();
    play();
})();
