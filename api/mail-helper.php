<?php
/**
 * Email formatting and sending for the SignaTE forms.
 *
 * This is the only file that knows HOW mail is sent. The handlers call signate_send_mail()
 * and never mail() directly, so switching to SMTP or another method for the client's hosting
 * means changing this file only.
 *
 * This file is not a web endpoint: it returns 404 if requested directly.
 */
if (!defined('SIGNATE_API')) { http_response_code(404); exit; }

/** Thrown when sending is not configured (e.g. no sender address). Reported to the visitor as a generic error. */
class SignateMailConfigError extends RuntimeException {}

/** Removes characters that could inject extra mail headers. */
function signate_header_safe(string $value): string
{
    return trim(preg_replace('/[\x00-\x1F\x7F]+/', ' ', $value));
}

/** RFC 2047 encoding so non-ASCII names and titles survive in headers. */
function signate_encode_header(string $value): string
{
    $value = signate_header_safe($value);
    return preg_match('/[^\x20-\x7E]/', $value) ? '=?UTF-8?B?' . base64_encode($value) . '?=' : $value;
}

/** "Name <address>" with the name encoded. */
function signate_address(string $email, string $name = ''): string
{
    $email = signate_header_safe($email);
    $name = signate_header_safe(str_replace(['"', '<', '>'], '', $name));
    return $name === '' ? $email : signate_encode_header($name) . ' <' . $email . '>';
}

/**
 * Plain-text email body: a heading, then one "Label: value" block per field.
 * Multi-line values (the message) are indented under their label.
 */
function signate_format_email(string $heading, array $fields): string
{
    $lines = [$heading, str_repeat('=', min(70, strlen($heading))), ''];
    foreach ($fields as $label => $value) {
        $value = (string) $value;
        if ($value === '') { $value = '(not provided)'; }
        if (strpos($value, "\n") !== false) {
            $lines[] = $label . ':';
            foreach (explode("\n", $value) as $row) { $lines[] = '  ' . $row; }
        } else {
            $lines[] = $label . ': ' . $value;
        }
    }
    $lines[] = '';
    $lines[] = '--';
    $lines[] = 'Sent from the SignaTE website form. Reply to this email to answer the visitor directly.';
    return implode("\n", $lines) . "\n";
}

/**
 * Sends one email to the configured recipient. Returns true when the transport accepted it.
 * Note: for PHP mail(), "accepted" means handed to the server's mail system, not delivered.
 *
 * @throws SignateMailConfigError when the sending settings are incomplete.
 */
function signate_send_mail(array $config, string $subject, string $body, string $replyToEmail, string $replyToName = ''): bool
{
    $to = signate_header_safe((string) $config['mail_to']);
    if (!filter_var($to, FILTER_VALIDATE_EMAIL)) {
        throw new SignateMailConfigError('mail_to is not a valid address');
    }
    $subject = trim($config['subject_prefix'] . ' ' . signate_header_safe($subject));
    $transport = (string) $config['mail_transport'];

    if ($transport === 'log') {
        return signate_send_to_log($config, $to, $subject, $body, $replyToEmail, $replyToName);
    }
    if ($transport === 'mail') {
        return signate_send_with_php_mail($config, $to, $subject, $body, $replyToEmail, $replyToName);
    }
    // Add further transports here (for example SMTP) when the client's hosting is confirmed.
    throw new SignateMailConfigError('unknown mail_transport: ' . $transport);
}

function signate_send_with_php_mail(array $config, string $to, string $subject, string $body, string $replyToEmail, string $replyToName): bool
{
    $from = signate_header_safe((string) $config['mail_from']);
    if (!filter_var($from, FILTER_VALIDATE_EMAIL)) {
        throw new SignateMailConfigError('mail_from is not set; configure it for the hosting domain (see DEPLOY.md)');
    }
    if (!function_exists('mail')) {
        throw new SignateMailConfigError('PHP mail() is disabled on this server');
    }

    $headers = [
        'From: ' . signate_address($from, (string) $config['mail_from_name']),
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=UTF-8',
        'Content-Transfer-Encoding: 8bit',
        'X-Mailer: SignaTE website forms',
    ];
    if (filter_var($replyToEmail, FILTER_VALIDATE_EMAIL)) {
        $headers[] = 'Reply-To: ' . signate_address($replyToEmail, $replyToName);
    }

    $params = '';
    $envelope = signate_header_safe((string) $config['mail_envelope_from']);
    if ($envelope !== '' && filter_var($envelope, FILTER_VALIDATE_EMAIL)) {
        $params = '-f' . $envelope;
    }

    // Body lines use LF; PHP converts them as the local mail system requires.
    return $params === ''
        ? mail($to, signate_encode_header($subject), $body, implode("\r\n", $headers))
        : mail($to, signate_encode_header($subject), $body, implode("\r\n", $headers), $params);
}

/** Testing transport: appends the email to a log file instead of sending it. */
function signate_send_to_log(array $config, string $to, string $subject, string $body, string $replyToEmail, string $replyToName): bool
{
    $entry = "==== " . gmdate('c') . " ====\n"
        . "To: $to\n"
        . "Reply-To: " . signate_address($replyToEmail, $replyToName) . "\n"
        . "Subject: $subject\n\n"
        . $body . "\n";
    return file_put_contents((string) $config['mail_log_file'], $entry, FILE_APPEND | LOCK_EX) !== false;
}
