# Site Mohammad — technical review

## Confirmed from the supplied source package
- WordPress source package includes Hello Elementor, Elementor, WP Mail SMTP, Limit Login Attempts Reloaded, and a custom must-use plugin draft.
- Custom MU plugin passes PHP syntax validation under PHP 8.4.
- The embedded frontend JavaScript passes Node.js syntax validation.
- The original theme registers AJAX handlers for app/custom login, registration, and profile update; the MU plugin attempts to replace those handlers.
- The backup database and wp-config.php are intentionally excluded from the source ZIP and this repository.

## Implemented in the source package (requires staging validation)
- Email OTP registration: six-digit code, 10-minute expiry, maximum five verification attempts, per-IP hourly send cap; account creation happens only after successful code verification.
- Duplicate usernames are rejected instead of auto-appending a suffix.
- Login uses WordPress wp_signon().
- Profile handler requires the current password and supports display name, login username, and password changes.
- Admin dashboard lists users, recent activity markers, session revocation, suspend/activate actions, and internal broadcast messages.
- Frontend code includes the OTP overlay, particle canvas, pointer repulsion, click ripples, social hover colors, discount note, and Swiper slide CSS transitions.

## Important findings / limitations
- No live WordPress runtime was available in this session. Real registration, login, SMTP delivery, password reset, user sessions, and admin workflows have NOT been end-to-end tested.
- Elementor page layouts and custom form definitions are stored in the WordPress database. The database is not in this repository; selectors in the frontend script must be confirmed against the restored database before deployment.
- The current activity indicator is based on sm_last_seen updates during requests; it is not a guaranteed real-time online-presence system for idle browser tabs.
- The admin suspension check protects the portal and login flow but needs broader enforcement on authenticated AJAX/REST and all protected user actions before production.
- The custom slide CSS does not by itself configure the actual Elementor/Swiper carousel effect or speed; the live slider configuration must be inspected and tested on the restored site.
- SMTP credentials and a verified sender are required. The backup administrator email was a local .local address, unsuitable for real password recovery.
- Two-factor authentication is not yet configured for the administrator.
- The repository currently has no production deployment configuration.

## Required before production
1. Restore the database and media on an isolated staging WordPress instance.
2. Verify actual page/form IDs and selectors; test OTP success, wrong code, expiry, resend, duplicate email, duplicate username, and parallel registration attempts.
3. Configure WP Mail SMTP and verify delivery to Gmail and other providers.
4. Test account login, logout, profile edits, password changes, session invalidation, suspension, admin authorization, and internal messages.
5. Implement reliable online presence (heartbeat/polling) and enforce suspension across AJAX/REST endpoints.
6. Configure admin 2FA, strong unique admin credentials, HTTPS, current salts, backups, least-privilege roles, and login rate limits.
7. Inspect and configure the actual Elementor slider; test desktop/mobile and reduced-motion behavior.
8. Run a full backup and deploy only after staging acceptance.

## Secrets policy
Never commit database exports, user data, password hashes, wp-config.php, SMTP credentials, API tokens, private keys, or backup archives.
