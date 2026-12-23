import { donationStartMonth } from './accounting.mjs';

export const initialProjects = ['Upwork H', 'Upwork A', 'Navigo', 'TOT', 'Xupervisor', 'Volopa', 'Upwork Z', 'WizJob'];

async function schemaVersion(db) {
  const table = await db.get("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='erp_schema'");
  return table ? (await db.get('SELECT MAX(version) AS version FROM erp_schema')).version : 0;
}

export async function initializeDatabase(db, { allowMigrations = true } = {}) {
  const version = await schemaVersion(db);
  if (version >= 5 || (!allowMigrations && version >= 3)) return version;
  if (!allowMigrations) throw new Error('ERP schema version 3 is required. Hosted startup cannot run migrations.');
  if (version < 1) await initializeBaseSchema(db);
  if (version < 3) await migrateDonations(db);
  if (version < 4) await db.transaction(async () => {
    await db.exec(`CREATE TABLE IF NOT EXISTS partner_loans (
      id INTEGER PRIMARY KEY AUTOINCREMENT, partner TEXT NOT NULL, date TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('Opening debt','Withdrawal','Repayment')),
      amount INTEGER NOT NULL CHECK(amount>0), note TEXT NOT NULL,
      voidReason TEXT, voidBy TEXT
    ); INSERT OR IGNORE INTO erp_schema VALUES(4);`);
  });
  await db.transaction(async () => {
    await db.exec(`CREATE TABLE IF NOT EXISTS personal_loans (
      id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL,
      partner TEXT NOT NULL CHECK(partner IN ('Hamza','Abdul Rehman')),
      kind TEXT NOT NULL CHECK(kind IN ('Loan','Repayment')),
      amount INTEGER NOT NULL CHECK(amount>0), note TEXT NOT NULL,
      voidReason TEXT, voidBy TEXT
    ); INSERT OR IGNORE INTO erp_schema VALUES(5);`);
  });
  return 5;
}

async function migrateDonations(db) {
  await db.transaction(async () => {
    await db.exec(`CREATE TABLE IF NOT EXISTS employee_invitations (
      token TEXT PRIMARY KEY, expires INTEGER NOT NULL, salary INTEGER NOT NULL,
      joinDate TEXT NOT NULL, leaveQuota INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS donation_office_budgets (
      month TEXT PRIMARY KEY, office INTEGER NOT NULL
    ); INSERT OR IGNORE INTO erp_schema VALUES(2);`);
    await db.run('INSERT OR IGNORE INTO donation_office_budgets SELECT ?,office FROM budget WHERE id=1', donationStartMonth);
    await db.run('INSERT OR IGNORE INTO erp_schema VALUES(3)');
  });
}

async function initializeBaseSchema(db) {
  await db.transaction(async () => {
    if (await schemaVersion(db) >= 1) return;
    await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, username TEXT NOT NULL COLLATE NOCASE UNIQUE, name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin','user')), active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
      salt TEXT NOT NULL, passwordHash TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS erp_sessions (
      token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires INTEGER NOT NULL, generation TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS erp_login_attempts (
      peer TEXT PRIMARY KEY, expires INTEGER NOT NULL, attempts INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS budget (id INTEGER PRIMARY KEY CHECK(id=1), salary INTEGER NOT NULL, office INTEGER NOT NULL);
    INSERT OR IGNORE INTO budget VALUES(1, 0, 0);
    CREATE TABLE IF NOT EXISTS bank_opening (id INTEGER PRIMARY KEY CHECK(id=1), date TEXT NOT NULL, amount INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS payroll (
      month TEXT PRIMARY KEY, date TEXT NOT NULL, amount INTEGER NOT NULL, employees INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS salary_payouts (
      month TEXT NOT NULL, employee INTEGER NOT NULL, name TEXT NOT NULL, date TEXT NOT NULL,
      salary INTEGER NOT NULL CHECK(salary>=0), bonus INTEGER NOT NULL CHECK(bonus>=0),
      loan INTEGER NOT NULL CHECK(loan>=0 AND loan<=salary+bonus), revision INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY(month,employee)
    );
    CREATE TABLE IF NOT EXISTS employee_loans (
      employee INTEGER PRIMARY KEY, amount INTEGER NOT NULL CHECK(amount>=0)
    );
    CREATE INDEX IF NOT EXISTS salary_payouts_by_employee ON salary_payouts(employee);
    INSERT OR IGNORE INTO employee_loans(employee,amount)
      SELECT employee,SUM(loan) FROM salary_payouts GROUP BY employee HAVING SUM(loan)>0;
    CREATE VIEW IF NOT EXISTS employee_loan_balances AS
      SELECT l.employee, l.amount AS loanAmount, l.amount-COALESCE(SUM(p.loan),0) AS loanRemaining
        FROM employee_loans l LEFT JOIN salary_payouts p ON p.employee=l.employee GROUP BY l.employee;
    CREATE TABLE IF NOT EXISTS bank_transfers (
      id INTEGER PRIMARY KEY, date TEXT NOT NULL, month TEXT NOT NULL, partner TEXT NOT NULL, amount INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS employees (
      id INTEGER PRIMARY KEY, firstName TEXT NOT NULL, lastName TEXT NOT NULL,
      salary INTEGER NOT NULL, joinDate TEXT NOT NULL, leaveQuota INTEGER NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('Active','Inactive'))
    );
    CREATE TABLE IF NOT EXISTS documents (
      employee INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE, kind TEXT NOT NULL,
      mime TEXT NOT NULL, payload BLOB NOT NULL, PRIMARY KEY(employee,kind)
    );
    CREATE TABLE IF NOT EXISTS projects (id INTEGER PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE);
    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY, date TEXT NOT NULL, category TEXT NOT NULL,
      payer TEXT NOT NULL, description TEXT NOT NULL, amount INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS income (
      id INTEGER PRIMARY KEY, date TEXT NOT NULL, project INTEGER NOT NULL REFERENCES projects(id),
      description TEXT NOT NULL, amount INTEGER NOT NULL, recipient TEXT NOT NULL DEFAULT 'Qualitx'
    );
    `);
    if (!(await db.all("PRAGMA table_info('income')")).some(column => column.name === 'recipient')) {
      await db.exec("ALTER TABLE income ADD COLUMN recipient TEXT NOT NULL DEFAULT 'Qualitx'");
    }
    if (!await db.get('SELECT 1 FROM projects LIMIT 1')) {
      for (const name of initialProjects) await db.run('INSERT INTO projects(name) VALUES(?)', name);
    }
    await db.exec('CREATE TABLE IF NOT EXISTS erp_schema(version INTEGER PRIMARY KEY); INSERT OR IGNORE INTO erp_schema VALUES(1);');
  });
}
