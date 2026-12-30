# Data migration guide

PostgreSQL is the permanent store. Jotform submissions can be imported later through the server integration after `JOTFORM_API_KEY` is set.

Do not put Jotform API keys or database secrets in the mobile app.

Imported records should keep original Jotform IDs as external references. Native payment receipts are stored in `PaymentInitiation`.
