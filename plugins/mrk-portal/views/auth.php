<?php
namespace MRK\Portal;
defined( 'ABSPATH' ) || exit;
$required = array( 'required' => 'required' );
$new_pass = $required + array( 'minlength' => 12, 'maxlength' => 128 );
?>
<main class="auth-box-root" lang="en" dir="ltr">
    <div class="auth-card">
        <a class="brand-badge" href="<?php echo esc_url( home_url( '/' ) ); ?>">
            <span class="dot-indicator"></span><span class="brand-text">MOHAMMADREZA KHAKI</span>
        </a>
        <h1 class="mrk-heading"><?php echo esc_html( array( 'signin' => 'Sign in to your account', 'signup' => 'Start with your email', 'verify' => 'Check your email', 'complete' => 'Create your account' )[ $mode ] ); ?></h1>
        <?php if ( $open ) : ?>
        <nav class="tab-control" aria-label="Account options">
            <a href="<?php echo esc_url( mode_url( 'signin' ) ); ?>" id="tab-btn-signin" class="tab-pill<?php echo $signup ? '' : ' active'; ?>" <?php echo $signup ? '' : 'aria-current="page"'; ?>>Sign In</a>
            <a href="<?php echo esc_url( mode_url( 'signup' ) ); ?>" id="tab-btn-signup" class="tab-pill<?php echo $signup ? ' active' : ''; ?>" <?php echo $signup ? 'aria-current="page"' : ''; ?>>Sign Up</a>
        </nav>
        <?php endif; ?>
        <?php notice(); ?>
        <?php if ( ! $signup ) : ?>
        <form id="form-user-signin" class="auth-panel-form active" method="post" action="<?php echo esc_url( url( 'auth' ) ); ?>">
            <?php
            form_token( 'signin' );
            field( 'login', 'signin_user', 'Username or Email', 'text', 'username', 'Username or you@example.com', posted( 'login' ), $required + array( 'maxlength' => 254, 'autocapitalize' => 'none', 'spellcheck' => 'false' ) );
            field( 'password', 'signin_pass', 'Password', 'password', 'current-password', 'Your password', '', $required );
            ?>
            <div class="mrk-login-options">
                <label><input type="checkbox" name="mrk_remember" value="yes" <?php checked( 'yes', posted( 'remember' ) ); ?>> Remember me</label>
                <a class="mrk-lost" href="<?php echo esc_url( wp_lostpassword_url() ); ?>">Forgot password?</a>
            </div>
            <button type="submit" class="mrk-submit" data-busy="Signing in…">Sign In</button>
        </form>
        <?php elseif ( 'signup' === $mode ) : ?>
        <form id="form-user-email" class="auth-panel-form active" method="post" action="<?php echo esc_url( mode_url( 'signup' ) ); ?>">
            <?php
            form_token( 'send' );
            field( 'email', 'signup_email', 'Email Address', 'email', 'email', 'you@example.com', posted( 'email' ), $required + array( 'maxlength' => 100 ) );
            ?>
            <p class="mrk-hint">We’ll send a six-digit code to confirm your email before creating an account.</p>
            <button type="submit" class="mrk-submit" data-busy="Sending…">Send verification code</button>
            <p class="status-hint">Sign up for 10% off.</p>
        </form>
        <?php elseif ( 'verify' === $mode ) : ?>
        <p class="mrk-mail">Enter the code we sent to <bdi><?php echo esc_html( $state['email'] ); ?></bdi>. It expires in 10 minutes.</p>
        <form id="form-user-verify" class="auth-panel-form active" method="post" action="<?php echo esc_url( mode_url( 'verify' ) ); ?>">
            <?php form_token( 'verify' ); ?>
            <div class="form-row">
                <label for="mrk_code">Verification Code</label>
                <input type="text" id="mrk_code" name="mrk_code" dir="ltr" autocomplete="one-time-code" inputmode="numeric" maxlength="6" minlength="6" required pattern="[0-9۰-۹٠-٩]{6}" placeholder="000000">
            </div>
            <button type="submit" class="mrk-submit" data-busy="Verifying…">Verify email</button>
        </form>
        <form id="form-user-resend" class="mrk-resend" method="post" action="<?php echo esc_url( mode_url( 'verify' ) ); ?>">
            <input type="hidden" name="mrk_action" value="resend">
            <input type="hidden" name="mrk_nonce" value="<?php echo esc_attr( wp_create_nonce( nonce_action( 'resend' ) ) ); ?>">
            <button type="submit" data-busy="Sending…">Resend code</button>
            <a href="<?php echo esc_url( mode_url( 'signup' ) ); ?>">Change email</a>
        </form>
        <?php else : ?>
        <p class="mrk-mail">Verified email <bdi><?php echo esc_html( $state['email'] ); ?></bdi></p>
        <form id="form-user-signup" class="auth-panel-form active" method="post" action="<?php echo esc_url( mode_url( 'complete' ) ); ?>">
            <?php
            form_token( 'signup' );
            field( 'name', 'signup_name', 'Full Name', 'text', 'name', 'Your full name', posted( 'name' ), $required + array( 'minlength' => 2, 'maxlength' => 80, 'dir' => 'auto' ) );
            field( 'username', 'signup_user', 'Username', 'text', 'username', 'Choose a unique username', posted( 'username' ), $required + array(
                'minlength' => 3, 'maxlength' => 60, 'autocapitalize' => 'none', 'spellcheck' => 'false',
                'pattern' => '[A-Za-z0-9][A-Za-z0-9._\-]{2,59}', 'aria-describedby' => 'mrk-user-hint',
                'title' => 'Start with an English letter or number. Dots, hyphens and underscores are also allowed after it.',
            ) );
            ?>
            <p class="mrk-hint" id="mrk-user-hint">3–60 characters. Start with an English letter or number. You can also use dots, hyphens and underscores.</p>
            <?php
            field( 'password', 'signup_pass', 'Password', 'password', 'new-password', '12–128 characters', '', $new_pass );
            field( 'confirm', 'signup_confirm', 'Confirm Password', 'password', 'new-password', 'Repeat your password', '', $new_pass );
            ?>
            <button type="submit" class="mrk-submit" data-busy="Creating account…">Create Account</button>
            <p class="status-hint">Includes a 10% welcome discount.</p>
        </form>
        <?php endif; ?>
        <div class="footer-return">
            <a href="<?php echo esc_url( home_url( '/' ) ); ?>">← Home</a>
            <a href="<?php echo esc_url( wp_login_url( admin_url() ) ); ?>" class="mrk-wp-login">WordPress sign-in</a>
        </div>
    </div>
</main>
