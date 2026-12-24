<?php
namespace MRK\Manager;
defined( 'ABSPATH' ) || exit;
$notices = array( 'sent' => 'پیام در صندوق کاربران قرار گرفت.', 'withdrawn' => 'پیام پس گرفته شد.', 'resumed' => 'حساب فعال شد.',
    'ended' => 'نشست‌های این کاربر بسته شد.', 'paused' => 'حساب تعلیق و نشست‌های آن بسته شد.', 'select' => 'یک تا صد نفر را انتخاب کنید.',
    'invalid' => 'عملیات انجام نشد. اطلاعات و دسترسی را بررسی کنید.' );
$notice = isset( $_GET['notice'] ) && is_string( $_GET['notice'] ) ? sanitize_key( $_GET['notice'] ) : '';
$pg = max( 1, (int) ( $_GET['users_page'] ?? 1 ) );
$messages_page = max( 1, (int) ( $_GET['notes_page'] ?? 1 ) );
$view = isset( $_GET['filter'] ) && is_string( $_GET['filter'] ) ? sanitize_key( $_GET['filter'] ) : '';
$term = isset( $_GET['q'] ) && is_string( $_GET['q'] ) ? sanitize_text_field( wp_unslash( $_GET['q'] ) ) : '';
$recent = get_users( array( 'meta_key' => '_mrk_seen', 'meta_value' => time() - WINDOW,
    'meta_compare' => '>', 'meta_type' => 'NUMERIC', 'fields' => 'ID' ) );
$active = array_filter( array_map( 'intval', $recent ), __NAMESPACE__ . '\online' );
$counts = count_users();
$args = array( 'number' => 25, 'paged' => $pg, 'orderby' => 'ID', 'order' => 'DESC', 'count_total' => true );
if ( $term ) {
    $args['search'] = '*' . $term . '*';
    $args['search_columns'] = array( 'user_login', 'user_email', 'display_name' );
}
if ( 'live' === $view ) {
    $args['include'] = $active ? $active : array( 0 );
} elseif ( 'paused' === $view ) {
    $args['meta_key'] = '_mrk_suspended';
    $args['meta_value'] = '1';
}
$users = new \WP_User_Query( $args );
$feed = notes( $messages_page );
$endpoint = admin_url( 'admin-post.php' );
$stamp = static function ( $time ) {
    return $time ? wp_date( 'Y/m/d H:i', $time ) : '—';
};
$button = static function ( $op, $id, $label ) use ( $endpoint ) {
    echo '<form method="post" class="mrk-line" action="' . esc_url( $endpoint ) . '">';
    token( $op, $id );
    echo '<button class="button button-small" type="submit">' . esc_html( $label ) . '</button></form>';
};
$pages = static function ( $key, $count, $current ) {
    if ( $count < 2 ) { return; }
    echo '<nav class="mrk-paging">' . wp_kses_post( paginate_links( array(
        'base' => add_query_arg( $key, '%#%', remove_query_arg( 'notice' ) ),
        'format' => '', 'total' => $count, 'current' => $current,
    ) ) ) . '</nav>';
};
?>
<div class="wrap mrk-desk" dir="rtl" lang="fa">
    <h1>مدیریت سایت</h1>
    <p>افراد آنلاین در پنج دقیقهٔ اخیر در سایت فعالیت داشته‌اند و نشست معتبر دارند. زمان‌ها با منطقهٔ زمانی وردپرس نمایش داده می‌شوند.</p>
    <?php if ( isset( $notices[ $notice ] ) ) : ?>
        <div class="notice <?php echo in_array( $notice, array( 'invalid', 'select' ), true ) ? 'notice-error' : 'notice-success'; ?>"><p><?php echo esc_html( $notices[ $notice ] ); ?></p></div>
    <?php endif; ?>
    <nav class="mrk-tabs">
        <a href="<?php echo esc_url( panel() ); ?>">همهٔ حساب‌ها <b><?php echo (int) $counts['total_users']; ?></b></a>
        <a href="<?php echo esc_url( add_query_arg( 'filter', 'live', panel() ) ); ?>">آنلاین <b><?php echo count( $active ); ?></b></a>
        <a href="<?php echo esc_url( add_query_arg( 'filter', 'paused', panel() ) ); ?>">تعلیق‌شده‌ها</a>
        <a href="#mrk-compose">پیام گروهی</a>
        <a href="<?php echo esc_url( admin_url( 'index.php?wp_dashboard=1' ) ); ?>">پیشخوان وردپرس</a>
        <a href="<?php echo esc_url( home_url( '/' ) ); ?>">نمایش سایت</a>
        <a href="<?php echo esc_url( admin_url( 'profile.php' ) ); ?>">ورود دومرحله‌ای و شناسنامه</a>
    </nav>
    <div class="mrk-paper">
    <form method="get" class="mrk-search">
        <input type="hidden" name="page" value="mrk-control">
        <input type="hidden" name="filter" value="<?php echo esc_attr( $view ); ?>">
        <input type="search" name="q" value="<?php echo esc_attr( $term ); ?>" aria-label="جست‌وجوی کاربر" placeholder="نام کاربری، نام یا ایمیل">
        <button class="button" type="submit">جست‌وجو</button>
        <a class="button" href="<?php echo esc_url( remove_query_arg( 'notice' ) ); ?>">تازه‌سازی</a>
    </form>
    <p id="mrk-refresh" hidden aria-live="polite"></p>
    <div id="mrk-roster">
    <div class="mrk-scroll">
    <table class="widefat striped" id="mrk-members">
        <thead><tr><th>انتخاب</th><th>نام کاربری و ایمیل</th><th>نقش / تأیید ایمیل</th><th>وضعیت</th><th>آخرین ورود</th><th>آخرین فعالیت</th><th>مدیریت</th></tr></thead>
        <tbody>
        <?php foreach ( $users->get_results() as $person ) :
            $uid = $person->ID;
            $editable = allowed_target( $person );
            $paused = blocked( $uid );
            $online = in_array( $uid, $active, true );
            $checked = get_user_meta( $uid, 'mrk_verified_address', true ) === wp_hash( strtolower( $person->user_email ) );
            ?>
            <tr data-member="<?php echo (int) $uid; ?>">
                <td><?php if ( $editable ) : ?><input type="checkbox" name="recipients[]" form="mrk-compose" value="<?php echo (int) $uid; ?>" aria-label="<?php echo esc_attr( $person->user_login ); ?>"><?php endif; ?></td>
                <td><strong><bdi><?php echo esc_html( $person->user_login ); ?></bdi></strong><br><bdi><?php echo esc_html( $person->user_email ); ?></bdi></td>
                <td><?php echo esc_html( implode( ', ', $person->roles ) ); ?><br><?php echo $checked ? 'ایمیل تأیید شده' : 'بدون سابقهٔ تأیید جدید'; ?></td>
                <td><span class="mrk-state <?php echo $paused ? 'paused' : ( $online ? 'live' : '' ); ?>"><?php echo $paused ? 'تعلیق' : ( $online ? 'آنلاین' : 'آفلاین' ); ?></span></td>
                <td dir="ltr"><?php echo esc_html( $stamp( (int) get_user_meta( $uid, '_mrk_login', true ) ) ); ?></td>
                <td dir="ltr"><?php echo esc_html( $stamp( seen( $uid ) ) ); ?></td>
                <td>
                    <?php if ( current_user_can( 'edit_user', $uid ) ) : ?><a href="<?php echo esc_url( get_edit_user_link( $uid ) ); ?>" class="button button-small">ویرایش</a><?php endif; ?>
                    <?php
                    if ( $editable ) {
                        if ( ! $paused ) {
                            $button( 'end', $uid, 'خروج از همهٔ دستگاه‌ها' );
                        }
                        $button( $paused ? 'resume' : 'pause', $uid, $paused ? 'فعال‌سازی' : 'تعلیق' );
                    }
                    ?>
                </td>
            </tr>
        <?php endforeach; ?>
        <?php if ( ! $users->get_results() ) : ?><tr><td colspan="7">کاربری برای این فیلتر پیدا نشد.</td></tr><?php endif; ?>
        </tbody>
    </table>
    </div>
    <?php $pages( 'users_page', ceil( $users->get_total() / 25 ), $pg ); ?>
    </div>
    </div>
    <div class="mrk-columns">
    <form class="mrk-paper" id="mrk-compose" action="<?php echo esc_url( $endpoint ); ?>" method="post">
        <h2>ارسال پیام در پورتال</h2>
        <?php token( 'send' ); ?>
        <p>پیام در صندوق داخل سایت دیده می‌شود. برای ارسال به افراد مشخص، آن‌ها را در همین صفحه انتخاب کنید.</p>
        <label>گیرندگان
            <select name="audience"><option value="selected">کاربران انتخاب‌شده</option><option value="all">همهٔ اعضای فعلی</option></select>
        </label>
        <label>عنوان<input type="text" name="subject" required maxlength="100"></label>
        <label>متن پیام<textarea rows="5" required name="body" maxlength="2000"></textarea></label>
        <button class="button button-primary" type="submit">ارسال به صندوق کاربران</button>
    </form>
    <section class="mrk-paper">
        <h2>پیام‌های منتشرشده</h2>
        <?php if ( ! $feed->posts ) : ?><p>هنوز پیامی ارسال نشده است.</p><?php endif; ?>
        <?php foreach ( $feed->posts as $item ) :
            $delivery = get_post_meta( $item->ID, '_mrk_delivery', true );
            ?>
            <article><strong><?php echo esc_html( $item->post_title ); ?></strong>
            <p><?php echo esc_html( $item->post_content ); ?></p>
            <small><?php echo esc_html( get_the_date( 'Y/m/d H:i', $item ) ); ?> · <?php echo ( $delivery['to'] ?? '' ) === 'all' ? 'همهٔ اعضای آن زمان' : count( $delivery['ids'] ?? array() ) . ' نفر'; ?></small>
            <?php $button( 'withdraw', $item->ID, 'پس گرفتن پیام' ); ?></article>
        <?php endforeach; ?>
        <?php $pages( 'notes_page', $feed->max_num_pages, $messages_page ); ?>
    </section>
    </div>
</div>
