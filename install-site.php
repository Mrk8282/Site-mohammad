<?php
// One-time import for a freshly installed, single-site WordPress instance.
// Run from a checkout outside the document root. This never imports user data.
if ( PHP_SAPI !== 'cli' ) { exit; }
function mrk_stop( $message ) {
    fwrite( STDERR, $message . PHP_EOL );
    exit( 1 );
}
if ( count( $argv ) !== 4 || $argv[3] !== '--fresh-site' ) {
    mrk_stop( 'Usage: php install-site.php /path/to/wordpress https://example.com --fresh-site' );
}
$root = realpath( $argv[1] );
$url = rtrim( $argv[2], '/' );
$host = parse_url( $url, PHP_URL_HOST );
if ( ! $root || ! is_file( $root . '/wp-load.php' ) || ! $host || ! preg_match( '~^https?://[[:alnum:].-]+(:[0-9]+)?$~D', $url ) ) {
    mrk_stop( 'Check the WordPress root and the site URL. Use a standalone root installation.' );
}
$ssl = parse_url( $url, PHP_URL_SCHEME ) === 'https';
if ( ! $ssl && ! in_array( $host, array( '127.0.0.1', 'localhost' ), true ) ) {
    mrk_stop( 'Use HTTPS for a remote installation.' );
}
require __DIR__ . '/deploy/contacts.php';
$contacts = mrk_public_contacts();
$_SERVER['HTTP_HOST'] = substr( $url, strpos( $url, '://' ) + 3 );
$_SERVER['SERVER_NAME'] = $host;
$_SERVER['SERVER_PORT'] = (string) ( parse_url( $url, PHP_URL_PORT ) ?: ( $ssl ? 443 : 80 ) );
$_SERVER['HTTPS'] = $ssl ? 'on' : 'off';
$_SERVER['REQUEST_METHOD'] = 'GET';
$_SERVER['PHP_SELF'] = $_SERVER['SCRIPT_NAME'] = '/index.php';
$_SERVER['REQUEST_URI'] = '/';
$_SERVER['DOCUMENT_ROOT'] = $root;
require $root . '/wp-load.php';
require_once ABSPATH . 'wp-admin/includes/plugin.php';
require_once ABSPATH . 'wp-admin/includes/image.php';
global $wpdb;
if ( is_multisite() || untrailingslashit( home_url() ) !== $url || untrailingslashit( site_url() ) !== $url ||
    (int) get_option( 'page_on_front' ) || (int) $wpdb->get_var( "SELECT COUNT(*) FROM $wpdb->users" ) !== 1 ||
    (int) $wpdb->get_var( "SELECT COUNT(*) FROM $wpdb->posts WHERE post_type IN ('page','post','attachment') AND ID > 3" ) ) {
    mrk_stop( 'This installer only supports an empty site with one initial administrator and a matching URL.' );
}
$admins = get_users( array( 'role' => 'administrator' ) );
if ( count( $admins ) !== 1 || get_template() !== 'hello-elementor' || ! defined( 'ELEMENTOR_VERSION' ) ) {
    mrk_stop( 'Check the administrator, theme and Elementor activation.' );
}
wp_set_current_user( $admins[0]->ID );
foreach ( array( 'limit-login-attempts-reloaded/limit-login-attempts-reloaded.php', 'two-factor/two-factor.php',
    'wp-mail-smtp/wp_mail_smtp.php', 'mrk-email-verification/mrk-email-verification.php',
    'mrk-portal/mrk-portal.php', 'mrk-site-manager/mrk-site-manager.php' ) as $plugin ) {
    if ( ! is_plugin_active( $plugin ) ) {
        mrk_stop( 'Activate the required plugin ' . $plugin . ' and retry.' );
    }
}
$pages = array( 6 => 'home', 27 => 'portfolio', 86 => 'auth', 103 => 'account', 113 => 'portal' );
$images = array( 30 => 'web.png.jpg', 31 => 'motion.png.jpg', 32 => 'service-3.jpg' );
foreach ( $pages + $images as $id => $file ) {
    if ( get_post( $id ) ) { mrk_stop( 'A required ID is occupied. No posts were overwritten.' ); }
}
foreach ( $pages as $id => $slug ) {
    $data[ $id ] = json_decode( file_get_contents( __DIR__ . '/elementor/' . $slug . '.json' ), true );
    if ( empty( $data[ $id ]['content'][0]['elements'][0]['settings']['shortcode'] ) || get_page_by_path( $slug ) ) {
        mrk_stop( 'Invalid template or unavailable slug ' . $slug );
    }
    $html = $data[ $id ]['content'][0]['elements'][0]['settings']['shortcode'];
    $html = strtr( $html, $contacts );
    if ( str_contains( $html, '{{MRK_' ) ) { mrk_stop( 'Unresolved contact in ' . $slug ); }
    $data[ $id ]['content'][0]['elements'][0]['settings']['shortcode'] = $html;
}
foreach ( $images as $file ) {
    if ( ! is_file( __DIR__ . '/media/' . $file ) ) { mrk_stop( 'Missing asset ' . $file ); }
}
if ( '1' !== (string) $wpdb->get_var( "SELECT GET_LOCK('mrk_setup_probe',5)" ) ) {
    mrk_stop( 'Database support for named locks is required.' );
}
$wpdb->get_var( "SELECT RELEASE_LOCK('mrk_setup_probe')" );
$index = $wpdb->get_row( "SHOW INDEX FROM $wpdb->users WHERE Key_name='user_login_key'" );
if ( ! $index || ( $index->Non_unique && false === $wpdb->query( "ALTER TABLE $wpdb->users DROP INDEX user_login_key, ADD UNIQUE KEY user_login_key (user_login)" ) ) ) {
    mrk_stop( 'Could not set the unique username index.' );
}
foreach ( $images as $id => $file ) {
    $upload = wp_upload_bits( $file, null, file_get_contents( __DIR__ . '/media/' . $file ) );
    if ( ! empty( $upload['error'] ) ) { mrk_stop( $upload['error'] ); }
    $insert = wp_insert_attachment( array( 'import_id' => $id, 'post_title' => pathinfo( $file, PATHINFO_FILENAME ),
        'post_mime_type' => 'image/jpeg', 'post_status' => 'inherit' ), $upload['file'], 0, true );
    if ( $insert !== $id ) { mrk_stop( 'Attachment import failed. Rebuild on a fresh instance.' ); }
    wp_update_attachment_metadata( $id, wp_generate_attachment_metadata( $id, $upload['file'] ) );
}
foreach ( $pages as $id => $slug ) {
    $item = $data[ $id ];
    $insert = wp_insert_post( wp_slash( array(
        'import_id' => $id, 'post_type' => 27 === $id ? 'elementor_library' : 'page',
        'post_title' => $item['title'], 'post_name' => $slug, 'post_status' => 'publish',
        'comment_status' => 'closed', 'ping_status' => 'closed',
        'post_content' => $item['content'][0]['elements'][0]['settings']['shortcode'],
    ) ), true );
    if ( $insert !== $id ) { mrk_stop( 'Page import failed. Rebuild on a fresh instance.' ); }
    update_post_meta( $id, '_wp_page_template', 'elementor_canvas' );
    update_post_meta( $id, '_elementor_edit_mode', 'builder' );
    update_post_meta( $id, '_elementor_template_type', 27 === $id ? 'page' : 'wp-page' );
    update_post_meta( $id, '_elementor_version', ELEMENTOR_VERSION );
    update_post_meta( $id, '_elementor_data', wp_slash( wp_json_encode( $item['content'] ) ) );
}
update_option( 'show_on_front', 'page' );
// The importer already installed the design and the mail configuration.
// Land on the manager from the very first login, including after a CLI install.
delete_option( 'elementor_onboarding_pending' );
delete_transient( 'wp_mail_smtp_activation_redirect' );
if ( defined( 'WPMS_ON' ) && WPMS_ON ) {
    update_option( 'wp_mail_smtp_activation_prevent_redirect', true );
}
update_option( 'page_on_front', 6 );
update_option( 'default_role', 'subscriber' );
update_option( 'default_comment_status', 'closed' );
update_option( 'default_ping_status', 'closed' );
update_option( 'timezone_string', 'Asia/Tehran' );
// Hide the stock example content on the new installation without deleting it.
foreach ( array( 1 => 'post', 2 => 'page' ) as $id => $type ) {
    $sample = get_post( $id );
    if ( $sample && $sample->post_type === $type && 'publish' === $sample->post_status ) {
        wp_update_post( array( 'ID' => $id, 'post_status' => 'draft' ) );
    }
}
update_option( 'permalink_structure', '/%postname%/' );
flush_rewrite_rules( false );
update_option( 'users_can_register', 1 );
echo "Portfolio imported. Check permalinks and mail delivery before opening registration to visitors.\n";
