<?php
namespace MRK\Portal;
defined( 'ABSPATH' ) || exit;
$changing = '' !== posted( 'new_password' ) || '' !== posted( 'confirm' ) || ( isset( $_POST['mrk_username'] ) && posted( 'username' ) !== $user->user_login );
?>
<main id="user-mgmt-portal" lang="en" dir="ltr">
    <div class="mgmt-card">
        <div class="mgmt-header">
            <div class="avatar-stage">
                <div id="current-avatar-preview" class="avatar-preview-box"><?php echo icon( $selected ); ?></div>
                <span class="online-indicator"></span>
            </div>
            <h1 id="mgmt-user-title" class="user-greeting" dir="auto"><?php echo esc_html( $user->display_name ?: $user->user_login ); ?></h1>
            <p class="user-desc">Username <bdi><?php echo esc_html( $user->user_login ); ?></bdi></p>
            <?php if ( discount( $user ) ) : ?><div class="discount-pill">★ 10% WELCOME DISCOUNT</div><?php endif; ?>
        </div>
        <?php notice(); ?>
        <form id="profile-update-form" method="post" action="<?php echo esc_url( url( 'account' ) ); ?>">
            <?php form_token( 'profile' ); ?>

            <fieldset class="mrk-choices">
                <legend class="sec-label">Choose Profile Graphic</legend>
                <div class="icon-selector-wrapper">
                    <div class="icon-selector-grid">
                        <?php foreach ( ICONS as $value => $title ) : ?>
                        <label class="icon-option" title="<?php echo esc_attr( $title ); ?>">
                            <input type="radio" name="mrk_icon" aria-label="<?php echo esc_attr( $title ); ?>" value="<?php echo esc_attr( $value ); ?>" <?php checked( $selected, $value ); ?>>
                            <span class="icon-tile"><?php echo icon( $value ); ?></span>
                        </label>
                        <?php endforeach; ?>
                    </div>
                </div>
            </fieldset>
            <?php field( 'display_name', 'mgmt_name', 'Display Name', 'text', 'nickname', 'Your display name', $user->display_name, array( 'minlength' => 2, 'maxlength' => 80, 'required' => 'required', 'dir' => 'auto' ) ); ?>
            <details class="mrk-change" <?php echo $changing ? 'open' : ''; ?>>
                <summary><?php echo member_only( $user ) ? 'Change username or password' : 'Change password'; ?></summary>
                <?php
                if ( member_only( $user ) ) {
                    field( 'username', 'mgmt_username', 'Sign-in Username', 'text', 'username', 'Username', $user->user_login, array( 'required' => 'required', 'maxlength' => 60, 'autocapitalize' => 'none', 'spellcheck' => 'false' ) );
                }
                field( 'current_password', 'mgmt_current', 'Current Password', 'password', 'current-password', 'Your current password' );
                field( 'new_password', 'mgmt_pass', 'New Password (optional)', 'password', 'new-password', '12–128 characters', '', array( 'minlength' => 12, 'maxlength' => 128 ) );
                field( 'confirm', 'mgmt_confirm', 'Confirm New Password', 'password', 'new-password', 'Repeat your new password', '', array( 'minlength' => 12, 'maxlength' => 128 ) );
                ?>
                <p class="mrk-hint">Enter your current password to change your login details. Leave both new password fields blank to keep your password. Changing your login details signs you out on other devices.</p>
            </details>
            <button type="submit" id="mgmt-save-btn" class="mgmt-btn" data-busy="Saving…">Save Changes</button>
        </form>
        <nav class="mgmt-links-footer" aria-label="Account links">
            <a href="<?php echo esc_url( url( 'portal' ) ); ?>" class="f-link">← Return to Portal</a>
            <span class="sep">•</span>
            <a href="<?php echo esc_url( wp_logout_url( home_url( '/' ) ) ); ?>" class="f-link logout">Sign Out</a>
        </nav>
    </div>
</main>
