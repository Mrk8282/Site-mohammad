(() => {
    'use strict';
    let last = Date.now();
    const pulse = () => {
        if (document.hidden || Date.now() - last < 55000 || !navigator.onLine) return;
        last = Date.now();
        fetch(mrkPresence.url, {
            method:'POST', credentials:'same-origin', cache:'no-store',
            body:new URLSearchParams({action:'mrk_pulse',nonce:mrkPresence.nonce})
        }).catch(()=>{});
    };
    document.addEventListener('visibilitychange',pulse);
    setInterval(pulse,60000);
})();
