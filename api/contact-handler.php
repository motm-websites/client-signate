<?php
/**
 * POST /api/contact-handler.php
 * The homepage contact form, which also handles Book a Demo, Free Motor Health Check,
 * 90-Day Pilot and ROI Assessment enquiries (those buttons open this form with a pre-filled message).
 *
 * Fields: name*, email*, phone, company, message*, enquiry_type, page, website (honeypot), form_elapsed
 * Response: JSON { ok: true, message } or { ok: false, error, fields? }
 */
define('SIGNATE_API', true);
require __DIR__ . '/form-helper.php';

const SIGNATE_ENQUIRY_TYPES = [
    'general'        => 'General enquiry',
    'demo'           => 'Book a Demo',
    'health-check'   => 'Free Motor Health Check',
    'pilot'          => '90-Day Pilot',
    'roi-assessment' => 'ROI Assessment',
];

/** Same rules as assets/js/forms/contact-form.js, so the type is right even if the browser didn't send it. */
function signate_infer_enquiry_type(string $message): string
{
    $m = strtolower($message);
    if (strpos($m, 'free motor health check') !== false) { return 'health-check'; }
    if (strpos($m, '90-day pilot') !== false) { return 'pilot'; }
    if (strpos($m, 'roi assessment') !== false) { return 'roi-assessment'; }
    if (strpos($m, 'demo') !== false) { return 'demo'; }
    return 'general';
}

signate_handle_form([
    'form' => 'contact',
    'rules' => [
        'name'         => ['label' => 'Name', 'required' => true, 'max' => 100],
        'email'        => ['label' => 'Email', 'required' => true, 'max' => 254, 'type' => 'email'],
        'phone'        => ['label' => 'Phone', 'max' => 40, 'type' => 'phone'],
        'company'      => ['label' => 'Company', 'max' => 150],
        'message'      => ['label' => 'Message', 'required' => true, 'max' => 5000, 'type' => 'text'],
        'enquiry_type' => ['label' => 'enquiry type', 'max' => 30],
        'page'         => ['label' => 'page', 'max' => 200],
    ],
    'prepare' => function (array $d) {
        $type = isset(SIGNATE_ENQUIRY_TYPES[$d['enquiry_type']]) ? $d['enquiry_type'] : signate_infer_enquiry_type($d['message']);
        $label = SIGNATE_ENQUIRY_TYPES[$type];
        $who = $d['name'] . ($d['company'] !== '' ? ' (' . $d['company'] . ')' : '');
        return [
            'subject'    => "$label: $who",
            'heading'    => "New website enquiry: $label",
            'fields'     => [
                'Enquiry type' => $label,
                'Name'         => $d['name'],
                'Email'        => $d['email'],
                'Phone'        => $d['phone'],
                'Company'      => $d['company'],
                'Message'      => $d['message'],
                'Sent from'    => signate_page_path($d['page']) ?: '/',
                'Received'     => signate_now(),
            ],
            'reply_name' => $d['name'],
            'dedupe'     => $type . '|' . $d['message'],
        ];
    },
    'success' => 'Thank you, your enquiry has been sent. The SignaTE team will be in touch shortly.',
]);
