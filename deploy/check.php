<?php
if ( PHP_SAPI !== 'cli' || 2 !== count( $argv ) ) { exit( 1 ); }
$root = realpath( $argv[1] );
$url = rtrim( (string) getenv( 'MRK_URL' ), '/' );
$local = parse_url( $url, PHP_URL_HOST ) === '127.0.0.1';
$_SERVER['HTTP_HOST'] = preg_replace( '~^https?://~', '', $url );
$_SERVER['SERVER_NAME'] = parse_url( $url, PHP_URL_HOST );
$_SERVER['SERVER_PORT'] = (string) ( parse_url( $url, PHP_URL_PORT ) ?: 443 );
$_SERVER['HTTPS'] = $local ? 'off' : 'on';
$_SERVER['REQUEST_METHOD'] = 'GET';
$_SERVER['REQUEST_URI'] = '/';
$_SERVER['SCRIPT_NAME'] = $_SERVER['PHP_SELF'] = '/index.php';
$_SERVER['DOCUMENT_ROOT'] = $root;
require $root . '/wp-load.php';

function mrk_check( $test, $description ) {
    if ( ! $test ) {
        fwrite( STDERR, "FAIL $description\n" );
        exit( 1 );
    }
    echo "PASS $description\n";
}
global $wpdb;
mrk_check( $url === home_url() && $url === site_url(), 'WordPress address' );
mrk_check( 'hello-elementor' === get_template() && defined( 'ELEMENTOR_VERSION' ), 'Theme and Elementor' );
mrk_check( function_exists( 'MRK\Portal\registration_open' ) && \MRK\Portal\registration_open() &&
    'subscriber' === get_option( 'default_role' ), 'Verified subscriber registration' );
mrk_check( function_exists( 'MRK\Manager\panel' ) && class_exists( 'Two_Factor_Core' ), 'Site manager and two-factor plugin' );
mrk_check( class_exists( 'WPMailSMTP\Options' ) && 'smtp' === \WPMailSMTP\Options::init()->get( 'mail', 'mailer' ) &&
    WPMS_SMTP_HOST === \WPMailSMTP\Options::init()->get( 'smtp', 'host' ), 'SMTP connection settings loaded' );
mrk_check( in_array( 'limit-login-attempts-reloaded/limit-login-attempts-reloaded.php', get_option( 'active_plugins' ), true ),
    'Login limit plugin' );
$manager = get_user_by( 'login', 'mohammad' );
mrk_check( $manager && user_can( $manager, 'manage_options' ) &&
    wp_check_password( wp_slash( getenv( 'MRK_ADMIN_PASSWORD' ) ), $manager->user_pass, $manager->ID ), 'Site administrator' );
mrk_check( '0' === (string) $wpdb->get_var( "SHOW INDEX FROM $wpdb->users WHERE Key_name = 'user_login_key'", 1 ),
    'Unique login index' );
mrk_check( 6 === (int) get_option( 'page_on_front' ) && 'page' === get_option( 'show_on_front' ), 'Front page' );
foreach ( array( 6 => 'custom_account_pill', 27 => 'mrk_services', 86 => 'mrk_auth', 103 => 'mrk_account', 113 => 'mrk_welcome' ) as $id => $tag ) {
    $data = get_post_meta( $id, '_elementor_data', true );
    mrk_check( shortcode_exists( $tag ) && str_contains( $data, '[' . $tag . ']' ) &&
        ! str_contains( $data, '{{MRK_' ) && 'publish' === get_post_status( $id ), "Layout $id" );
}
foreach ( array( 30, 31, 32 ) as $id ) {
    mrk_check( is_file( get_attached_file( $id ) ) && str_starts_with( wp_get_attachment_url( $id ), home_url( '/' ) ), "Image $id" );
}
