# Ledger service

The ledger service records payments for the shop and exposes them to the reporting jobs.

## Running it

Start it with `make run`. The service listens on port 8443 over TLS and reads its settings from `ledger.toml`.
Logs go to standard output in JSON, one event per line.

## Storage

Payments are stored in Postgres 16. Each payment row keeps the amount in cents, the currency code and the customer id.
Rows are never deleted; a refund is a new row with a negative amount.

## Backups

A full backup runs every night at 02:00 UTC and is kept for 30 days.
Restores are tested on the first Monday of each month.

## Limits

A single payment may not exceed 50,000 euros. Larger transfers go through the treasury desk by hand.
