# Qualitx ERP

The ERP runs as a separate Node.js 22+ application from this directory. The website's root Vercel project continues to build the static marketing site.

## Local preview

From the repository root, run `node erp/server.mjs --demo` and open `http://127.0.0.1:4174`. The local demo stores records in `erp/.data/demo-4174.sqlite` and disables CNIC uploads. If you set `ERP_PORT`, keep using that port to reopen the same database. This local mode uses a separate database from the private deployment. Sign in with username `admin` and sample password `QualitxDemo!2026`. You can override the sample password with `ERP_ADMIN_PASSWORD`.

## Private deployment

Run `node erp/server.mjs` as a dedicated service on a persistent host. Use a reverse proxy on the same host to terminate HTTPS for `erp.qualitxinc.com` and forward it to the loopback port. Put the ERP behind your organization's access controls or apply login rate limiting at the proxy. Sign in as `admin` with the configured password. Sessions expire after eight hours or when the server restarts. The sample password is available only in local demo mode.

Provide these settings through the host's secret and environment configuration:

| Setting | Value |
| --- | --- |
| `ERP_ORIGIN` | The full HTTPS origin, for example `https://erp.qualitxinc.com` |
| `ERP_PORT` | Loopback listening port. Defaults to `4174`. |
| `ERP_ADMIN_PASSWORD` | A strong, unique password with 16–512 characters |
| `ERP_DOCUMENT_KEY` | A stable 32-byte key represented by 64 hex characters |
| `ERP_DATA_DIR` | Directory on a persistent volume restricted to the service account |

Employee images are encrypted in the database with AES-256-GCM. Only authenticated administrators may fetch them. Store backups and the document key securely and separately. Back up SQLite using its online backup mechanism or with the service stopped. Retain the existing key when redeploying so the app can still read stored images.

Monthly budgets are fixed recurring targets. Salary estimates use current active employee records and full monthly salaries for employees who joined by the end of the selected month. Expenses and income are grouped by entry date, and income totals sum the amounts recorded under each project or stakeholder. There are no allocation percentages or historical payroll snapshots.

## ERP users

The configured `admin` account is the primary administrator. Open **Users** to create additional accounts with individual usernames and passwords. Administrators can manage all records and accounts. ERP Users can view and add expense and income entries. Administrators retain access to corrections, project setup, employees, CNIC images, salary payouts, and bank records.

From **Users**, administrators can disable or re-enable other accounts. Disabling an account also revokes its active sessions. Additional credentials are stored as salted scrypt password hashes, and the primary administrator is configured through the environment.

## Bank account and monthly settlement

Set the Qualitx bank opening date and balance before reconciling activity. Qualitx income adds to the bank ledger automatically, and Qualitx-paid expenses reduce it. Partner income stays with its recipient until settlement. Existing income entries default to Qualitx after the migration and can be edited to correct the recipient.

The monthly settlement reserves 1% of all recorded income for donations, then deducts the fixed salary and office budgets. The positive remainder is split equally in paisa between Hamza Majid and Abdul Rehman. An odd paisa stays with Qualitx. Each partner's share is increased by personally paid expenses and reduced by income already received. A negative result is a deposit owed to Qualitx and a positive result is a payout owed by Qualitx. Record actual partner transfers in the bank tab against the month they settle.

Use **Salary Payout** to record payments for the selected reporting month. The page lists active employees who have joined by month end and preserves already-paid rows even when an employee becomes inactive or is removed. Net transferred is salary plus bonus minus loan deduction. **Pay** records that amount against the bank ledger on the selected payment date. Edit the row and use **Save correction** to replace the original deduction. These actions record a transfer that has already been made outside the ERP. The bank tab also projects the balance after pending salaries, using the employee salary on file until a payment is recorded. Previously recorded monthly payroll totals remain in the ledger and block per-employee payments for the same month until reversed. The donation reserve is part of the allocation calculation. A donation affects cash when entered as an expense with Qualitx as payer.

### Employee loans

Set the employee's Loan amount to the total issued in PKR, including amounts already repaid. For example, after issuing another PKR 5,000, increase the total issued by PKR 5,000. Loan remaining is the total issued less loan deductions from recorded salary payouts. The payout page previews the remaining balance, and paying a salary or correcting a past deduction updates it. Existing deductions are preserved and treated as fully repaid amounts when a loan is first initialized, so enter any outstanding amount on top of those prior deductions.

## Container deployment for erp.qualitxinc.com

The Dockerfile in this directory runs the ERP as a service with a mounted SQLite database. For Railway, use the `erp` Git branch, set the service root to `/erp`, and attach a persistent volume at `/data`. Configure the service as a single instance with a `/healthz` health check. Set `ERP_ORIGIN=https://erp.qualitxinc.com`, `ERP_ADMIN_PASSWORD`, and `ERP_DOCUMENT_KEY` in the host's secret settings. The image uses the host's `PORT` by default. Its startup script prepares volume permissions and runs Node as the unprivileged `node` user.

Add `erp.qualitxinc.com` as the service's custom domain. Replace the `erp` CNAME in your DNS provider using the service's generated value and add its domain verification TXT record. Use the DNS values supplied by the hosting provider for the new service.

### Bring over existing local records

Create a production-format copy on the local machine with the same `ERP_DOCUMENT_KEY` that the hosted service will use:

```sh
node erp/export-demo.mjs erp/.data/demo-4176.sqlite erp/.data/erp.sqlite
```

The export keeps the demo database intact and encrypts the uploaded photos in the copy. Transfer the copy privately to the persistent volume as `/data/erp.sqlite` before starting the production service with those records. The export rejects an existing destination. Run a backup before replacing any hosted database and keep database copies out of Git and container images. The configured production admin password governs the primary account. Additional users retain their existing credentials and roles.

## Vercel deployment

Create a dedicated Vercel project in the Qualitx team and link it to the `erp` branch of this repository with `erp/` as the root directory. The checked-in Vercel configuration serves the UI and API through a Node.js 22 function. Attach a fresh Turso Cloud database to the ERP project and configure these production variables:

| Setting | Value |
| --- | --- |
| `ERP_ORIGIN` | `https://erp.qualitxinc.com` |
| `ERP_ALTERNATE_ORIGIN` | Optional secondary origin such as `https://qualitx-erp.vercel.app` |
| `ERP_ADMIN_PASSWORD` | A private administrator password with 16–512 characters |
| `ERP_DOCUMENT_KEY` | A stable 32-byte key represented by 64 hex characters |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Supplied by the Turso integration for this project's database |

For a manually packaged release, run `vercel build --prod` from the linked repository checkout, then `node erp/build-vercel.mjs .vercel/output` to include the HTML, CSS and images alongside the function. Publish the resulting artifact with `vercel deploy --prebuilt --prod`.

The hosted app stores records, session tokens, and sign-in limits in Turso so they work across Vercel instances. Image uploads on Vercel accept files up to 1 MB each. The maximum protects the combined photo and CNIC upload from the function request-size limit. Image data stays encrypted and is served through authenticated employee document routes.

For a database migration, install the ERP dependencies with `npm ci --prefix erp`, then run the import from a trusted machine with its production Turso credentials and document key set:

```sh
node erp/import-vercel.mjs erp/.data/demo-4176.sqlite
```

The import reads a consistent SQLite snapshot, encrypts photos, and copies records and ERP accounts in a single transaction. It rejects an already populated target. It leaves the source intact and excludes local sign-in sessions. For preview testing, use synthetic records and a separate preview database. Assign `erp.qualitxinc.com` to the ERP project after validating sign-in and data. Keep the marketing site's domain on its current project.
