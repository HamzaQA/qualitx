# Qualitx ERP

The ERP runs as a separate Node.js 22+ application from this directory. The website's root Vercel project continues to build the static marketing site.

## Persistent local testing

On the configured development machine use `npm run local --prefix erp` from the repository root. Open http://127.0.0.1:4198 and sign in as `admin`. The initial local password is in `erp/.data/local/admin-password.txt`. After changing it in the app, use the new password.

Keep using the existing `erp/.data/local/erp.sqlite` and its local document key across testing sessions. The launcher never imports production data or replaces the database. Keep the entire private directory out of Git and deployments. Use the separate demo only when an empty sandbox is specifically needed.

## Local preview

From the repository root, install dependencies with `npm ci --prefix erp`, run `node erp/server.mjs --demo` and open `http://127.0.0.1:4174`. The local demo stores records in `erp/.data/demo-4174.sqlite` and disables CNIC uploads. If you set `ERP_PORT`, keep using that port to reopen the same database. This local mode uses a separate database from the private deployment. Sign in with username `admin` and sample password `QualitxDemo!2026`. You can override the sample password with `ERP_ADMIN_PASSWORD`.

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

Monthly budgets are fixed recurring targets. The overview, income and expense ledgers, and monthly settlement use the selected calendar month. Income and expenses appear in the month of the transaction date. The overview includes salaries in the month of the payment date.

## ERP users

The configured `admin` account is the primary administrator. Open **Users** to create additional accounts with individual usernames and passwords. Administrators can manage all records and accounts. ERP Users can view and add expense and income entries. Administrators retain access to corrections, project setup, employees, CNIC images, salary payouts, and bank records.

From **Users**, administrators can disable or re-enable other accounts. Disabling an account also revokes its active sessions. Additional credentials are stored as salted scrypt password hashes, and the primary administrator starts with the configured environment password. After the first in-app password change, the saved hash overrides that password. All accounts can change their own password with the current one. Administrators can reset other non-primary accounts and edit their names and roles. Password and role changes revoke sessions.

## Personal loans

Administrators can record personal loans between Hamza Majid and Abdul Rehman. Choose the card naming the borrower, then record a loan or partial repayment. The two balances are tracked independently across all dates. The net figure is informational. Personal entries never affect company funds, payroll or monthly settlement.

## Partner loans

In **Bank Account**, record each partner’s opening debt for historical borrowing already reflected in the initial bank balance. Use withdrawals for new borrowing and repayments for funds returned to the bank. The history spans all dates. Only withdrawals and repayments from the bank opening date affect cash. These entries never affect profit sharing or employee loans. To correct an error, void the entry with a reason and record the replacement. Repayments must be covered on their transaction dates.

## Employee PDFs

In **Employees**, choose an experience letter or salary slip. Enter the designation and optional CNIC for that document. The ERP does not save those fields. Review the employment dates and salary before downloading. Salary slips use one to three consecutive individual pay periods. Currently employed defaults to the employee’s active status and affects only the PDF. Basic salary excludes the PKR 5,000 fuel allowance already included in recorded salary. Total salary includes bonus. Any loan deduction and net paid appear separately. Each PDF uses the blank Qualitx letterhead. Use Latin characters for the built-in PDF font.

## Bank account and monthly settlement

Set the Qualitx bank opening date and balance before reconciling activity. The account balance includes recorded bank activity from the opening date through today. Qualitx income adds to the bank ledger automatically, and Qualitx-paid expenses reduce it. Partner income stays with its recipient until settlement. Existing income entries default to Qualitx after the migration and can be edited to correct the recipient.

From December 2026, the monthly settlement sets aside 5% of the office budget for donations. The rest stays available for office expenses. The Overview shows Donation expenses separately and carries the reserve forward across months. Donation expenses dated from December 2026 reduce the reserve regardless of payer. Office budget changes apply from the current calendar month onward. The settlement deducts the fixed salary and full office budgets before splitting the remainder. The positive remainder is split equally in paisa between Hamza Majid and Abdul Rehman. An odd paisa stays with Qualitx. Each partner's share is increased by personally paid expenses and reduced by income already received. A negative result is a deposit owed to Qualitx and a positive result is a payout owed by Qualitx. Record actual partner transfers in the bank tab against the month they settle.

Use **Salary Payout** to record payments for the month before the selected reporting month. For example, December reporting shows November salaries. The page lists active employees who have joined by the end of the salary month and preserves already-paid rows even when an employee becomes inactive or is removed. Net transferred is salary plus bonus minus loan deduction. **Pay** records that amount against the bank ledger on the selected payment date. Edit the row and use **Save correction** to replace the original deduction. These actions record a transfer that has already been made outside the ERP. Previously recorded monthly payroll totals remain in the ledger and block per-employee payments for the same month until reversed. The donation reserve is part of the allocation calculation. A donation affects cash when entered as an expense with Qualitx as payer.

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

Both Vercel projects deploy from GitHub `main`. The website project (`qualitx`) builds the repository root. The ERP project (`qualitx-erp`) builds `erp/`. Develop on local branches and merge approved changes into `main`. Keep these settings on the ERP project only:

| Setting | Value |
| --- | --- |
| `ERP_ORIGIN` | `https://erp.qualitxinc.com` |
| `ERP_ALTERNATE_ORIGIN` | Optional secondary origin such as `https://qualitx-erp.vercel.app` |
| `ERP_ADMIN_PASSWORD` | A private administrator password with 16–512 characters |
| `ERP_DOCUMENT_KEY` | A stable 32-byte key represented by 64 hex characters |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Supplied by the Turso integration for this project's database |

Hosted startup requires schema version 3 or later and never runs migrations. Partner loans require version 4 and personal loans require version 5. Earlier schemas hide the corresponding pages and reject entry requests. Manage database upgrades separately from deployment. Keep the existing database and encryption key when changing deployment settings.

The hosted app stores records, session tokens, and sign-in limits in Turso so they work across Vercel instances. Image uploads on Vercel accept files up to 1 MB each. The maximum protects the combined photo and CNIC upload from the function request-size limit. Image data stays encrypted and is served through authenticated employee document routes.

For a database migration, install the ERP dependencies with `npm ci --prefix erp`, then run the import from a trusted machine with its production Turso credentials and document key set:

```sh
node erp/import-vercel.mjs erp/.data/demo-4176.sqlite
```

The import reads a consistent SQLite snapshot, encrypts photos, and copies records and ERP accounts in a single transaction. It rejects an already populated target. It leaves the source intact and excludes local sign-in sessions. For preview testing, use synthetic records and a separate preview database. Assign `erp.qualitxinc.com` to the ERP project after validating sign-in and data. Keep the marketing site's domain on its current project.

## Employee onboarding links

In **Employees**, choose **Create employee link**, enter the monthly salary, join date, and leave quota, then copy the generated link and send it privately to one employee. Create a separate link for each new employee. Links expire after seven days and can be used once. Copy the link before leaving the workspace because the ERP does not display it again after a page reload.

Employees open the link without an ERP account, enter their names, and can upload an employee photo and CNIC images. Submission creates an active employee record with the administrator's payroll settings. Use **Add employee** or **Edit employee** for records that already exist. To try the workflow with sample data, use the local demo, where CNIC uploads are disabled.

Choose **Get shared form link** to copy one reusable form link for your employee group. Employees enter their names and join dates. These submissions appear as inactive employee records with salary and leave quota set to zero. Review and activate each record in Employees when it is ready for payroll.
