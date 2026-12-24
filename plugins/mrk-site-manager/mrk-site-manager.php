<?php
/**
 * Plugin Name: MRK Site Manager
 * Description: Site administration, account controls, presence, private announcements and access rules.
 * Version: 1.0.0
 * Requires PHP: 7.4
 * License: GPL-2.0-or-later
 */
namespace MRK\Manager;
defined( 'ABSPATH' ) || exit;

const WINDOW = 300;
const CAP = 'manage_options';

function panel() {
    return admin_url( 'admin.php?page=mrk-control' );
}
add_filter( 'mrk_admin_link', __NAMESPACE__ . '\panel' );
add_filter( 'login_redirect', function ( $target, $request, $user ) {
    if ( $user instanceof \WP_User && user_can( $user, CAP ) &&
        ( ! $request || $target === admin_url() || 'wp-admin/' === $request ) ) {
        return panel();
    }
    return $target;
}, 80, 3 );

add_action( 'init', function () {
    register_post_type( 'mrk_bulletin', array(
        'public' => false, 'show_ui' => false, 'show_in_rest' => false, 'rewrite' => false,
        'exclude_from_search' => true, 'publicly_queryable' => false, 'delete_with_user' => true,
        'supports' => array( 'title', 'editor', 'author' ),
    ) );
} );

function blocked( $id ) {
    return '1' === get_user_meta( $id, '_mrk_suspended', true );
}
add_filter( 'authenticate', function ( $user ) {
    if ( $user instanceof \WP_User && blocked( $user->ID ) && ! user_can( $user, CAP ) ) {
        return new \WP_Error( 'mrk_paused', 'This account has been suspended. Please contact the site owner.' );
    }
    return $user;
}, PHP_INT_MAX );
add_filter( 'determine_current_user', function ( $id ) {
    return $id && blocked( $id ) && ! user_can( $id, CAP ) ? 0 : $id;
}, 100 );

function session_live( $id ) {
    return (bool) \WP_Session_Tokens::get_instance( $id )->get_all();
}
function seen( $id ) {
    return (int) get_user_meta( $id, '_mrk_seen', true );
}
function online( $id ) {
    return ! blocked( $id ) && seen( $id ) > time() - WINDOW && session_live( $id );
}

function pulse() {
    $id = get_current_user_id();
    if ( $id && seen( $id ) < time() - 40 ) {
        update_user_meta( $id, '_mrk_seen', time() );
    }
}
add_action( 'template_redirect', __NAMESPACE__ . '\pulse', 0 );
add_action( 'admin_init', function () {
    if ( ! wp_doing_ajax() ) {
        pulse();
    }
} );
function record_login( $user ) {
    if ( ! blocked( $user->ID ) ) {
        update_user_meta( $user->ID, '_mrk_login', time() );
        update_user_meta( $user->ID, '_mrk_seen', time() );
    }
}
add_action( 'two_factor_user_authenticated', __NAMESPACE__ . '\record_login' );
add_action( 'wp_login', function ( $login, $user ) {
    if ( ! is_callable( array( 'Two_Factor_Core', 'is_user_using_two_factor' ) ) || ! \Two_Factor_Core::is_user_using_two_factor( $user->ID ) ) {
        record_login( $user );
    }
}, PHP_INT_MAX, 2 );
add_action( 'wp_logout', function ( $id ) {
    if ( ! session_live( $id ) ) {
        delete_user_meta( $id, '_mrk_seen' );
    }
} );
add_action( 'wp_ajax_mrk_pulse', function () {
    check_ajax_referer( 'mrk_pulse', 'nonce' );
    pulse();
    wp_send_json_success();
} );

function load_pulse() {
    if ( ! is_user_logged_in() ) {
        return;
    }
    wp_enqueue_script( 'mrk-pulse', plugin_dir_url( __FILE__ ) . 'pulse.js', array(), '1.0', true );
    wp_localize_script( 'mrk-pulse', 'mrkPresence', array( 'url' => admin_url( 'admin-ajax.php' ), 'nonce' => wp_create_nonce( 'mrk_pulse' ) ) );
}
add_action( 'wp_enqueue_scripts', __NAMESPACE__ . '\load_pulse' );
add_action( 'admin_enqueue_scripts', __NAMESPACE__ . '\load_pulse' );

add_action( 'admin_menu', function () {
    $screen = add_menu_page( 'مدیریت سایت', 'مدیریت سایت', CAP, 'mrk-control', __NAMESPACE__ . '\dashboard', 'dashicons-groups', 3 );
    add_action( 'load-' . $screen, function () {
        wp_enqueue_style( 'mrk-manager', plugin_dir_url( __FILE__ ) . 'manager.css', array(), '1.0' );
        wp_enqueue_script( 'mrk-roster', plugin_dir_url( __FILE__ ) . 'roster.js', array(), '1.0', true );
    } );
} );
add_action( 'wp_dashboard_setup', function () {
    if ( current_user_can( CAP ) ) {
        wp_add_dashboard_widget( 'mrk_status', 'مدیریت کاربران سایت', function () {
            echo '<p>کاربران آنلاین، آخرین ورود، مدیریت حساب و پیام‌های گروهی</p><a class="button button-primary" href="' . esc_url( panel() ) . '">باز کردن پنل مدیریت</a>';
        } );
    }
} );

function finish( $status ) {
    wp_safe_redirect( add_query_arg( 'notice', $status, panel() ), 303 );
    exit;
}

function allowed_target( $user ) {
    return $user instanceof \WP_User && $user->ID !== get_current_user_id()
        && ! user_can( $user, CAP ) && current_user_can( 'edit_user', $user->ID )
        && in_array( 'subscriber', (array) $user->roles, true );
}
function param( $name ) {
    return isset( $_POST[ $name ] ) && is_string( $_POST[ $name ] ) ? wp_unslash( $_POST[ $name ] ) : '';
}
function token( $operation, $id = 0 ) {
    echo '<input type="hidden" name="action" value="mrk_control">';
    echo '<input type="hidden" name="operation" value="' . esc_attr( $operation ) . '">';
    echo '<input type="hidden" name="target" value="' . (int) $id . '">';
    echo '<input type="hidden" name="_wpnonce" value="' . esc_attr( wp_create_nonce( 'mrk_control_' . $operation . '_' . $id ) ) . '">';
}

add_action( 'admin_post_mrk_control', function () {
    if ( 'POST' !== $_SERVER['REQUEST_METHOD'] || ! current_user_can( CAP ) || ! current_user_can( 'list_users' ) ) {
        wp_die( 'Access denied.', '', array( 'response' => 403 ) );
    }
    $op = sanitize_key( param( 'operation' ) );
    $id = absint( param( 'target' ) );
    check_admin_referer( 'mrk_control_' . $op . '_' . $id );
    if ( 'send' === $op ) {
        $title = sanitize_text_field( param( 'subject' ) );
        $body  = sanitize_textarea_field( param( 'body' ) );
        $audience = param( 'audience' );
        if ( ! in_array( $audience, array( 'all', 'selected' ), true ) || '' === $title || '' === $body || mb_strlen( $title ) > 100 || mb_strlen( $body ) > 2000 ) {
            finish( 'invalid' );
        }
        $ids = array();
        if ( 'selected' === $audience ) {
            $ids = array_values( array_unique( array_map( 'absint', (array) ( $_POST['recipients'] ?? array() ) ) ) );
            if ( ! $ids || count( $ids ) > 100 ) {
                finish( 'select' );
            }
            foreach ( $ids as $uid ) {
                if ( ! allowed_target( get_userdata( $uid ) ) ) {
                    finish( 'invalid' );
                }
            }
        }
        global $wpdb;
        $last_id = (int) $wpdb->get_var( "SELECT MAX(ID) FROM $wpdb->users" );
        // Default deny if a message is missing the audience metadata.
        $note = wp_insert_post( wp_slash( array(
            'post_type' => 'mrk_bulletin', 'post_status' => 'publish',
            'post_title' => $title, 'post_content' => $body, 'post_author' => get_current_user_id(),
            'comment_status' => 'closed', 'ping_status' => 'closed',
            'meta_input' => array( '_mrk_delivery' => array( 'to' => $audience, 'max' => $last_id, 'ids' => $ids ) ),
        ) ), true );
        finish( is_wp_error( $note ) || ! $note ? 'invalid' : 'sent' );
    }
    if ( 'withdraw' === $op && 'mrk_bulletin' === get_post_type( $id ) ) {
        finish( wp_trash_post( $id ) ? 'withdrawn' : 'invalid' );
    }
    $user = get_userdata( $id );
    if ( ! allowed_target( $user ) || ! in_array( $op, array( 'resume', 'pause', 'end' ), true ) ) {
        finish( 'invalid' );
    }
    if ( 'resume' === $op ) {
        delete_user_meta( $id, '_mrk_suspended' );
        finish( 'resumed' );
    }
    if ( 'pause' === $op ) {
        update_user_meta( $id, '_mrk_suspended', '1' );
    }
    \WP_Session_Tokens::get_instance( $id )->destroy_all();
    delete_user_meta( $id, '_mrk_seen' );
    finish( 'pause' === $op ? 'paused' : 'ended' );
} );

function notes( $page = 1, $limit = 10 ) {
    return new \WP_Query( array( 'post_type' => 'mrk_bulletin', 'post_status' => 'publish', 'posts_per_page' => $limit,
        'paged' => $page, 'orderby' => 'ID', 'order' => 'DESC', 'ignore_sticky_posts' => true ) );
}

add_filter( 'mrk_inbox', function ( $content ) {
    $user = wp_get_current_user();
    if ( ! $user->exists() || ! in_array( 'subscriber', (array) $user->roles, true ) ) {
        return $content;
    }
    $items = array();
    $page = 0;
    do {
        $messages = notes( ++$page, 50 );
        foreach ( $messages->posts as $post ) {
            $delivery = get_post_meta( $post->ID, '_mrk_delivery', true );
            if ( ! is_array( $delivery ) ) {
                continue;
            }
            if ( ( 'all' === $delivery['to'] && $user->ID <= $delivery['max'] ) ||
                ( 'selected' === $delivery['to'] && in_array( $user->ID, $delivery['ids'], true ) ) ) {
                $items[] = '<article><strong dir="auto">' . esc_html( $post->post_title ) . '</strong><time>' .
                    esc_html( get_the_date( 'Y-m-d', $post ) ) . '</time><p dir="auto">' . nl2br( esc_html( $post->post_content ) ) . '</p></article>';
            }
        }
    } while ( $page < $messages->max_num_pages );
    if ( ! $items ) {
        return $content;
    }
    return $content . '<details class="mrk-inbox"><summary>Messages (' . count( $items ) . ')</summary><div>' . implode( '', $items ) . '</div></details>';
} );

function dashboard() {
    if ( ! current_user_can( CAP ) || ! current_user_can( 'list_users' ) ) {
        wp_die( 'Access denied.', '', array( 'response' => 403 ) );
    }
    require __DIR__ . '/dashboard.php';
}
require_once __DIR__ . '/security.php';

add_action( 'load-index.php', function () {
    if ( 'GET' === $_SERVER['REQUEST_METHOD'] && ! $_GET && current_user_can( CAP ) && ! is_network_admin() && ! is_user_admin() ) {
        wp_safe_redirect( panel() );
        exit;
    }
} );
