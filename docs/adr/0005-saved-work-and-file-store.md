# 0005. Saved work: projects, a file store on disk and the limits of each plan

- Status: Accepted
- Date: 2026-12-06

## Context

Step 5 lets people keep their work: the files they upload and the analyses they run, sorted into
projects, so they can open them again later. The tables were drawn in step 1 (`projects`,
`datasets`, `analyses`), and each plan already has `max_projects` and `max_storage_mb`. What was
left to decide: where the uploaded files live, what an analysis keeps, how the limits are
counted and enforced, and what happens to saved work when a plan ends.

## Decision

- **Files live in a file store, not in the database.** The row of a file keeps its name, size,
  SHA-256 checksum, column list and a `storage_key`; the bytes are in the store. Today the store
  is a folder on the server (`CHART_STUDIO_STORAGE_DIR`, a Docker volume at `/data/files`).
  Everything goes through a small `FileStore` interface (`put`, `get`, `delete`, `files`), so a
  store in S3 or a compatible object service can replace the folder without changes elsewhere.
- **Keys are made by the app**: `datasets/<2 hex>/<the dataset's UUID>`, checked against a
  pattern, so a key never comes from a user and cannot point outside the folder. Files are written
  to a temporary name, flushed and renamed, so a file is whole or absent. The original name is
  kept only in the database, and a download is always sent as `application/octet-stream` with
  `nosniff`, so a saved file is never shown by the browser as a page.
- **A file is read before it is saved.** Only files the tools can open are kept, and the same
  limits apply as to reading a file (10 MB, 50,000 rows).
- **An analysis keeps its settings and its result** as JSON: what the page needs to show the work
  again without running it, including after its file is deleted. The server keeps both as they
  are sent; the page checks them field by field when it opens them, so an old or damaged save
  still opens with defaults. The settings carry a `version`. A chart keeps its settings only, as
  its picture is drawn from the file.
- **Storage counts files and analyses together**: the bytes of the saved files plus the size of
  each analysis's settings and result as compact JSON (`analyses.size_bytes`). One analysis may
  be at most 5 MB (`CHART_STUDIO_MAX_ANALYSIS_BYTES`).
- **The limits are the most generous of the plans running.** The free plan keeps 3 projects and
  50 MB, the professional plan any number of projects and 2 GB, an admin has no limits.
- **Limits are checked inside the request's transaction, with the user's row locked**
  (`SELECT ... FOR UPDATE` on PostgreSQL), so two uploads at the same moment cannot both take the
  last free megabytes.
- **Saved work is never deleted because a plan ended.** Work beyond the limits can be opened,
  downloaded, renamed and deleted, but nothing new is saved until it fits again. Saving new work
  of a paid tool needs that tool in the plan; opening it does not.
- **Writes and deletes are ordered so a failure leaves at most a stray file**, never a row without
  its file: a new file is stored before its row is committed (and removed again if the commit
  fails); a deleted file's row goes first and the file after the commit. `chart-studio-admin
  storage --clean` removes files that no row uses, once they are an hour old.
- **The same file saved again in a project is kept once**: same checksum, name and header setting.
  Saving a chart and an XRD analysis of one file stores it once.
- **Someone else's work answers 404**, as if it did not exist, so ids cannot be probed.
- **Refusals carry a code**: `{"detail": {"code": "storage_full", "message": "..."}}`, so the page
  shows the right message in its own language and links to the plans when a bigger one helps.
- **Saved work is opened from an address**: `/?open=<analysis>` or `/?file=<file>&tool=<tool>`.
  The page downloads the original file and reads it again as if it had just been uploaded, so
  every tool keeps a single way of reading files.

## Consequences

- The database stays small and quick to back up; the files folder has to be backed up with it
  (step 7). A backup of one without the other gives rows without files or files without rows,
  which `chart-studio-admin storage` reports.
- One backend server reads and writes the folder. Running several needs a shared store, which is
  the reason for the `FileStore` interface.
- Saved results take room: an XRD analysis of 3,000 points takes about 200 KB. The 5 MB cap and the
  plan's storage keep that in check.
- Opening a saved file sends it to the browser and back to the server to be read. Files are at
  most 10 MB, so this is quick; a server-side "read a saved file" endpoint can be added if it ever
  is not.
