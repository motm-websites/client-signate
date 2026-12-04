<?php
/**
 * SignaTE form settings.
 *
 * Every value can be set three ways (later wins):
 *   1. the defaults below,
 *   2. environment variables (SIGNATE_MAIL_TO, SIGNATE_MAIL_FROM, ...),
 *   3. api/config.local.php, which returns an array of overrides. That file is git-ignored,
 *      so hosting-specific values never end up in the repository. Start from
 *      api/config.local.example.php; README.md explains each setting.
 *
 * This file is not a web endpoint: it returns 404 if requested directly.
 */
if (!defined('SIGNATE_API')) { http_response_code(404); exit; }

$signateEnv = function ($name, $default) {
    $value = getenv($name);
    if ($value === false && isset($_SERVER[$name])) { $value = $_SERVER[$name]; }
    return ($value === false || $value === '') ? $default : $value;
};

$config = [
    // Who receives form submissions. Confirm with the client before go-live.
    'mail_to'            => $signateEnv('SIGNATE_MAIL_TO', 'products@tataelxsi.co.in'),

    // Sender address. MUST be an address on a domain the hosting server is allowed to send for,
    // otherwise most mail servers reject or spam the message. Left empty on purpose: the
    // handlers refuse to send until it is configured for the client's hosting.
    'mail_from'          => $signateEnv('SIGNATE_MAIL_FROM', ''),
    'mail_from_name'     => $signateEnv('SIGNATE_MAIL_FROM_NAME', 'SignaTE Website'),

    // Optional envelope sender (passed to mail() as -f). Some hosts require it to match mail_from.
    'mail_envelope_from' => $signateEnv('SIGNATE_MAIL_ENVELOPE_FROM', ''),

    // 'mail' = PHP mail() (default; the hosting provider must support and configure it).
    // 'log' = write the email to mail_log_file instead of sending, for testing only.
    'mail_transport'     => $signateEnv('SIGNATE_MAIL_TRANSPORT', 'mail'),
    'mail_log_file'      => $signateEnv('SIGNATE_MAIL_LOG_FILE', rtrim(sys_get_temp_dir(), '/\\') . '/signate-mail.log'),

    'subject_prefix'     => '[SignaTE Website]',

    // Spam and abuse protection
    'rate_limit_max'     => (int) $signateEnv('SIGNATE_RATE_LIMIT_MAX', 5),        // submissions per IP...
    'rate_limit_window'  => (int) $signateEnv('SIGNATE_RATE_LIMIT_WINDOW', 600),   // ...per this many seconds
    'duplicate_window'   => (int) $signateEnv('SIGNATE_DUPLICATE_WINDOW', 600),    // identical resubmissions ignored
    'min_fill_seconds'   => 2,                                                      // faster than this = bot

    // Writable folder for rate-limit and duplicate markers. Keep it outside the web root.
    'storage_dir'        => $signateEnv('SIGNATE_STORAGE_DIR', rtrim(sys_get_temp_dir(), '/\\') . '/signate-forms'),

    // Behind a reverse proxy / CDN, set to true so the visitor IP comes from X-Forwarded-For.
    'trust_proxy'        => filter_var($signateEnv('SIGNATE_TRUST_PROXY', 'false'), FILTER_VALIDATE_BOOLEAN),

    // Extra origins allowed to post to the handlers (e.g. 'https://www.example.com').
    // Requests from the site's own host are always allowed.
    'allowed_origins'    => array_filter(array_map('trim', explode(',', $signateEnv('SIGNATE_ALLOWED_ORIGINS', '')))),
];

$local = __DIR__ . '/config.local.php';
if (is_file($local)) {
    $overrides = require $local;
    if (is_array($overrides)) { $config = array_replace($config, $overrides); }
}

return $config;
