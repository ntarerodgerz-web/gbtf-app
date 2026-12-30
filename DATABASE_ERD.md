# Database ERD

PostgreSQL with Prisma. See `server/prisma/schema.prisma` for the full model.

```text
User 1---1 UserProfile
User *---* Role
User 1---* Report
User 1---* TravelFundRequest
User 1---* PaymentInitiation (sender)
User 1---* PaymentInitiation (receiver)
User 1---* SignedContract
User 1---* FaithAcceptance
User 1---* Notification
PaymentInitiation 1---1 receipt PDF file
SignedContract *---1 ContractVersion *---1 ContractTemplate
```

Payment receipts stay pending until the funds receiver signs.
