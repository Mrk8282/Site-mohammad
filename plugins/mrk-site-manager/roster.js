(() => {
    'use strict';
    const panel = document.querySelector('.mrk-desk');
    if (!panel) return;
    const message = panel.querySelector('#mrk-refresh');
    const roster = panel.querySelector('#mrk-roster');
    const compose = panel.querySelector('#mrk-compose');
    const available = 'فهرست هر ۴۵ ثانیه به‌روز می‌شود.';
    const editing = () => roster.matches(':focus-within') || roster.querySelector('input:checked') ||
        compose.matches(':focus-within') || compose.elements.subject.value || compose.elements.body.value;
    let pending = false;
    message.hidden = false;
    message.textContent = available;
    async function refresh() {
        if (document.hidden || pending) return;
        if (editing()) {
            message.textContent = 'هنگام انتخاب کاربران یا نوشتن پیام، به‌روزرسانی خودکار متوقف می‌شود.';
            return;
        }
        pending = true;
        try {
            const url = new URL(location.href);
            url.searchParams.delete('notice');
            const result = await fetch(url,{credentials:'same-origin',cache:'no-store',redirect:'error'});
            if (!result.ok) throw new Error();
            const next = new DOMParser().parseFromString(await result.text(),'text/html');
            const table = next.getElementById('mrk-roster');
            if (!table || !table.querySelector('#mrk-members')) throw new Error();
            if (editing() || document.hidden) return;
            const left = roster.querySelector('.mrk-scroll').scrollLeft;
            roster.replaceChildren(...table.childNodes);
            roster.querySelector('.mrk-scroll').scrollLeft = left;
            const counts = next.querySelectorAll('.mrk-tabs b');
            panel.querySelectorAll('.mrk-tabs b').forEach((el,i) => {if(counts[i]) el.textContent = counts[i].textContent;});
            message.textContent = available;
        } catch {
            message.textContent = 'فهرست به‌روز نشد. اتصال و وضعیت ورود را بررسی کنید.';
        } finally {
            pending = false;
        }
    }
    setInterval(refresh,45000);
    document.addEventListener('visibilitychange',refresh);
})();
