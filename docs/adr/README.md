# Architecture decision records

Each important technical choice gets a short record: what had to be decided, what was chosen,
and what follows from it. A record is not edited once it is accepted. When a decision changes,
a new record replaces it and the old one is marked "Replaced by".

| Number | Decision | Status |
| --- | --- | --- |
| [0001](0001-postgresql-sqlalchemy-alembic.md) | PostgreSQL, SQLAlchemy and Alembic for the data | Accepted |
| [0002](0002-subscriptions-and-feature-access.md) | Subscriptions, and which parts are free | Accepted |
| [0003](0003-accounts-and-sessions.md) | Accounts: cookie sessions, Argon2id and refusing other sites | Accepted |
| [0004](0004-card-transfer-payments.md) | Card-to-card payments with a unique amount, confirmed by an admin | Accepted |
| [0005](0005-saved-work-and-file-store.md) | Saved work: projects, a file store on disk and the limits of each plan | Accepted |
| [0006](0006-admin-and-operations.md) | Admin pages and running the site: refunds, reminders, limits, headers and logs | Accepted |
| [0007](0007-production-and-launch.md) | Production and launch: a server in Iran, images sent from CI, Caddy, backups and the legal pages | Accepted |
| [0008](0008-shared-spectrum-engine.md) | A shared spectrum engine and one workspace for every tool | Accepted |
| [0009](0009-ftir-functional-groups.md) | FTIR: absorbance, the rubberband baseline and functional groups as ranked candidates | Accepted |
| [0010](0010-uvvis-band-gap.md) | UV-Vis: the band gap from an automatic Tauc fit, and its correction | Accepted |
| [0011](0011-pl-energy-axis.md) | PL: bands fitted on the energy axis, and the excitation light kept out | Accepted |
| [0012](0012-xps-library-and-quantification.md) | XPS: a line library built from Scofield and NIST, and how elements are found and quantified | Accepted |
| [0013](0013-eds-top-hat-and-standardless-quantification.md) | EDS: the top-hat filter, a self-corrected calibration, and standardless quantification | Accepted |
| [0014](0014-xas-normalization-and-autobk.md) | XAS: normalization as Athena does it, AUTOBK, and no path fitting | Accepted |
| [0015](0015-nmr-multiplets-and-integrals.md) | NMR: first-order multiplets by peeling couplings, integrals against one signal, and JCAMP-DX | Accepted |
| [0016](0016-ms-isotope-patterns-and-adducts.md) | MS: isotope patterns grouped by neutrons, adducts by polarity, and mzML | Accepted |
| [0017](0017-thermal-steps-and-dsc-peaks.md) | TGA steps between plateaus, and DSC peaks found in the slope | Accepted |
| [0018](0018-tpdr-components-and-redhead.md) | TPD and TPR: components over a straight baseline, and Redhead solved exactly | Accepted |

## Writing a new one

Copy the layout of the last record and give it the next number:

```text
# NNNN. Title

- Status: Proposed | Accepted | Replaced by NNNN
- Date: YYYY-MM-DD

## Context
## Decision
## Consequences
```
