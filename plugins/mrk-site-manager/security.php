<?php
namespace MRK\Manager;
defined( 'ABSPATH' ) || exit;

// The studio has no remote publishing integrations.
add_filter( 'xmlrpc_enabled', '__return_false' );
add_filter( 'xmlrpc_methods', function ( $methods ) {
    unset( $methods['pingback.ping'], $methods['pingback.extensions.getPingbacks'] );
    return $methods;
} );
add_filter( 'wp_headers', function ( $headers ) {
    unset( $headers['X-Pingback'] );
    $headers['X-Content-Type-Options'] = 'nosniff';
    $headers['X-Frame-Options'] = 'SAMEORIGIN';
    $headers['Referrer-Policy'] = 'strict-origin-when-cross-origin';
    $headers['Permissions-Policy'] = 'camera=(), microphone=(), geolocation=()';
    if ( ! isset( $headers['Content-Security-Policy'] ) ) {
        $headers['Content-Security-Policy'] = "frame-ancestors 'self'; object-src 'none'; base-uri 'self'";
    }
    return $headers;
} );
add_filter( 'rest_pre_dispatch', function ( $result, $server, $request ) {
    if ( ! is_user_logged_in() && preg_match( '~^/wp/v2/users(?:/|$)~i', $request->get_route() ) ) {
        return new \WP_Error( 'mrk_private', 'Please sign in.', array( 'status' => 401 ) );
    }
    return $result;
}, 10, 3 );
add_filter( 'map_meta_cap', function ( $caps, $cap ) {
    if ( in_array( $cap, array( 'edit_plugins', 'edit_themes', 'edit_files' ), true ) ) {
        return array( 'do_not_allow' );
    }
    return $caps;
}, 10, 2 );
add_action( 'template_redirect', function () {
    if ( is_author() && ! is_user_logged_in() ) {
        wp_safe_redirect( home_url( '/' ) );
        exit;
    }
}, 0 );
add_filter( 'wp_sitemaps_add_provider', function ( $provider, $name ) {
    return 'users' === $name ? false : $provider;
}, 10, 2 );
remove_action( 'wp_head', 'wp_generator' );
