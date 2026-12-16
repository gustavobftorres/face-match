# Workers

Celery runs asynchronous Drive downloads and face encoding. PostgreSQL stores the import inventory, leases, file outcomes and staged vectors.

## Indexing flow

1. The authenticated Drive route commits a run and its deduplicated file inventory before returning.
2. Celery Beat schedules `events.reconcile_drive_index` every five seconds. It reads bounded run identifiers from `list_drive_index_work()`, reserves due files inside their tenant session, and publishes identifier-only `events.index_drive_run_file` messages. It also removes superseded runs in bounded run batches.
3. Workers can claim different leased files concurrently. Each worker downloads and runs multiscale `encode_event_photo` outside the transaction, then verifies the lease and run while writing the file outcome and all staged embeddings in one SQL statement. A reservation can be reclaimed after two minutes and a lost running attempt after 450 seconds. A file has four processing attempts, and transient failures schedule a durable retry.
4. When every file reaches an outcome, a fully successful run replaces the live index and its metadata atomically. Failed files are available to the organizer for retry. Staged embeddings never populate the public image cache.

`events.index_drive_file` accepts and discards any remaining legacy messages. Keep one Beat scheduler running for a deployment. `app/core/celery_app.py` enables late acknowledgements and requeues lost tasks. The 360-second soft time limit and 420-second hard time limit fit inside the running lease.

See the [backend runbook](../../README.md#drive-indexing-rollout) for deployment and recovery.
