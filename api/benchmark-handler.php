<?php
/**
 * POST /api/benchmark-handler.php
 * The "Register your interest" form on each benchmark report page.
 *
 * Fields: name*, email*, company*, role, industry, resource* (benchmark report slug), page, website (honeypot), form_elapsed
 * Response: JSON { ok: true, message } or { ok: false, error, fields? }
 */
define('SIGNATE_API', true);
require __DIR__ . '/form-helper.php';

$signateData = require __DIR__ . '/resources.php';

signate_handle_form([
    'form' => 'benchmark',
    'rules' => [
        'name'     => ['label' => 'Name', 'required' => true, 'max' => 100],
        'email'    => ['label' => 'Work email', 'required' => true, 'max' => 254, 'type' => 'email'],
        'company'  => ['label' => 'Company', 'required' => true, 'max' => 150],
        'role'     => ['label' => 'Role', 'max' => 100],
        'industry' => ['label' => 'industry', 'max' => 100, 'in' => $signateData['industries']],
        'resource' => ['label' => 'benchmark report', 'required' => true, 'max' => 120],
        'page'     => ['label' => 'page', 'max' => 200],
    ],
    'prepare' => function (array $d) use ($signateData) {
        $reports = $signateData['benchmark'];
        if (!isset($reports[$d['resource']])) {
            return 'This benchmark report could not be found. ' . SIGNATE_FALLBACK;
        }
        $title = $reports[$d['resource']];
        return [
            'subject'    => "Benchmark report interest: $title ({$d['company']})",
            'heading'    => 'New benchmark report registration',
            'fields'     => [
                'Request type'     => 'Benchmark report: register interest (report in preparation)',
                'Benchmark report' => $title,
                'Name'             => $d['name'],
                'Work email'       => $d['email'],
                'Company'          => $d['company'],
                'Role'             => $d['role'],
                'Industry'         => $d['industry'],
                'Sent from'        => signate_page_path($d['page']) ?: '/resources/benchmark-reports/' . $d['resource'] . '/',
                'Received'         => signate_now(),
            ],
            'reply_name' => $d['name'],
            'dedupe'     => $d['resource'],
        ];
    },
    'success' => 'Thank you. We will send you the report when it is published.',
]);
