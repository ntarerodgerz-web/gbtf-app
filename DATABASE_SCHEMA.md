# Database schema

PostgreSQL with Prisma. Internal IDs are UUIDs. Jotform IDs are stored only as external references.

## Identity

users, user_profiles, roles, permissions, role_permissions, user_roles, user_sessions, devices, countries, regions, user_country_assignments, user_region_assignments

## Ministry

trainers, church_planters, churches, ministries, phone_beneficiaries, phone_distributions

## Reporting

reports, reporting_periods, church_planter_reports, trainer_reports, national_coordinator_reports, regional_director_reports, continental_director_reports, report_attachments, report_approvals, report_status_history

## Finance and compliance

travel_fund_requests, travel_approvals, payment_initiations, contract_templates, contract_versions, signed_contracts, statement_of_faith_versions, faith_acceptances, signatures, last_form_inputs, notifications

Payment initiation records stay `PENDING_RECEIPT` until the funds receiver reviews and signs. The signed PDF receipt is stored for the sender, the receiver, and Super Admin.

Signed Associate Agreements stay `PENDING` until the authorized representative adds name, signature, and date.

## Integration

jotform_forms, jotform_submissions, external_record_mappings, synchronization_jobs, migration_batches, migration_logs, migration_errors, webhook_events

The initial migration is in `server/prisma/migrations`.
