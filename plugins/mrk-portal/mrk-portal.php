<?php
/**
 * Plugin Name: MRK Member Portal
 * Description: Account forms, member pages and portfolio integration for Mohammadreza Khaki.
 * Version: 2.0.0
 * Requires PHP: 7.4
 * Requires at least: 6.4
 * License: GPL-2.0-or-later
 */

namespace MRK\Portal;
defined( 'ABSPATH' ) || exit;

const VERSION = '2.0.0';
const PAGES   = array( 'auth' => 86, 'account' => 103, 'portal' => 113 );
const ICONS   = array( 'spark' => 'Spark', 'code' => 'Code', 'crown' => 'Crown', 'design' => 'Design', 'bolt' => 'Bolt', 'shield' => 'Shield' );

require_once __DIR__ . '/forms.php';
require_once __DIR__ . '/views.php';

function url( $page ) {
    $link = get_permalink( PAGES[ $page ] );
    return $link ?: home_url( '/' . $page . '/' );
}

function mode_url( $mode ) {
    return 'signin' === $mode ? url( 'auth' ) : add_query_arg( 'view', $mode, url( 'auth' ) );
}

function go( $link ) {
    wp_safe_redirect( $link, 'POST' === $_SERVER['REQUEST_METHOD'] ? 303 : 302, 'MRK Portal' );
    exit;
}

function member_only( $user ) {
    return $user instanceof \WP_User && $user->exists()
        && in_array( 'subscriber', (array) $user->roles, true )
        && ! user_can( $user, 'edit_posts' ) && ! user_can( $user, 'manage_options' );
}

function destination( $user ) {
    return user_can( $user, 'manage_options' ) ? apply_filters( 'mrk_admin_link', admin_url() ) : url( 'portal' );
}

add_filter( 'login_redirect', function ( $target, $requested, $user ) {
    return member_only( $user ) ? url( 'portal' ) : $target;
}, 50, 3 );

add_filter( 'show_admin_bar', function ( $show ) {
    return member_only( wp_get_current_user() ) ? false : $show;
} );

add_action( 'admin_page_access_denied', function () {
    if ( member_only( wp_get_current_user() ) ) {
        go( url( 'portal' ) );
    }
} );

add_action( 'admin_init', function () {
    global $pagenow;
    if ( wp_doing_ajax() || wp_doing_cron() || 'admin-post.php' === $pagenow || ( defined( 'WP_CLI' ) && WP_CLI ) ) {
        return;
    }
    if ( member_only( wp_get_current_user() ) ) {
        go( url( 'portal' ) );
    }
}, 1 );

add_filter( 'register_url', function () {
    return mode_url( 'signup' );
} );
add_action( 'login_form_register', function () {
    go( mode_url( 'signup' ) );
}, 1 );

// Forms and private views are rendered after the query, before any markup or redirect.
add_action( 'template_redirect', function () {
    $page = array_search( get_queried_object_id(), PAGES, true );
    if ( ! is_page() || false === $page ) {
        if ( is_front_page() && is_user_logged_in() ) {
            nocache_headers();
        }
        return;
    }
    if ( ! defined( 'DONOTCACHEPAGE' ) ) {
        define( 'DONOTCACHEPAGE', true );
    }
    nocache_headers();
    header( 'X-Robots-Tag: noindex, nofollow, noarchive' );
    header( 'Referrer-Policy: same-origin' );
    $logged = is_user_logged_in();
    if ( ! $logged && 'auth' !== $page ) {
        go( url( 'auth' ) );
    }
    if ( 'auth' === $page && $logged && ! ( current_user_can( 'edit_post', PAGES['auth'] ) && isset( $_GET['elementor-preview'] ) ) ) {
        go( destination( wp_get_current_user() ) );
    }
    if ( 'auth' === $page && ! $logged ) {
        guest_session();
    }
    if ( 'POST' === $_SERVER['REQUEST_METHOD'] && isset( $_POST['mrk_action'] ) ) {
        submit_form( $page );
    }
}, 1 );

add_filter( 'wp_robots', function ( $robots ) {
    if ( is_page( array_values( PAGES ) ) ) {
        unset( $robots['index'], $robots['follow'] );
        $robots['noindex'] = true;
        $robots['nofollow'] = true;
    }
    return $robots;
} );

function exclude_pages( $args ) {
    if ( ! empty( $args['post__in'] ) ) {
        $allowed = array_diff( $args['post__in'], array_values( PAGES ) );
        $args['post__in'] = $allowed ? array_values( $allowed ) : array( 0 );
    }
    $args['post__not_in'] = array_unique( array_merge( $args['post__not_in'] ?? array(), array_values( PAGES ) ) );
    return $args;
}
add_filter( 'wp_sitemaps_posts_query_args', function ( $args, $post_type ) {
    return 'page' === $post_type ? exclude_pages( $args ) : $args;
}, 10, 2 );
add_action( 'pre_get_posts', function ( $query ) {
    if ( ! is_admin() && $query->is_search() && $query->is_main_query() ) {
        $query->set( 'post__not_in', array_unique( array_merge( (array) $query->get( 'post__not_in', array() ), array_values( PAGES ) ) ) );
    }
} );
add_filter( 'rest_page_query', function ( $args ) {
    return current_user_can( 'edit_pages' ) ? $args : exclude_pages( $args );
} );
add_filter( 'rest_post_search_query', function ( $args ) {
    return current_user_can( 'edit_pages' ) ? $args : exclude_pages( $args );
} );
add_filter( 'rest_pre_dispatch', function ( $result, $server, $request ) {
    if ( preg_match( '~^/wp/v2/pages/(\d+)(?:/|$)~i', $request->get_route(), $match ) ) {
        $id = (int) $match[1];
        if ( in_array( $id, PAGES, true ) && ! current_user_can( 'edit_post', $id ) ) {
            return new \WP_Error( 'mrk_private', 'Page unavailable.', array( 'status' => 404 ) );
        }
    }
    return $result;
}, 10, 3 );

add_action( 'wp_enqueue_scripts', function () {
    if ( is_page( PAGES['account'] ) ) {
        $type = 'account';
    } elseif ( is_page( PAGES['auth'] ) ) {
        $type = 'auth';
    } elseif ( is_front_page() || is_page( PAGES['portal'] ) ) {
        $type = 'portfolio';
    } else {
        return;
    }
    $base = plugin_dir_url( __FILE__ ) . 'assets/';
    wp_enqueue_style( 'mrk-' . $type, $base . $type . '.css', array(), VERSION );
    wp_enqueue_style( 'mrk-shared', $base . 'shared.css', array( 'mrk-' . $type ), VERSION );
    wp_enqueue_script( 'mrk-site', $base . 'site.js', array(), VERSION, true );
    if ( 'portfolio' === $type ) {
        wp_enqueue_script( 'mrk-portfolio', $base . 'portfolio.js', array( 'mrk-site' ), VERSION, true );
    }
}, 100 );

// Keep the reset and login pages provided by WordPress available for administrators.
add_action( 'validate_password_reset', function ( $errors ) {
    if ( isset( $_POST['pass1'] ) && is_string( $_POST['pass1'] ) && '' !== $_POST['pass1'] && ! valid_new_password( wp_unslash( $_POST['pass1'] ) ) ) {
        $errors->add( 'mrk_short', 'Use 12 to 128 characters with no spaces at the beginning or end.' );
    }
} );

add_action( 'admin_notices', function () {
    if ( ! current_user_can( 'manage_options' ) || wp_doing_ajax() ) {
        return;
    }
    $profile = wp_get_current_user()->user_email;
    $site = get_option( 'admin_email' );
    if ( preg_match( '/(?:\.local|@localhost)$/i', $profile ) || preg_match( '/(?:\.local|@localhost)$/i', $site ) ) {
        echo '<div class="notice notice-warning"><p>ایمیل محلی در حساب مدیر یا تنظیمات سایت وجود دارد. برای دریافت لینک بازیابی رمز، نشانی ایمیل را در <a href="' . esc_url( admin_url( 'profile.php' ) ) . '">شناسنامه</a> و <a href="' . esc_url( admin_url( 'options-general.php' ) ) . '">تنظیمات عمومی</a> بررسی کنید و ارسال ایمیل را بیازمایید.</p></div>';
    }
} );

// The four custom pages already use the device font stack.
add_filter( 'elementor/frontend/print_google_fonts', function ( $print ) {
    return is_front_page() || is_page( array_values( PAGES ) ) ? false : $print;
} );
