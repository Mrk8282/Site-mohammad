<?php
if ( PHP_SAPI !== 'cli' ) { exit; }

// Insert the public contact destinations at install time, outside Git history.
function mrk_public_contacts() {
    $fields = array(
        'MRK_WHATSAPP' => '/^[1-9][0-9]{6,14}$/D',
        'MRK_TELEGRAM' => '/^[A-Za-z0-9_]{5,32}$/D',
        'MRK_INSTAGRAM' => '/^[A-Za-z0-9_.]{1,30}$/D',
    );
    $result = array();
    foreach ( $fields as $name => $pattern ) {
        $value = (string) getenv( $name );
        if ( ! preg_match( $pattern, $value ) ) {
            fwrite( STDERR, "Set a valid public contact in $name.\n" );
            exit( 1 );
        }
        $result[ '{{' . $name . '}}' ] = $value;
    }
    return $result;
}
