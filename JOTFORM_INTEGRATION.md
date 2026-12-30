# Jotform integration

The published Play WebView app remains the fallback. Native screens replace Jotform pages as they are completed.

Jotform API keys stay on the server. They are never stored in the mobile app.

`JOTFORM_SYNC_ENABLED` is currently false because `JOTFORM_API_KEY` is empty. After a key is added on the server, Super Admin can discover forms and import submissions into PostgreSQL.

Known form IDs include the public GBTF app `242156829331558` and the Payment Initiation Form `263626110122039`.
