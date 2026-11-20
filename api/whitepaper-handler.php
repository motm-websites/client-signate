<?php
/**
 * POST /api/whitepaper-handler.php
 * The "Request this white paper" form on each white paper page.
 *
 * Fields: name*, email*, company*, role, industry, resource* (white paper slug), page, website (honeypot), form_elapsed
 * Response: JSON { ok: true, message } or { ok: false, error, fields? }
 */
define('SIGNATE_API', true);
require __DIR__ . '/form-helper.php';

$signateData = require __DIR__ . '/resources.php';

signate_handle_form([
    'form' => 'whitepaper',
    'rules' => [
        'name'     => ['label' => 'Name', 'required' => true, 'max' => 100],
        'email'    => ['label' => 'Work email', 'required' => true, 'max' => 254, 'type' => 'email'],
        'company'  => ['label' => 'Company', 'required' => true, 'max' => 150],
        'role'     => ['label' => 'Role', 'max' => 100],
        'industry' => ['label' => 'industry', 'max' => 100, 'in' => $signateData['industries']],
        'resource' => ['label' => 'white paper', 'required' => true, 'max' => 120],
        'page'     => ['label' => 'page', 'max' => 200],
    ],
    'prepare' => function (array $d) use ($signateData) {
        $papers = $signateData['white-paper'];
        if (!isset($papers[$d['resource']])) {
            return 'This white paper could not be found. ' . SIGNATE_FALLBACK;
        }
        $title = $papers[$d['resource']];
        return [
            'subject'    => "White paper request: $title ({$d['company']})",
            'heading'    => 'New white paper request',
            'fields'     => [
                'Request type' => 'White paper request',
                'White paper'  => $title,
                'Name'         => $d['name'],
                'Work email'   => $d['email'],
                'Company'      => $d['company'],
                'Role'         => $d['role'],
                'Industry'     => $d['industry'],
                'Sent from'    => signate_page_path($d['page']) ?: '/resources/white-papers/' . $d['resource'] . '/',
                'Received'     => signate_now(),
            ],
            'reply_name' => $d['name'],
            'dedupe'     => $d['resource'],
        ];
    },
    'success' => 'Thank you. The SignaTE team will email you the white paper shortly.',
]);
