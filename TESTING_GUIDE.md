# Testing guide

1. Start PostgreSQL, then `npm run api` and `npx expo start`.
2. Sign in as a financial manager and open GBTF Payment Initiation Form.
3. Record a payment to a receiver email that has a GBTF account.
4. Sign in as the receiver, open the Review notification, and sign the receipt.
5. Confirm the PDF opens for the receiver and the sender, and that Super Admin Forms and Submissions lists the payment.
6. Confirm guest Home has no member-service cards.
7. Confirm Reports role Other shows a typed field.
