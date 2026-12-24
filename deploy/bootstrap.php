<?php
// Executed only by provision.py, with site creation secrets passed in the environment.
if ( PHP_SAPI !== 'cli' || count( $argv ) !== 4 ) { exit( 1 ); }
require __DIR__ . '/contacts.php';
function stop_setup( $message ) {
    fwrite( STDERR, $message . PHP_EOL );
    exit( 1 );
}
function setting( $key ) {
    $value = getenv( 'MRK_' . $key );
    if ( false === $value || '' === $value || preg_match( '/[\r\n]/', $value ) ) {
        stop_setup( "Check MRK_$key." );
    }
    return $value;
}
if ( PHP_VERSION_ID < 80200 ) { stop_setup( 'PHP 8.2 or newer is required.' ); }
foreach ( array( 'mysqli', 'mbstring', 'dom', 'fileinfo', 'gd', 'curl', 'openssl', 'zip', 'xml', 'iconv', 'ctype' ) as $ext ) {
    if ( ! extension_loaded( $ext ) ) { stop_setup( "Missing PHP extension $ext." ); }
}
$instance = $argv[1];
$root     = $instance . '/wordpress';
$local    = $argv[2] === 'local';
$url      = rtrim( setting( 'URL' ), '/' );
if ( ! preg_match( $local ? '~^http://127\.0\.0\.1:[1-9][0-9]{0,4}$~D' : '~^https://[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$~D', $url ) ) {
    stop_setup( 'Invalid site URL. Production requires an HTTPS domain at the server root.' );
}
mrk_public_contacts();
$email    = setting( 'ADMIN_EMAIL' );
$sender   = setting( 'SMTP_FROM' );
$password = setting( 'ADMIN_PASSWORD' );
if ( ! filter_var( $email, FILTER_VALIDATE_EMAIL ) || ! filter_var( $sender, FILTER_VALIDATE_EMAIL ) ||
    ( ! $local && preg_match( '/\.(test|local|invalid|example)$/i', "$email" ) ) ||
    ( ! $local && preg_match( '/\.(test|local|invalid|example)$/i', "$sender" ) ) ) {
    stop_setup( 'Supply a valid administrator email and sender address.' );
}
if ( mb_strlen( $password ) < 12 || mb_strlen( $password ) > 128 || trim( $password ) !== $password ) {
    stop_setup( 'Use a new administrator password of 12 to 128 characters.' );
}
$host = setting( 'DB_HOST' );
$user = setting( 'DB_USER' );
$pass = setting( 'DB_PASSWORD' );
$name = setting( 'DB_NAME' );
if ( ! preg_match( '/^([A-Za-z0-9_.-]+)(?::([0-9]{1,5}))?$/D', $host, $db_address ) ||
    ! preg_match( '/^[A-Za-z0-9_-]+$/D', $name ) || 'root' === strtolower( $user ) ) {
    stop_setup( 'Use a dedicated database user, database name and hostname with an optional port.' );
}
$smtp_host = setting( 'SMTP_HOST' );
$smtp_port = filter_var( setting( 'SMTP_PORT' ), FILTER_VALIDATE_INT, array( 'options' => array( 'min_range' => 1, 'max_range' => 65535 ) ) );
$secure = $local ? 'none' : ( getenv( 'MRK_SMTP_ENCRYPTION' ) ?: 'tls' );
if ( ! $smtp_port || ! preg_match( '/^[A-Za-z0-9_.-]+$/D', $smtp_host ) ||
    ( $local ? '127.0.0.1' !== $smtp_host : ! in_array( $secure, array( 'tls', 'ssl' ), true ) ) ) {
    stop_setup( 'Check the SMTP host, port and encryption.' );
}
$config = array(
    'DB_NAME' => $name, 'DB_USER' => $user, 'DB_PASSWORD' => $pass, 'DB_HOST' => $host,
    'DB_CHARSET' => 'utf8mb4', 'DB_COLLATE' => '', 'WP_HOME' => $url, 'WP_SITEURL' => $url,
    'WP_DEBUG' => false, 'WP_DEBUG_DISPLAY' => false, 'DISALLOW_FILE_EDIT' => true,
    'FORCE_SSL_ADMIN' => ! $local, 'WP_ENVIRONMENT_TYPE' => $local ? 'local' : 'production',
    'WPMS_ON' => true, 'WPMS_MAILER' => 'smtp', 'WPMS_MAIL_FROM' => $sender,
    'WPMS_MAIL_FROM_FORCE' => true, 'WPMS_MAIL_FROM_NAME' => 'Mohammadreza Khaki',
    'WPMS_SMTP_HOST' => $smtp_host, 'WPMS_SMTP_PORT' => $smtp_port, 'WPMS_SSL' => $secure,
    'WPMS_SMTP_AUTH' => ! $local, 'WPMS_SMTP_AUTOTLS' => ! $local,
);
if ( $local ) {
    $config['WP_HTTP_BLOCK_EXTERNAL'] = true;
    $config['DISABLE_WP_CRON'] = true;
} else {
    $config['WPMS_SMTP_USER'] = setting( 'SMTP_USER' );
    $config['WPMS_SMTP_PASS'] = setting( 'SMTP_PASSWORD' );
}
try {
    mysqli_report( MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT );
    $conn = new mysqli( $db_address[1], $user, $pass, $name, (int) ( $db_address[2] ?? 3306 ) );
    if ( $conn->query( 'SHOW TABLES' )->num_rows ) {
        stop_setup( 'The target database is not empty. No changes made.' );
    }
    $conn->close();
} catch ( mysqli_sql_exception $e ) {
    stop_setup( 'Cannot connect to the new database. Check the host, credentials and grants.' );
}
if ( $argv[3] === 'preflight' ) { exit( 0 ); }
if ( $argv[3] !== 'install' || ! is_file( $root . '/wp-load.php' ) || file_exists( $root . '/wp-config.php' ) ) {
    stop_setup( 'Expected a new WordPress directory.' );
}
foreach ( array( 'AUTH_KEY', 'SECURE_AUTH_KEY', 'LOGGED_IN_KEY', 'NONCE_KEY', 'AUTH_SALT', 'SECURE_AUTH_SALT', 'LOGGED_IN_SALT', 'NONCE_SALT' ) as $key ) {
    $config[ $key ] = bin2hex( random_bytes( 48 ) );
}
$script = "<?php\n";
$script .= "if ( isset( \$_SERVER['HTTP_X_FORWARDED_PROTO'] ) && 'https' === strtolower( \$_SERVER['HTTP_X_FORWARDED_PROTO'] ) ) { \$_SERVER['HTTPS'] = 'on'; }\n";
foreach ( $config as $key => $value ) {
    $script .= "define( '$key', " . var_export( $value, true ) . " );\n";
}
$script .= "\$table_prefix = 'wp_';\nrequire_once ABSPATH . 'wp-settings.php';\n";
$mask = umask( 0077 );
$handle = fopen( $instance . '/wp-config.php', 'xb' );
if ( ! $handle || fwrite( $handle, $script ) !== strlen( $script ) ) { stop_setup( 'Could not save wp-config.php.' ); }
fclose( $handle );
umask( $mask );
$_SERVER['HTTP_HOST'] = parse_url( $url, PHP_URL_HOST ) . ( $local ? ':' . parse_url( $url, PHP_URL_PORT ) : '' );
$_SERVER['SERVER_NAME'] = parse_url( $url, PHP_URL_HOST );
$_SERVER['SERVER_PORT'] = (string) ( parse_url( $url, PHP_URL_PORT ) ?: 443 );
$_SERVER['HTTPS'] = $local ? 'off' : 'on';
$_SERVER['REQUEST_METHOD'] = 'GET';
$_SERVER['REQUEST_URI'] = $_SERVER['SCRIPT_NAME'] = $_SERVER['PHP_SELF'] = '/wp-admin/install.php';
$_SERVER['DOCUMENT_ROOT'] = $root;
define( 'WP_INSTALLING', true );
require $root . '/wp-load.php';
require_once ABSPATH . 'wp-admin/includes/upgrade.php';
require_once ABSPATH . 'wp-admin/includes/plugin.php';
add_filter( 'pre_wp_mail', '__return_true' ); // Suppress the default installer notification during this CLI request only.
add_filter( 'pre_http_request', static function () { return new WP_Error( 'setup', 'Defer HTTP checks until setup completes.' ); }, 100 );
$result = wp_install( 'Mohammadreza Khaki', 'mohammad', $email, ! $local, '', wp_slash( $password ) );
if ( empty( $result['user_id'] ) || ! user_can( $result['user_id'], 'manage_options' ) ) {
    stop_setup( 'Could not create the administrator.' );
}
wp_set_current_user( $result['user_id'] );
update_option( 'siteurl', $url );
update_option( 'home', $url );
switch_theme( 'hello-elementor' );
foreach ( array( 'elementor/elementor.php', 'limit-login-attempts-reloaded/limit-login-attempts-reloaded.php',
    'wp-mail-smtp/wp_mail_smtp.php', 'two-factor/two-factor.php', 'mrk-email-verification/mrk-email-verification.php',
    'mrk-portal/mrk-portal.php', 'mrk-site-manager/mrk-site-manager.php' ) as $plugin ) {
    $status = activate_plugin( $plugin );
    if ( is_wp_error( $status ) ) { stop_setup( 'Activation failed for ' . $plugin . ' (' . $status->get_error_code() . ')' ); }
}
