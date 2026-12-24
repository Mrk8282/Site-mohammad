<?php
namespace MRK\Portal;
defined( 'ABSPATH' ) || exit;

function posted( $name ) {
    $value = $_POST[ 'mrk_' . $name ] ?? '';
    return is_string( $value ) ? wp_unslash( $value ) : '';
}

// wp-login.php, the editor and the core reset form pass WordPress-slashed
// password fields. Match that convention once, after validating the raw input.
function wp_form_password( $input ) {
    return wp_slash( $input );
}

function length( $value ) {
    return mb_strlen( $value, 'UTF-8' );
}

function valid_new_password( $value ) {
    return $value === trim( $value ) && length( $value ) >= 12 && length( $value ) <= 128
        && ! preg_match( '/[\x00-\x1f\x7f]/', $value );
}

// Tie guest form nonces to one browser. No credentials or personal data in this cookie.
function guest_session() {
    $key = 'mrk_visit_' . COOKIEHASH;
    $token = $_COOKIE[ $key ] ?? '';
    if ( ! is_string( $token ) || ! preg_match( '/^[a-zA-Z0-9]{40}$/D', $token ) ) {
        $token = wp_generate_password( 40, false );
        setcookie( $key, $token, array(
            'path' => COOKIEPATH ?: '/', 'secure' => is_ssl(), 'httponly' => true, 'samesite' => 'Lax',
        ) );
        $_COOKIE[ $key ] = $token;
    }
    return $token;
}

function nonce_action( $action ) {
    return 'mrk_form_' . $action . '_' . ( is_user_logged_in() ? get_current_user_id() : guest_session() );
}

function form_token( $action ) {
    echo '<input type="hidden" name="mrk_action" value="' . esc_attr( $action ) . '">';
    wp_nonce_field( nonce_action( $action ), 'mrk_nonce', false );
}

function form_error( $message ) {
    $GLOBALS['mrk_form_error'] = $message;
}

function attempts_key( $scope ) {
    $subject = 'password' === $scope ? get_current_user_id() : ( $_SERVER['REMOTE_ADDR'] ?? 'unknown' );
    return 'mrk_' . $scope . '_' . wp_hash( (string) $subject );
}

function over_limit( $scope, $max ) {
    $key = attempts_key( $scope );
    $tries = (int) get_transient( $key );
    if ( $tries >= $max ) {
        form_error( 'Too many attempts. Please wait 15 minutes and try again.' );
        return true;
    }
    set_transient( $key, $tries + 1, 15 * MINUTE_IN_SECONDS );
    return false;
}

function registration_open() {
    return get_option( 'users_can_register' ) && ! is_multisite() &&
        function_exists( 'MRK\Verification\verified_email' );
}

function valid_username( $login ) {
    return preg_match( '/^[A-Za-z0-9][A-Za-z0-9._-]{2,59}$/D', $login ) &&
        validate_username( $login ) && sanitize_user( $login, true ) === $login &&
        ! in_array( strtolower( $login ), array_map( 'strtolower', (array) apply_filters( 'illegal_user_logins', array() ) ), true );
}

// Serialize verification for each browser, and registration/rename mutations across workers.
function guard( $resource ) {
    global $wpdb;
    $name = 'mrk_' . substr( wp_hash( $wpdb->users . ':' . $resource ), 0, 40 );
    if ( '1' !== (string) $wpdb->get_var( $wpdb->prepare( 'SELECT GET_LOCK(%s, 3)', $name ) ) ) {
        form_error( 'Another request is still in progress. Please retry in a moment.' );
        return false;
    }
    add_action( 'shutdown', function () use ( $wpdb, $name ) {
        $wpdb->get_var( $wpdb->prepare( 'SELECT RELEASE_LOCK(%s)', $name ) );
    } );
    return true;
}

function submit_form( $page ) {
    $action = posted( 'action' );
    $allowed = 'auth' === $page && ! is_user_logged_in()
        ? array( 'signin', 'signup', 'send', 'verify', 'resend' )
        : ( 'account' === $page && is_user_logged_in() ? array( 'profile' ) : array() );
    if ( ! in_array( $action, $allowed, true ) || ! wp_verify_nonce( posted( 'nonce' ), nonce_action( $action ) ) ) {
        form_error( 'This form expired. Enable cookies, refresh the page and try again.' );
        return;
    }
    if ( 'profile' === $action ) {
        save_profile();
        return;
    }
    if ( 'signin' === $action ) {
        sign_in( trim( posted( 'login' ) ), posted( 'password' ), 'yes' === posted( 'remember' ) );
        return;
    }
    if ( ! registration_open() ) {
        form_error( 'Registration is currently closed.' );
        return;
    }
    if ( ! guard( guest_session() ) ) {
        return;
    }
    if ( 'signup' === $action ) {
        signup();
    } elseif ( 'verify' === $action ) {
        \MRK\Verification\verify();
    } else {
        $address = 'resend' === $action ? ( \MRK\Verification\pending()['email'] ?? '' ) : trim( posted( 'email' ) );
        if ( guard( 'mail-' . strtolower( $address ) ) ) {
            \MRK\Verification\send_code( 'resend' === $action );
        }
    }
}

function sign_in( $login, $password, $remember, $new_id = 0 ) {
    if ( '' === $login || '' === $password || strlen( $password ) > 4096 || strlen( $login ) > 254 ) {
        form_error( 'Enter your username or email and password.' );
        return;
    }
    // Core handles password checks, secure cookies, lockouts and other authentication filters.
    $user = wp_signon( array(
        'user_login' => $login, 'user_password' => wp_form_password( $password ), 'remember' => $remember,
    ) );
    if ( is_wp_error( $user ) ) {
        if ( $new_id ) {
            go( add_query_arg( 'created', '1', url( 'auth' ) ) );
        }
        form_error( 'Sign-in failed. Check your details. After repeated attempts, wait and try again or use WordPress sign-in.' );
        return;
    }
    wp_set_current_user( $user->ID );
    go( destination( $user ) );
}

function signup() {
    $email = \MRK\Verification\verified_email();
    if ( '' === $email ) {
        form_error( 'Verify your email before creating an account.' );
        return;
    }
    if ( over_limit( 'signup', 15 ) || ! guard( 'identity' ) ) {
        return;
    }
    $name  = sanitize_text_field( trim( posted( 'name' ) ) );
    $login = trim( posted( 'username' ) );

    $pass  = posted( 'password' );
    if ( length( $name ) < 2 || length( $name ) > 80 ) {
        form_error( 'Enter a name between 2 and 80 characters.' );
        return;
    }
    if ( ! valid_username( $login ) ) {
        form_error( 'Use 3–60 English letters, numbers, dots, underscores or hyphens. Start with a letter or number.' );
        return;
    }
    if ( strlen( $email ) > 100 || ! is_email( $email ) || sanitize_email( $email ) !== $email ) {
        form_error( 'Enter a valid email address.' );
        return;
    }
    if ( ! valid_new_password( $pass ) ) {
        form_error( 'Use 12 to 128 characters with no spaces at the beginning or end.' );
        return;
    }
    if ( $pass !== posted( 'confirm' ) ) {
        form_error( 'The two passwords do not match.' );
        return;
    }
    if ( username_exists( $login ) ) {
        form_error( 'That username is taken. Please choose another one.' );
        return;
    }
    if ( email_exists( $email ) || username_exists( $email ) ) {
        form_error( 'That email is unavailable. Try signing in or resetting your password.' );
        return;
    }
    $checks = apply_filters( 'registration_errors', new \WP_Error(), $login, $email );
    if ( is_wp_error( $checks ) && $checks->has_errors() ) {
        form_error( 'Registration could not be completed. Please check the details or contact the site owner.' );
        return;
    }
    $id = wp_insert_user( array(
        'user_login' => $login,
        'user_pass' => wp_form_password( $pass ),
        'user_email' => wp_slash( $email ),
        'display_name' => wp_slash( $name ),
        'first_name' => wp_slash( $name ),
        'role' => 'subscriber',
        'meta_input' => array( 'custom_avatar_icon' => 'spark', 'welcome_discount_applied' => '10%', 'mrk_verified_at' => time(), 'mrk_verified_address' => wp_hash( strtolower( $email ) ) ),
    ) );
    if ( ! $id || is_wp_error( $id ) ) {
        form_error( 'Could not create the account. Check the email and username or choose a different username.' );
        return;
    }
    \MRK\Verification\consume();
    sign_in( $login, $pass, false, $id );
}

function save_profile() {
    $user = wp_get_current_user();
    if ( ! $user->exists() || ! current_user_can( 'edit_user', $user->ID ) ) {
        form_error( 'You do not have permission to change this account.' );
        return;
    }
    $name = sanitize_text_field( trim( posted( 'display_name' ) ) );
    $icon = posted( 'icon' );
    if ( length( $name ) < 2 || length( $name ) > 80 || ! isset( ICONS[ $icon ] ) ) {
        form_error( 'Choose a graphic and enter a display name between 2 and 80 characters.' );
        return;
    }
    $login = isset( $_POST['mrk_username'] ) ? trim( posted( 'username' ) ) : $user->user_login;
    $rename = $login !== $user->user_login;
    if ( $rename ) {
        if ( ! member_only( $user ) || ! valid_username( $login ) ) {
            form_error( 'Choose a valid username with 3–60 English letters, numbers, dots, underscores or hyphens.' );
            return;
        }
        if ( ! guard( 'identity' ) ) {
            return;
        }
        $owner = username_exists( $login );
        if ( $owner && (int) $owner !== $user->ID ) {
            form_error( 'That username is taken. Please choose another one.' );
            return;
        }
    }
    $data = array( 'ID' => $user->ID, 'display_name' => wp_slash( $name ) );
    $pass = posted( 'new_password' );
    $changing = '' !== $pass || '' !== posted( 'confirm' );
    if ( $changing ) {
        if ( ! valid_new_password( $pass ) ) {
            form_error( 'Use 12 to 128 characters with no spaces at the beginning or end.' );
            return;
        }
        if ( $pass !== posted( 'confirm' ) ) {
            form_error( 'The two passwords do not match.' );
            return;
        }
    }
    if ( $rename || $changing ) {
        if ( over_limit( 'password', 5 ) ) {
            return;
        }
        $old = posted( 'current_password' );
        if ( '' === $old || ! wp_check_password( wp_form_password( $old ), $user->user_pass, $user->ID ) ) {
            form_error( 'Your current password is incorrect. No changes were saved.' );
            return;
        }
        delete_transient( attempts_key( 'password' ) );
    }
    if ( $changing ) {
        if ( $old === $pass ) {
            form_error( 'Your new password must differ from the current password.' );
            return;
        }
        $data['user_pass'] = wp_form_password( $pass );
    }
    // Core intentionally leaves user_login untouched on update. Change that one
    // column under a lock, keeping the account ID and author URL stable.
    if ( $rename ) {
        global $wpdb;
        $changed = $wpdb->update( $wpdb->users, array( 'user_login' => $login, 'user_activation_key' => '' ),
            array( 'ID' => $user->ID, 'user_login' => $user->user_login ) );
        if ( 1 !== $changed ) {
            form_error( 'Could not change your username. Reload the page and try again.' );
            return;
        }
        clean_user_cache( $user );
    }
    $saved = wp_update_user( $data );
    if ( is_wp_error( $saved ) ) {
        if ( $rename ) {
            $fresh = get_userdata( $user->ID );
            $wpdb->update( $wpdb->users, array( 'user_login' => $user->user_login ), array( 'ID' => $user->ID ) );
            clean_user_cache( $fresh );
        }
        form_error( 'Could not save your profile. Review the fields and try again.' );
        return;
    }
    update_user_meta( $user->ID, 'custom_avatar_icon', $icon );
    if ( $rename ) {
        \WP_Session_Tokens::get_instance( $user->ID )->destroy_all();
        wp_clear_auth_cookie();
        wp_set_auth_cookie( $user->ID, false );
    } elseif ( $changing ) {
        // wp_update_user refreshed the current session cookie. Revoke the other sessions.
        wp_destroy_other_sessions();
    }
    go( add_query_arg( 'saved', '1', url( 'portal' ) ) );
}
