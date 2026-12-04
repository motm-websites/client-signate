<?php
/**
 * Shared request handling for the SignaTE form handlers:
 * POST only, same-origin check, JSON or form-encoded input, validation and sanitising,
 * honeypot and timing spam checks, per-IP rate limit, duplicate-submission guard,
 * structured JSON responses, and no PHP error details ever shown to visitors.
 *
 * Each handler (contact-handler.php, whitepaper-handler.php, benchmark-handler.php) describes
 * its own fields and email, then calls signate_handle_form().
 *
 * This file is not a web endpoint: it returns 404 if requested directly.
 */
if (!defined('SIGNATE_API')) { http_response_code(404); exit; }

require_once __DIR__ . '/mail-helper.php';

const SIGNATE_FALLBACK = 'Please email us directly at signate@tataelxsi.co.in.';

/* ───────── responses and error handling ───────── */

/**
 * The site's scripts send JSON and ask for JSON. Anything else is a normal HTML form post
 * (for example with JavaScript switched off), which gets a small HTML page instead.
 */
function signate_wants_json(): bool
{
    $type = strtolower((string) ($_SERVER['CONTENT_TYPE'] ?? ''));
    $accept = strtolower((string) ($_SERVER['HTTP_ACCEPT'] ?? ''));
    return strpos($type, 'application/json') !== false || strpos($accept, 'application/json') !== false;
}

/** Path of the page the visitor came from on this site, or '/' (used for the "back" link). */
function signate_referer_path(): string
{
    $referer = (string) ($_SERVER['HTTP_REFERER'] ?? '');
    $ownHost = strtolower((string) ($_SERVER['HTTP_HOST'] ?? ''));
    if ($referer === '' || signate_url_host($referer) !== $ownHost) { return '/'; }
    $path = (string) parse_url($referer, PHP_URL_PATH);
    return preg_match('#^/[A-Za-z0-9/_.-]*$#', $path) ? $path : '/';
}

function signate_respond(int $status, array $payload, array $headers = []): void
{
    $json = signate_wants_json();
    if (!headers_sent()) {
        http_response_code($status);
        header($json ? 'Content-Type: application/json; charset=utf-8' : 'Content-Type: text/html; charset=utf-8');
        header('Cache-Control: no-store');
        header('X-Content-Type-Options: nosniff');
        foreach ($headers as $h) { header($h); }
    }
    echo $json ? json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : signate_html_page($payload);
    exit;
}

/** Plain result page for HTML form posts. Every value is escaped. */
function signate_html_page(array $payload): string
{
    $e = function ($s) { return htmlspecialchars((string) $s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); };
    $ok = !empty($payload['ok']);
    $title = $ok ? 'Thank you' : 'Your message was not sent';
    $text = $ok ? ($payload['message'] ?? 'Thank you, your message has been sent.') : ($payload['error'] ?? 'Sorry, something went wrong. ' . SIGNATE_FALLBACK);
    $list = '';
    if (!$ok && !empty($payload['fields']) && count($payload['fields']) > 1) {
        $list = '<ul>' . implode('', array_map(function ($m) use ($e) { return '<li>' . $e($m) . '</li>'; }, array_values($payload['fields']))) . '</ul>';
    }
    $hint = $ok ? '' : '<p>Use your browser&rsquo;s Back button to return to the form with your details still filled in.</p>';
    $back = $e(signate_referer_path());
    return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
        . '<meta name="robots" content="noindex"><title>' . $e($title) . ' | SignaTE</title>'
        . '<style>body{margin:0;font-family:"Open Sans",system-ui,sans-serif;color:#4a5568;background:#f5f7fa}'
        . 'main{max-width:560px;margin:12vh auto;padding:2.5rem 2rem;background:#fff;border-top:3px solid #dd5802;border-radius:8px;box-shadow:0 4px 20px rgba(1,31,66,.08)}'
        . 'h1{color:#011f42;font-size:1.5rem;margin:0 0 1rem}a.btn{display:inline-block;margin-top:1rem;padding:.7rem 1.4rem;background:#dd5802;color:#fff;border-radius:6px;text-decoration:none;font-weight:600}</style>'
        . '</head><body><main><h1>' . $e($title) . '</h1><p>' . $e($text) . '</p>' . $list . $hint
        . '<a class="btn" href="' . $back . '">' . ($ok ? 'Back to the website' : 'Back to the form') . '</a></main></body></html>';
}

/** Never show PHP warnings, paths or stack traces to visitors; log them for the site owner instead. */
function signate_install_error_handling(): void
{
    ini_set('display_errors', '0');
    ini_set('log_errors', '1');
    set_error_handler(function ($severity, $message, $file, $line) {
        if (!(error_reporting() & $severity)) { return false; }
        throw new ErrorException($message, 0, $severity, $file, $line);
    });
    set_exception_handler(function (Throwable $e) {
        error_log('[signate-forms] ' . get_class($e) . ': ' . $e->getMessage() . ' in ' . $e->getFile() . ':' . $e->getLine());
        signate_respond(500, ['ok' => false, 'error' => 'Sorry, something went wrong. ' . SIGNATE_FALLBACK]);
    });
}

/* ───────── request checks ───────── */

function signate_require_post(): void
{
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
        signate_respond(405, ['ok' => false, 'error' => 'Method not allowed.'], ['Allow: POST']);
    }
}

/** host[:port] of a URL, lower-cased; '' if it has none. */
function signate_url_host(string $url): string
{
    $host = strtolower((string) parse_url($url, PHP_URL_HOST));
    $port = parse_url($url, PHP_URL_PORT);
    return ($host !== '' && $port) ? $host . ':' . $port : $host;
}

/**
 * Cross-site request protection. The forms carry no login, so the risk is other websites using
 * them to relay spam; a same-origin check is the standard defence for a static site posting JSON.
 * Browsers send Origin on every cross-site POST. When it is missing, the Fetch Metadata header
 * (Sec-Fetch-Site) and then the Referer are checked instead. The site's own host is always allowed.
 */
function signate_check_origin(array $config): void
{
    $ownHost = strtolower((string) ($_SERVER['HTTP_HOST'] ?? ''));
    $allowed = array_map(function ($o) { return rtrim(strtolower($o), '/'); }, $config['allowed_origins']);
    $isAllowed = function (string $url) use ($ownHost, $allowed) {
        return signate_url_host($url) === $ownHost || in_array(rtrim(strtolower($url), '/'), $allowed, true);
    };
    $deny = function () {
        signate_respond(403, ['ok' => false, 'error' => 'This form can only be submitted from the SignaTE website.']);
    };

    $origin = (string) ($_SERVER['HTTP_ORIGIN'] ?? '');
    if ($origin !== '') {
        if (!$isAllowed($origin)) { $deny(); }
        return;
    }
    if (strtolower((string) ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '')) === 'cross-site') { $deny(); }
    $referer = (string) ($_SERVER['HTTP_REFERER'] ?? '');
    if ($referer !== '') {
        $refererOrigin = (string) parse_url($referer, PHP_URL_SCHEME) . '://' . signate_url_host($referer);
        if (!$isAllowed($refererOrigin)) { $deny(); }
    }
    // no Origin, Fetch Metadata or Referer: not a browser request from another site, so it is not a CSRF risk
}

/** Reads a JSON body (what the site sends) or a normal form post. */
function signate_read_input(): array
{
    $type = strtolower($_SERVER['CONTENT_TYPE'] ?? '');
    if (strpos($type, 'application/json') !== false) {
        $raw = file_get_contents('php://input', false, null, 0, 32768);
        $data = json_decode((string) $raw, true);
        if (!is_array($data)) {
            signate_respond(400, ['ok' => false, 'error' => 'The form data could not be read. Please try again.']);
        }
        return $data;
    }
    return $_POST;
}

function signate_client_ip(array $config): string
{
    if ($config['trust_proxy'] && !empty($_SERVER['HTTP_X_FORWARDED_FOR'])) {
        return trim(explode(',', (string) $_SERVER['HTTP_X_FORWARDED_FOR'])[0]);
    }
    return (string) ($_SERVER['REMOTE_ADDR'] ?? 'unknown');
}

/* ───────── cleaning and validation ───────── */

/** Single-line text: no control characters, no tags, collapsed spaces, length cap. */
function signate_clean_line($value, int $max): string
{
    $value = is_scalar($value) ? (string) $value : '';
    $value = strip_tags($value);
    $value = preg_replace('/[\x00-\x1F\x7F]+/u', ' ', $value);
    $value = trim(preg_replace('/\s+/u', ' ', (string) $value));
    return function_exists('mb_substr') ? mb_substr($value, 0, $max) : substr($value, 0, $max);
}

/** Multi-line text (messages): keeps line breaks, drops other control characters and tags. */
function signate_clean_text($value, int $max): string
{
    $value = is_scalar($value) ? (string) $value : '';
    $value = str_replace(["\r\n", "\r"], "\n", strip_tags($value));
    $value = preg_replace('/[\x00-\x08\x0B-\x1F\x7F]+/u', '', $value);
    $value = trim(preg_replace("/\n{3,}/", "\n\n", (string) $value));
    return function_exists('mb_substr') ? mb_substr($value, 0, $max) : substr($value, 0, $max);
}

/**
 * Validates $input against $rules: field => ['label', 'required' => bool, 'max' => int,
 * 'type' => 'line' | 'text' | 'email' | 'phone', 'in' => [allowed values]].
 * Returns [cleaned data, errors keyed by field].
 */
function signate_validate(array $input, array $rules): array
{
    $data = [];
    $errors = [];
    foreach ($rules as $field => $rule) {
        $type = $rule['type'] ?? 'line';
        $max = $rule['max'] ?? 200;
        $value = $type === 'text' ? signate_clean_text($input[$field] ?? '', $max) : signate_clean_line($input[$field] ?? '', $max);
        $label = $rule['label'];

        if ($value === '') {
            if (!empty($rule['required'])) { $errors[$field] = "$label is required."; }
            $data[$field] = '';
            continue;
        }
        if ($type === 'email' && !filter_var($value, FILTER_VALIDATE_EMAIL)) {
            $errors[$field] = 'Please enter a valid email address.';
        }
        if ($type === 'phone' && !preg_match('/^[0-9+().\/\s-]{5,40}$/', $value)) {
            $errors[$field] = 'Please enter a valid phone number.';
        }
        if (isset($rule['in']) && !in_array($value, $rule['in'], true)) {
            $errors[$field] = "Please choose a valid $label.";
        }
        $data[$field] = $value;
    }
    return [$data, $errors];
}

/* ───────── spam, rate limit and duplicates ───────── */

/**
 * Bots fill the hidden "website" field, or submit within a second or two of the form appearing.
 * form_elapsed is measured by the browser (milliseconds since the form was ready), so the
 * visitor's clock is never compared with the server's.
 */
function signate_looks_like_spam(array $input, array $config): bool
{
    if (trim((string) ($input['website'] ?? '')) !== '') { return true; }
    if (isset($input['form_elapsed']) && is_numeric($input['form_elapsed'])) {
        $elapsed = (float) $input['form_elapsed'] / 1000;
        if ($elapsed >= 0 && $elapsed < $config['min_fill_seconds']) { return true; }
    }
    return false;
}

/** Storage folder for markers; returns null (and the checks are skipped) if it is not writable. */
function signate_storage(array $config, string $sub): ?string
{
    $dir = rtrim((string) $config['storage_dir'], '/\\') . '/' . $sub;
    if (!is_dir($dir) && !@mkdir($dir, 0700, true) && !is_dir($dir)) {
        error_log('[signate-forms] storage_dir is not writable: ' . $config['storage_dir']);
        return null;
    }
    return is_writable($dir) ? $dir : null;
}

/** Per-IP sliding window. Returns seconds to wait, or 0 if allowed (and records the attempt). */
function signate_rate_limit(array $config, string $ip): int
{
    $dir = signate_storage($config, 'rate');
    if ($dir === null || $config['rate_limit_max'] <= 0) { return 0; }
    $file = $dir . '/' . hash('sha256', $ip) . '.json';
    $handle = @fopen($file, 'c+');
    if (!$handle) { return 0; }
    flock($handle, LOCK_EX);
    $now = time();
    $hits = json_decode((string) stream_get_contents($handle), true);
    $hits = array_values(array_filter(is_array($hits) ? $hits : [], function ($t) use ($now, $config) {
        return is_int($t) && $now - $t < $config['rate_limit_window'];
    }));
    $wait = 0;
    if (count($hits) >= $config['rate_limit_max']) {
        $wait = max(1, $config['rate_limit_window'] - ($now - $hits[0]));
    } else {
        $hits[] = $now;
        ftruncate($handle, 0);
        rewind($handle);
        fwrite($handle, json_encode($hits));
    }
    flock($handle, LOCK_UN);
    fclose($handle);
    return $wait;
}

function signate_duplicate_marker(array $config, string $key): ?string
{
    $dir = signate_storage($config, 'sent');
    return $dir === null ? null : $dir . '/' . hash('sha256', $key);
}

function signate_is_duplicate(array $config, string $key): bool
{
    $marker = signate_duplicate_marker($config, $key);
    return $marker !== null && is_file($marker) && time() - filemtime($marker) < $config['duplicate_window'];
}

function signate_mark_sent(array $config, string $key): void
{
    $marker = signate_duplicate_marker($config, $key);
    if ($marker !== null) { @touch($marker); }
}

/* ───────── the pipeline every handler uses ───────── */

/**
 * $spec keys:
 *   form      short name used in logs and duplicate keys ('contact', 'whitepaper', 'benchmark')
 *   rules     validation rules (see signate_validate)
 *   prepare   function (array $data): array|string  returns ['subject', 'heading', 'fields', 'reply_name', 'dedupe']
 *             or a string error message (for example an unknown resource)
 *   success   message shown to the visitor after sending
 */
function signate_handle_form(array $spec): void
{
    $config = require __DIR__ . '/config.php';

    signate_require_post();
    signate_check_origin($config);
    $input = signate_read_input();
    // HTML form posts don't send the page field (the script adds it), so take it from the Referer.
    if (!isset($input['page'])) { $input['page'] = signate_referer_path(); }

    // Spam gets a normal-looking success so bots learn nothing, but nothing is sent.
    if (signate_looks_like_spam($input, $config)) {
        error_log('[signate-forms] spam blocked on ' . $spec['form']);
        signate_respond(200, ['ok' => true, 'message' => $spec['success']]);
    }

    [$data, $errors] = signate_validate($input, $spec['rules']);
    if ($errors) {
        signate_respond(422, ['ok' => false, 'error' => reset($errors), 'fields' => $errors]);
    }

    $email = ($spec['prepare'])($data);
    if (is_string($email)) {
        signate_respond(422, ['ok' => false, 'error' => $email]);
    }

    $dedupeKey = $spec['form'] . '|' . strtolower($data['email']) . '|' . $email['dedupe'];
    if (signate_is_duplicate($config, $dedupeKey)) {
        signate_respond(200, ['ok' => true, 'duplicate' => true, 'message' => $spec['success']]);
    }

    $wait = signate_rate_limit($config, signate_client_ip($config));
    if ($wait > 0) {
        signate_respond(429, ['ok' => false, 'error' => 'Too many submissions from your connection. Please try again in a few minutes, or ' . lcfirst(SIGNATE_FALLBACK)], ['Retry-After: ' . $wait]);
    }

    try {
        $body = signate_format_email($email['heading'], $email['fields']);
        $sent = signate_send_mail($config, $email['subject'], $body, $data['email'], $email['reply_name']);
    } catch (SignateMailConfigError $e) {
        error_log('[signate-forms] mail not configured: ' . $e->getMessage());
        $sent = false;
    }
    if (!$sent) {
        error_log('[signate-forms] sending failed for ' . $spec['form']);
        signate_respond(500, ['ok' => false, 'error' => 'Your message could not be sent right now. ' . SIGNATE_FALLBACK]);
    }

    signate_mark_sent($config, $dedupeKey);
    signate_respond(200, ['ok' => true, 'message' => $spec['success']]);
}

/** The page the form was sent from, for context in the email (path only, never a full URL). */
function signate_page_path($value): string
{
    $path = signate_clean_line($value, 200);
    return preg_match('#^/[A-Za-z0-9/_.-]*$#', $path) ? $path : '';
}

function signate_now(): string
{
    return gmdate('j M Y, H:i') . ' UTC';
}

// Active from the moment a handler loads this file, before it reads any other file.
signate_install_error_handling();
