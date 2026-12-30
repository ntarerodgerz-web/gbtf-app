# Jotform integration

The published Play WebView app remains the fallback. Native screens replace Jotform pages as they are completed.

Jotform API keys stay on the server. They are never stored in the mobile app.

Set `JOTFORM_API_KEY` and `JOTFORM_SYNC_ENABLED=true` on the server to discover forms and import submissions into PostgreSQL. Discover maps known GBTF forms into native records and keeps the original Jotform submission ID.

Known form IDs include the public GBTF app `242156829331558` and the Payment Initiation Form `263626110122039`.
