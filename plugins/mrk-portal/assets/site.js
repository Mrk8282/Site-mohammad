(() => {
    'use strict';
    // Restoring an old tab must not show a previous user's private view.
    window.addEventListener('pageshow', event => {
        if (event.persisted) window.location.reload();
    });
    document.querySelectorAll('.mrk-reveal').forEach(button => {
        const input = document.getElementById(button.getAttribute('aria-controls'));
        if (!input) return;
        button.hidden = false;
        button.addEventListener('click', () => {
            const show = input.type === 'password';
            input.type = show ? 'text' : 'password';
            button.textContent = show ? 'Hide' : 'Show';
            button.setAttribute('aria-pressed', String(show));
        });
    });
    const details = document.querySelector('.mrk-change');
    if (details) {
        const fields = details.querySelectorAll('input');
        const sync = () => fields.forEach(input => {
            if (!details.open) input.value = input.defaultValue;
            input.disabled = !details.open;
            input.required = details.open && input.name === 'mrk_username';
        });
        const requirement = () => {
            const username = document.getElementById('mgmt_username');
            const changePass = Boolean(document.getElementById('mgmt_pass').value || document.getElementById('mgmt_confirm').value);
            document.getElementById('mgmt_current').required = !!(details.open && (changePass || (username && username.value !== username.defaultValue)));
            document.getElementById('mgmt_pass').required = details.open && changePass;
            document.getElementById('mgmt_confirm').required = details.open && changePass;
        };
        details.addEventListener('input', requirement);
        details.addEventListener('toggle', () => {sync(); requirement();});
        sync(); requirement();
    }
    const preview = document.getElementById('current-avatar-preview');
    if (preview) {
        document.querySelectorAll('.mrk-choices input').forEach(input => {
            input.addEventListener('change', () => {
                const graphic = input.closest('label').querySelector('svg');
                if (!graphic || !input.checked) return;
                preview.replaceChildren(graphic.cloneNode(true));
                preview.classList.add('cell-pulse');
                setTimeout(() => preview.classList.remove('cell-pulse'), 280);
            });
        });
    }
    const alert = document.querySelector('.mrk-message.error');
    if (alert) alert.focus();
    document.querySelectorAll('.auth-panel-form,.mrk-resend,#profile-update-form').forEach(form => {
        const repeat = form.elements.mrk_confirm;
        const pass = form.elements.mrk_new_password || form.elements.mrk_password;
        if (repeat && pass) {
            const check = () => repeat.setCustomValidity(repeat.value && repeat.value !== pass.value ? 'The two passwords do not match.' : '');
            [pass, repeat].forEach(field => field.addEventListener('input', check));
            details?.addEventListener('toggle', check);
        }
        form.addEventListener('submit', event => {
            const button = form.querySelector('[data-busy]');
            if (!button) return;
            if (button.disabled) { event.preventDefault(); return; }
            button.disabled = true;
            button.textContent = button.dataset.busy;
        });
    });
})();
