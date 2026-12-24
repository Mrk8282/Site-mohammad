<?php
namespace MRK\Portal;
defined( 'ABSPATH' ) || exit;
?>
<section class="nxt-slider-sec" id="services" aria-labelledby="mrk-services-title">
    <h2 class="sec-title" id="mrk-services-title">Services &amp; Expertise</h2>
    <div class="slider-container" aria-roledescription="carousel" aria-label="Services">
        <div class="cards-stage" id="cards-stage">
        <?php foreach ( $slides as $index => $slide ) : ?>
            <div class="slide-card <?php echo esc_attr( array( 'active', 'next', 'prev' )[ $index ] ); ?>" data-slide="<?php echo (int) $index; ?>">
                <div class="card-inner-box"><?php echo wp_get_attachment_image( $slide[0], 'full', false, array( 'alt' => $slide[2] ) ); ?></div>
            </div>
        <?php endforeach; ?>
        </div>
        <div class="slider-text-box" aria-live="polite">
            <?php foreach ( $slides as $index => $slide ) : ?>
            <div class="mrk-caption" <?php echo $index ? 'hidden' : ''; ?>>
                <span class="slide-cat"><?php echo esc_html( $slide[1] ); ?></span>
                <h3 class="slide-title"><?php echo esc_html( $slide[2] ); ?></h3>
                <p class="slide-desc"><?php echo esc_html( $slide[3] ); ?></p>
            </div>
            <?php endforeach; ?>
        </div>
        <button type="button" id="btn-prev-slide" class="slider-btn btn-left" aria-label="Previous service">&#10094;</button>
        <button type="button" id="btn-next-slide" class="slider-btn btn-right" aria-label="Next service">&#10095;</button>
    </div>
    <div id="slider-dots" class="dots-wrap">
        <?php foreach ( $slides as $index => $slide ) : ?>
        <button type="button" data-slide="<?php echo (int) $index; ?>" class="dot-btn<?php echo $index ? '' : ' active'; ?>" aria-label="<?php echo esc_attr( $slide[1] ); ?>" aria-pressed="<?php echo $index ? 'false' : 'true'; ?>"></button>
        <?php endforeach; ?>
    </div>
    <noscript><style>#services .mrk-caption[hidden]{display:block!important;margin-top:24px}#services .slider-btn,#slider-dots{display:none!important}</style></noscript>
</section>
