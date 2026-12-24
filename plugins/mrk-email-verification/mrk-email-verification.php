<?php
/**
 * Plugin Name: MRK Email Verification
 * Description: Verify a guest's mailbox before allowing a new subscriber account in MRK Member Portal.
 * Version: 1.0.0
 * Requires PHP: 7.4
 * License: GPL-2.0-or-later
 */
namespace MRK\Verification;
defined( 'ABSPATH' ) || exit;

use function MRK\Portal\{posted,guest_session,form_error,over_limit,mode_url,go};

const TTL = 600;
const RETRY = 60;
const MAX_ATTEMPTS = 5;

// Never fall back to a public unverified registration form if the UI plugin is disabled.
add_action( 'login_form_register', function () {
    if ( ! function_exists( 'MRK\Portal\mode_url' ) ) {
        wp_die( 'Registration is temporarily unavailable.', '', array( 'response' => 503 ) );
    }
}, 0 );

function state_key() {
    return 'mrk_email_' . wp_hash( guest_session(), 'nonce' );
}

function pending() {
    $data = get_transient( state_key() );
    if ( ! is_array( $data ) || empty( $data['email'] ) || ( $data['expires'] ?? 0 ) <= time() ) {
        return array();
    }
    return $data;
}

function verified_email() {
    $data = pending();
    return ! empty( $data['verified'] ) ? $data['email'] : '';
}

function consume() {
    return delete_transient( state_key() );
}

function digest( $code, $salt ) {
    return hash_hmac( 'sha256', state_key() . '|' . $salt . '|' . $code, wp_salt( 'auth' ) );
}

function send_code( $resend = false ) {
    $state = pending();
    $email = $resend ? ( $state['email'] ?? '' ) : trim( posted( 'email' ) );
    if ( $resend && ( ! $state || ! empty( $state['verified'] ) ) ) {
        form_error( 'The request has expired. Enter your email again.' );
        return;
    }
    if ( strlen( $email ) > 100 || ! is_email( $email ) || sanitize_email( $email ) !== $email ) {
        form_error( 'Enter a valid email address.' );
        return;
    }
    if ( email_exists( $email ) || username_exists( $email ) ) {
        form_error( 'That email is unavailable. Try signing in or resetting your password.' );
        return;
    }
    $key = 'mrk_mail_' . wp_hash( strtolower( $email ), 'nonce' );
    $tries = (int) get_transient( $key );
    if ( get_transient( $key . '_cooldown' ) ) {
        form_error( 'Please wait one minute before requesting another code.' );
        return;
    }
    if ( $tries >= 5 ) {
        form_error( 'Email limit reached. Try again in an hour.' );
        return;
    }
    if ( over_limit( 'mail', 15 ) ) {
        return;
    }
    $code = str_pad( (string) random_int( 0, 999999 ), 6, '0', STR_PAD_LEFT );
    $salt = wp_generate_password( 32, false );
    $data = array(
        'email' => $email, 'salt' => $salt, 'hash' => digest( $code, $salt ),
        'expires' => time() + TTL, 'tries' => 0, 'verified' => false,
    );
    set_transient( $key, $tries + 1, HOUR_IN_SECONDS );
    set_transient( $key . '_cooldown', 1, RETRY );
    $body = "Your sign-up code is {$code}\n\nIt expires in 10 minutes. Enter it only in the browser where you started registration. Do not share it. If this was not you, ignore this message.\n\nMohammadreza Khaki\n" . home_url( '/' );
    $sent = wp_mail( $email, 'Your verification code | Mohammadreza Khaki', $body, array( 'Content-Type: text/plain; charset=UTF-8' ) );
    if ( ! $sent ) {
        form_error( 'We could not send a code. Please try again later or contact the site owner.' );
        return;
    }
    if ( ! set_transient( state_key(), $data, TTL ) ) {
        form_error( 'Could not save your request. Please try again later.' );
        return;
    }
    go( mode_url( 'verify' ) );
}

function verify() {
    $state = pending();
    if ( ! $state || ! empty( $state['verified'] ) ) {
        form_error( 'This code has expired or was already used. Please start again.' );
        return;
    }
    $code = strtr( trim( posted( 'code' ) ), array_combine(
        preg_split( '//u', '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', -1, PREG_SPLIT_NO_EMPTY ),
        str_split( '01234567890123456789' )
    ) );
    if ( ! preg_match( '/^[0-9]{6}$/D', $code ) || ! hash_equals( $state['hash'], digest( $code, $state['salt'] ) ) ) {
        ++$state['tries'];
        if ( $state['tries'] >= MAX_ATTEMPTS ) {
            consume();
            form_error( 'Too many incorrect codes. Start again with a new code.' );
            return;
        }
        set_transient( state_key(), $state, max( 1, $state['expires'] - time() ) );
        form_error( 'Incorrect code. Check your email and try again.' );
        return;
    }
    // A verified, time-limited ticket contains only the address. No reusable code or password.
    $verified = array( 'email' => $state['email'], 'verified' => true, 'expires' => time() + TTL );
    if ( ! set_transient( state_key(), $verified, TTL ) ) {
        form_error( 'Please try again.' );
        return;
    }
    go( mode_url( 'complete' ) );
}
