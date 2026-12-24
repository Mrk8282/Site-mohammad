<?php
namespace MRK\Portal;
defined( 'ABSPATH' ) || exit;

function icon( $type ) {
    static $icons = array(
        'spark' => '<path d="M12 2v20M2 12h20M4.93 4.93l14.14 14.14M4.93 19.07l14.14-14.14"/>',
        'code' => '<path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/>',
        'crown' => '<path d="M2 5l3 13h14l3-13-6 6-4-7-4 7-6-6Z"/>',
        'design' => '<path d="M12 19l7-7 3 3-7 7-3-3zM18 13l-1.5-7.5L2 2l3.5 14.5L13 18M2 2l8 8"/><circle cx="11" cy="11" r="1.5"/>',
        'bolt' => '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8Z"/>',
        'shield' => '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
        'user' => '<circle cx="12" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>',
        'password' => '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
        'email' => '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m2 6 10 7L22 6"/>',
        'leave' => '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    );
    return '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
        . ( $icons[ $type ] ?? $icons['spark'] ) . '</svg>';
}

function avatar( $user ) {
    $value = get_user_meta( $user->ID, 'custom_avatar_icon', true );
    return is_string( $value ) && isset( ICONS[ $value ] ) ? $value : 'spark';
}

function discount( $user ) {
    return '10%' === get_user_meta( $user->ID, 'welcome_discount_applied', true );
}

function field( $key, $id, $label, $type, $autocomplete, $placeholder, $value = '', $extra = array() ) {
    $icon = 'email' === $type || 'password' === $type ? $type : 'user';
    $pass = 'password' === $type;
    ?>
    <div class="form-row field-item">
        <label for="<?php echo esc_attr( $id ); ?>"><?php echo esc_html( $label ); ?></label>
        <div class="input-wrap<?php echo $pass ? ' has-password' : ''; ?>">
            <?php echo icon( $icon ); ?>
            <input id="<?php echo esc_attr( $id ); ?>" type="<?php echo esc_attr( $type ); ?>"
                name="mrk_<?php echo esc_attr( $key ); ?>" autocomplete="<?php echo esc_attr( $autocomplete ); ?>"
                placeholder="<?php echo esc_attr( $placeholder ); ?>"
                <?php if ( ! $pass ) : ?> value="<?php echo esc_attr( $value ); ?>" <?php endif; ?>
                <?php foreach ( $extra as $attr => $setting ) { echo ' ' . esc_attr( $attr ) . '="' . esc_attr( $setting ) . '"'; } ?>>
            <?php if ( $pass ) : ?>
                <button hidden type="button" class="mrk-reveal" aria-controls="<?php echo esc_attr( $id ); ?>" aria-label="Show <?php echo esc_attr( strtolower( $label ) ); ?>" aria-pressed="false">Show</button>
            <?php endif; ?>
        </div>
    </div>
    <?php
}

function notice() {
    if ( ! empty( $GLOBALS['mrk_form_error'] ) ) {
        echo '<div class="mrk-message error" role="alert" tabindex="-1">' . esc_html( $GLOBALS['mrk_form_error'] ) . '</div>';
    } elseif ( isset( $_GET['created'] ) ) {
        echo '<div class="mrk-message" role="status">Account created. Please sign in to continue.</div>';
    }
}

add_shortcode( 'mrk_auth', function () {
    if ( ! is_page( PAGES['auth'] ) || is_user_logged_in() ) {
        return '';
    }
    $open = registration_open();
    $state = $open ? \MRK\Verification\pending() : array();
    $mode = $_GET['view'] ?? 'signin';
    if ( ! is_string( $mode ) || ! in_array( $mode, array( 'signup', 'verify', 'complete' ), true ) || ! $open ) {
        $mode = 'signin';
    } elseif ( in_array( $mode, array( 'verify', 'complete' ), true ) ) {
        if ( ! $state ) {
            $mode = 'signup';
            if ( empty( $GLOBALS['mrk_form_error'] ) ) {
                form_error( 'Your verification has expired. Enter your email to start again.' );
            }
        } else {
            $mode = empty( $state['verified'] ) ? 'verify' : 'complete';
        }
    }
    $signup = 'signin' !== $mode;
    ob_start();
    require __DIR__ . '/views/auth.php';
    return ob_get_clean();
} );

add_shortcode( 'mrk_account', function () {
    if ( ! is_page( PAGES['account'] ) || ! is_user_logged_in() ) {
        return '';
    }
    $user = wp_get_current_user();
    $selected = avatar( $user );
    ob_start();
    require __DIR__ . '/views/account.php';
    return ob_get_clean();
} );

add_shortcode( 'custom_account_pill', function () {
    if ( ! is_user_logged_in() || ! is_page() ) {
        return '<div class="mrk-offer"><span>Sign up for 10% off</span><a class="account-pill-btn guest-btn"  href="' . esc_url( url( 'auth' ) ) . '">' . icon( 'user' ) . ' Your Account</a></div>';
    }
    $user = wp_get_current_user();
    $portal = is_page( PAGES['portal'] );
    ob_start();
    ?>
    <?php if ( current_user_can( 'manage_options' ) ) : ?>
        <a class="mrk-admin-link" href="<?php echo esc_url( apply_filters( 'mrk_admin_link', admin_url() ) ); ?>">Dashboard</a>
    <?php endif; ?>
    <?php if ( ! $portal ) : ?>
        <a class="mrk-profile-shortcut" href="<?php echo esc_url( url( 'account' ) ); ?>" title="Account settings" aria-label="Account settings">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.8" aria-hidden="true"><path d="M3 6h6m4 0h8M3 12h11m4 0h3M3 18h3m4 0h11"/><circle cx="11" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="8" cy="18" r="2"/></svg>
        </a>
    <?php endif; ?>
    <div class="dynamic-island-capsule" id="user-dynamic-island">
        <a class="di-main-link" href="<?php echo esc_url( url( $portal ? 'account' : 'portal' ) ); ?>" title="<?php echo $portal ? 'Account settings' : 'My portal'; ?>">
            <span class="di-avatar-circle" id="portal-avatar-slot"><?php echo icon( avatar( $user ) ); ?></span>
            <bdi class="di-username" id="portal-user-name"><?php echo esc_html( $user->user_login ); ?></bdi>
            <?php if ( discount( $user ) ) : ?><span class="di-badge-pulse">10% OFF</span><?php endif; ?>
        </a>
        <a href="<?php echo esc_url( wp_logout_url( home_url( '/' ) ) ); ?>" class="di-logout-trigger" title="Sign out" aria-label="Sign out"><?php echo icon( 'leave' ); ?></a>
    </div>
    <?php
    return ob_get_clean();
} );

add_shortcode( 'mrk_welcome', function () {
    if ( ! is_user_logged_in() || ! is_page( PAGES['portal'] ) ) {
        return '';
    }
    $text = isset( $_GET['saved'] ) ? 'Your settings have been saved.' : 'Welcome to your portal.';
    if ( discount( wp_get_current_user() ) ) {
        $text .= ' Your 10% welcome discount is active.';
    }
    return apply_filters( 'mrk_inbox', '' ) . '<div class="portal-welcome-toast"  role="status"><span class="toast-indicator"></span><span class="toast-message">' . esc_html( $text ) . '</span></div>'
        . '<nav class="mrk-portal-nav" aria-label="Your portal"><a href="' . esc_url( url( 'account' ) ) . '">Account settings</a> <a href="' . esc_url( home_url( '/' ) ) . '">Home</a></nav>';
} );

add_shortcode( 'mrk_services', function () {
    $slides = array(
        array( 30, 'Web Engineering', 'Modern & Responsive Web Systems', 'Crafting ultra-fast, robust, and search-optimized web applications tailored to contemporary design paradigms.' ),
        array( 31, 'Motion & Graphic Design', 'Commercial Teasers & Motion', 'Directing high-impact promotional teasers, 2D/3D motion pieces, and brand identity visuals for client growth.' ),
        array( 32, 'Application Engineering', 'Mobile App Development', 'Developing scalable, secure, and native-feeling mobile solutions built with leading-edge cross-platform stacks.' ),
    );
    ob_start();
    require __DIR__ . '/views/services.php';
    return ob_get_clean();
} );
