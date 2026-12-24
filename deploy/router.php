<?php
// Local PHP development server only. Apache uses apache.conf.
if ( PHP_SAPI !== 'cli-server' ) { exit; }
if ( ! hash_equals( '127.0.0.1:' . $_SERVER['SERVER_PORT'], $_SERVER['HTTP_HOST'] ?? '' ) ) {
    http_response_code( 403 );
    exit;
}
$path = rawurldecode( parse_url( $_SERVER['REQUEST_URI'], PHP_URL_PATH ) );
if ( str_contains( $path, "\0" ) || preg_match( '~(?:^|/)\.|^/xmlrpc\.php|^/wp-content/uploads/.*\.(?:php|phar|phtml)~i', $path ) ) {
    http_response_code( 404 );
    exit;
}
$root = $_SERVER['DOCUMENT_ROOT'];
if ( is_file( $root . $path ) || ( '/' !== $path && is_dir( $root . $path ) ) ) { return false; }
$_SERVER['SCRIPT_NAME'] = '/index.php';
require $root . '/index.php';
