import { createServer } from 'node:http';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { bankRecipient, monthlySettlement, partners } from './accounting.mjs';
import { encryptDocument, decryptDocument } from './document-crypto.mjs';

const demo = process.argv.includes('--demo');
const samplePassword = 'QualitxDemo!2026';
const password = process.env.ERP_ADMIN_PASSWORD ?? (demo ? samplePassword : undefined);
const secret = process.env.ERP_DOCUMENT_KEY;
const port = Number(process.env.ERP_PORT || process.env.PORT || 4174);
const bindHost = demo ? '127.0.0.1' : (process.env.ERP_BIND_HOST || '127.0.0.1');
const origin = process.env.ERP_ORIGIN || `http://127.0.0.1:${port}`;
const originURL = new URL(origin);
const loopback = ['127.0.0.1', '[::1]', 'localhost'].includes(originURL.hostname);
if (demo && !loopback) throw new Error('Demo mode is only available on localhost.');
if (!loopback && originURL.protocol !== 'https:') throw new Error('Use an HTTPS origin for private deployment.');
if (!password || password.length < 16 || password.length > 512 || (!demo && !/^[a-f0-9]{64}$/i.test(secret ?? ''))) {
  throw new Error('Set ERP_ADMIN_PASSWORD (16–512 characters) and ERP_DOCUMENT_KEY (64 hex characters for private mode).');
}
if (!demo && password === samplePassword) throw new Error('Set a private administrator password.');
const key = demo ? null : Buffer.from(secret, 'hex');
const directory = process.env.ERP_DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || fileURLToPath(new URL('./.data/', import.meta.url));
if (process.env.RAILWAY_ENVIRONMENT_ID &&
    (!process.env.RAILWAY_VOLUME_MOUNT_PATH || resolve(directory) !== resolve(process.env.RAILWAY_VOLUME_MOUNT_PATH))) {
  throw new Error('Mount a persistent volume at ERP_DATA_DIR before starting the ERP on Railway.');
}
process.umask(0o077);
mkdirSync(directory, { recursive: true, mode: 0o700 });
const db = new DatabaseSync(resolve(directory, demo ? `demo-${port}.sqlite` : 'erp.sqlite'));
db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY, username TEXT NOT NULL COLLATE NOCASE UNIQUE, name TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('admin','user')), active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
    salt TEXT NOT NULL, passwordHash TEXT NOT NULL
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
    description TEXT NOT NULL, amount INTEGER NOT NULL
  );
`);
if (!db.prepare("PRAGMA table_info('income')").all().some(column => column.name === 'recipient')) {
  db.exec("ALTER TABLE income ADD COLUMN recipient TEXT NOT NULL DEFAULT 'Qualitx'");
}
const initialProjects = ['Upwork H', 'Upwork A', 'Navigo', 'TOT', 'Xupervisor', 'Volopa', 'Upwork Z', 'WizJob'];
if (!db.prepare('SELECT 1 FROM projects LIMIT 1').get()) {
  for (const name of initialProjects) db.prepare('INSERT INTO projects(name) VALUES(?)').run(name);
}
const payers = [bankRecipient, ...partners];
const categories = [
  'Internet', 'Electricity', 'Grocery', 'Food', 'Gas', 'Commitee', 'Chairs Sale/Purchase',
  'Team Lunch/Dinner/pool', 'New Laptop', 'Rent', 'LinkedIn Sales Nav', 'Resource Upwork Refund',
  'Tax', 'Donation', 'STC Charges', 'Parking', 'Water', 'Misc', 'Skype number/ChatGPt',
  'Freelancer/Gsuite', 'Abdul Upwork', 'godayy', 'PSEB', 'MailTrack', 'Rubeet Upwork', 'Ezaaz Upwork',
];
const kinds = ['photo', 'cnicFront', 'cnicBack'];
const primaryAccount = { id: 0, username: 'admin', name: 'Primary administrator', role: 'admin', active: true };
const passwordDigest = (value, salt) => scryptSync(value, salt, 64);
const primarySalt = randomBytes(16).toString('hex');
const primaryHash = passwordDigest(password, primarySalt);
const secureCookie = originURL.protocol === 'https:';
const cookieName = secureCookie ? '__Host-qualitx_erp' : `qualitx_erp_${port}`;
const sessionMaxAge = 8 * 60 * 60;
const sessions = new Map();
const loginWindow = 15 * 60 * 1000;
const loginFailures = new Map();
const publicAssets = new Set(['/login', '/login.js', '/style.css', '/qualitx-mark.png']);

function sessionToken(request) {
  const prefix = cookieName + '=';
  const token = request.headers.cookie?.split(';').map(value => value.trim()).find(value => value.startsWith(prefix))?.slice(prefix.length);
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const session = sessions.get(token);
  if (session?.expires > Date.now()) return token;
  sessions.delete(token);
  return null;
}
function sessionUser(token) {
  if (!token) return null;
  const { userId } = sessions.get(token);
  if (userId === 0) return primaryAccount;
  const account = db.prepare('SELECT id,username,name,role,active FROM users WHERE id=? AND active=1').get(userId);
  if (account) return account;
  sessions.delete(token);
  return null;
}
function setSessionCookie(response, token, maxAge) {
  response.setHeader('Set-Cookie', `${cookieName}=${token}; Max-Age=${maxAge}; Path=/; HttpOnly; SameSite=Strict${secureCookie ? '; Secure' : ''}`);
}
function signIn(request, response, credentials) {
  const now = Date.now();
  const peer = request.socket.remoteAddress;
  const failures = (loginFailures.get(peer) ?? []).filter(time => now - time < loginWindow);
  if (failures.length >= 10) {
    response.setHeader('Retry-After', String(Math.ceil((failures[0] + loginWindow - now) / 1000)));
    throw new RequestError('Too many sign-in attempts. Try again later.', 429);
  }
  const username = typeof credentials.username === 'string' ? credentials.username.trim().toLowerCase() : '';
  const candidate = typeof credentials.password === 'string' ? credentials.password : '';
  const row = username === primaryAccount.username ? primaryAccount
    : db.prepare('SELECT * FROM users WHERE username=?').get(username);
  const expected = row?.id ? Buffer.from(row.passwordHash, 'hex') : primaryHash;
  const supplied = passwordDigest(candidate, row?.salt ?? primarySalt);
  if (!timingSafeEqual(supplied, expected) || !row?.active) {
    loginFailures.set(peer, [...failures, now]);
    throw new RequestError('Incorrect username or password.', 401);
  }
  loginFailures.delete(peer);
  sessions.delete(sessionToken(request));
  for (const [token, session] of sessions) {
    if (session.expires <= now) sessions.delete(token);
  }
  if (sessions.size >= 100) sessions.delete(sessions.keys().next().value);
  const token = randomBytes(32).toString('base64url');
  sessions.set(token, { userId: row.id, expires: now + sessionMaxAge * 1000 });
  setSessionCookie(response, token, sessionMaxAge);
}
const assets = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/login': ['login.html', 'text/html; charset=utf-8'],
  '/login.js': ['login.js', 'application/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/qualitx-mark.png': ['qualitx-mark.png', 'image/png'],
  '/app.js': ['app.js', 'application/javascript; charset=utf-8'],
};
class RequestError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
function string(value, label, limit, optional = false) {
  if (typeof value !== 'string' || value.trim().length > limit || (!optional && !value.trim())) {
    throw new RequestError(`Enter a valid ${label}.`);
  }
  return value.trim();
}
function integer(value, label, min = 0, max = 1_000_000_000_000) {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new RequestError(`Enter a valid ${label}.`);
  return value;
}
function createUser(body) {
  const username = string(body.username, 'username', 40).toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(username)) {
    throw new RequestError('Use 3–40 letters, numbers, periods, underscores, or hyphens for the username.');
  }
  if (username === primaryAccount.username || db.prepare('SELECT 1 FROM users WHERE username=?').get(username)) {
    throw new RequestError('That username is already in use.', 409);
  }
  const name = string(body.name, 'full name', 100);
  const role = choice(body.role, ['admin','user'], 'role');
  if (typeof body.password !== 'string' || body.password.length < 16 || body.password.length > 512 || !body.password.trim()) {
    throw new RequestError('Use a password with 16–512 characters.');
  }
  const salt = randomBytes(16).toString('hex');
  const hash = passwordDigest(body.password, salt).toString('hex');
  const result = db.prepare('INSERT OR IGNORE INTO users(username,name,role,salt,passwordHash) VALUES(?,?,?,?,?)')
    .run(username, name, role, salt, hash);
  if (!result.changes) throw new RequestError('That username is already in use.', 409);
  return { id: Number(result.lastInsertRowid) };
}
function setUserActive(id, active, adminId) {
  if (typeof active !== 'boolean') throw new RequestError('Choose a valid status.');
  if (id === adminId) throw new RequestError('You cannot disable your own account.');
  const result = db.prepare('UPDATE users SET active=? WHERE id=?').run(Number(active), id);
  if (!result.changes) throw new RequestError('User not found.', 404);
  if (!active) {
    for (const [token, session] of sessions) {
      if (session.userId === id) sessions.delete(token);
    }
  }
  return { active };
}
function date(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new RequestError('Enter a valid date.');
  const parsed = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(+parsed) || parsed.toISOString().slice(0, 10) !== value) throw new RequestError('Enter a valid date.');
  return value;
}
function choice(value, list, label) {
  if (!list.includes(value)) throw new RequestError(`Choose a valid ${label}.`);
  return value;
}
async function jsonBody(request, maximumBytes = 21_000_000) {
  if (request.headers.origin && request.headers.origin !== origin) throw new RequestError('Origin mismatch.', 403);
  if (request.headers['sec-fetch-site'] === 'cross-site') throw new RequestError('Origin mismatch.', 403);
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') throw new RequestError('Expected JSON.', 415);
  let bytes = 0;
  const chunks = [];
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > maximumBytes) throw new RequestError('Upload is too large.', 413);
    chunks.push(chunk);
  }
  let parsed;
  try { parsed = JSON.parse(Buffer.concat(chunks)); } catch { throw new RequestError('Invalid JSON.'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new RequestError('Expected a JSON object.');
  return parsed;
}
function image(value, kind) {
  if (value === undefined || value === null) return value;
  if (demo && kind !== 'photo') throw new RequestError('CNIC uploads are disabled in the demo.');
  if (typeof value !== 'string') throw new RequestError('Invalid image.');
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(value);
  if (!match) throw new RequestError('Upload a JPEG, PNG, or WebP image.');
  const [, mime, encoded] = match;
  const data = Buffer.from(encoded, 'base64');
  if (!data.length || data.length > 5_000_000) throw new RequestError('Each image must be 5 MB or smaller.');
  const matchesMime = {
    'image/png': data.subarray(0, 8).toString('hex') === '89504e470d0a1a0a',
    'image/jpeg': data.subarray(0, 3).toString('hex') === 'ffd8ff',
    'image/webp': data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP',
  };
  if (!matchesMime[mime]) throw new RequestError('Image contents do not match the file format.');
  return { mime, data };
}
function requireRow(table, id) {
  if (!db.prepare(`SELECT id FROM ${table} WHERE id=?`).get(id)) throw new RequestError('Record not found.', 404);
}
function writeTransaction(operation) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = operation();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
const emptyLoan = { loanAmount: 0, loanRemaining: 0 };
function loanBalance(employee) {
  return db.prepare('SELECT loanAmount,loanRemaining FROM employee_loan_balances WHERE employee=?').get(employee) ?? emptyLoan;
}
function saveLoanAmount(employee, amount) {
  const { loanAmount, loanRemaining } = loanBalance(employee);
  if (amount < loanAmount - loanRemaining) throw new RequestError('Loan amount cannot be lower than the amount already repaid.');
  db.prepare('INSERT INTO employee_loans VALUES(?,?) ON CONFLICT(employee) DO UPDATE SET amount=excluded.amount').run(employee, amount);
}
function saveEmployee(body, id) {
  const fields = [
    string(body.firstName, 'first name', 80), string(body.lastName, 'last name', 80),
    integer(body.salary, 'monthly salary'), date(body.joinDate), integer(body.leaveQuota, 'leave quota', 0, 365),
    choice(body.status, ['Active', 'Inactive'], 'employee status'),
  ];
  const files = kinds.map(kind => [kind, image(body[kind], kind)]);
  const loan = body.loanAmount === undefined ? undefined : integer(body.loanAmount, 'loan amount');
  return writeTransaction(() => {
    if (id) {
      requireRow('employees', id);
      db.prepare('UPDATE employees SET firstName=?, lastName=?, salary=?, joinDate=?, leaveQuota=?, status=? WHERE id=?').run(...fields, id);
    } else {
      id = db.prepare('SELECT COALESCE(MAX(id),0)+1 AS id FROM (SELECT id FROM employees UNION ALL SELECT employee AS id FROM salary_payouts UNION ALL SELECT employee AS id FROM employee_loans)').get().id;
      db.prepare('INSERT INTO employees(id,firstName,lastName,salary,joinDate,leaveQuota,status) VALUES(?,?,?,?,?,?,?)').run(id, ...fields);
    }
    if (loan !== undefined) saveLoanAmount(id, loan);
    for (const [kind, file] of files) {
      if (file === null) db.prepare('DELETE FROM documents WHERE employee=? AND kind=?').run(id, kind);
      if (file) db.prepare('INSERT OR REPLACE INTO documents VALUES(?,?,?,?)').run(id, kind, file.mime, demo ? file.data : encryptDocument(key, file.data, id, kind));
    }
    return { id };
  });
}
function validMonth(month) {
  if (typeof month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new RequestError('Choose a valid month.');
  return month;
}
function eligibleEmployees(month) {
  return db.prepare("SELECT id, firstName || ' ' || lastName AS name, salary FROM employees WHERE status='Active' AND substr(joinDate,1,7)<=? ORDER BY lastName, firstName").all(month);
}
function salaryState(month, balances) {
  const eligible = eligibleEmployees(month);
  const paid = db.prepare('SELECT *, salary+bonus-loan AS transferred FROM salary_payouts WHERE month=? ORDER BY name,employee').all(month);
  const paidIds = new Set(paid.map(row => row.employee));
  return {
    legacy: db.prepare('SELECT * FROM payroll WHERE month=?').get(month),
    paid: paid.map(row => ({ ...row, ...(balances.get(row.employee) ?? emptyLoan) })),
    pending: eligible.filter(employee => !paidIds.has(employee.id))
      .map(row => ({ ...row, ...(balances.get(row.id) ?? emptyLoan) })),
  };
}
function saveSalaryPayout(month, employee, body, correction) {
  const salary = integer(body.salary, 'total salary');
  const bonus = integer(body.bonus, 'bonus');
  const loan = integer(body.loan, 'loan deduction', 0, salary + bonus);
  return writeTransaction(() => writeSalaryPayout(month, employee, body, correction, salary, bonus, loan));
}
function writeSalaryPayout(month, employee, body, correction, salary, bonus, loan) {
  const existing = db.prepare('SELECT * FROM salary_payouts WHERE month=? AND employee=?').get(month, employee);
  if (correction) {
    if (!existing) throw new RequestError('Salary payment not found.', 404);
    if (existing.revision !== body.revision) throw new RequestError('This payment has changed. Refresh before editing it.', 409);
    if (loan > loanBalance(employee).loanRemaining + existing.loan) throw new RequestError('Loan deduction cannot exceed the outstanding loan balance.');
    const updated = db.prepare('UPDATE salary_payouts SET salary=?,bonus=?,loan=?,revision=revision+1 WHERE month=? AND employee=? AND revision=?')
      .run(salary, bonus, loan, month, employee, body.revision);
    if (!updated.changes) throw new RequestError('This payment has changed. Refresh before editing it.', 409);
    return { transferred: salary + bonus - loan };
  }

  if (existing) throw new RequestError('This salary has already been paid. Edit the existing payment to correct it.', 409);
  if (db.prepare('SELECT 1 FROM payroll WHERE month=?').get(month)) throw new RequestError('This month has a legacy payroll entry. Reverse it before recording individual payments.', 409);
  const payee = eligibleEmployees(month).find(row => row.id === employee);
  if (!payee) throw new RequestError('This employee is not eligible for the selected month.', 404);
  if (loan > loanBalance(employee).loanRemaining) throw new RequestError('Loan deduction cannot exceed the outstanding loan balance.');
  const paymentDate = date(body.date);
  const opening = db.prepare('SELECT date FROM bank_opening WHERE id=1').get();
  if (paymentDate.slice(0, 7) < month) throw new RequestError('Payment date cannot be before the salary month.');
  if (!opening || paymentDate < opening.date) throw new RequestError('Set an opening date on or before the payment date.');
  db.prepare('INSERT INTO salary_payouts(month,employee,name,date,salary,bonus,loan) VALUES(?,?,?,?,?,?,?)')
    .run(month, employee, payee.name, paymentDate, salary, bonus, loan);
  return { transferred: salary + bonus - loan };
}
function bankState(month, salaries) {
  const opening = db.prepare('SELECT date, amount FROM bank_opening WHERE id=1').get();
  const payroll = salaries.legacy;
  const transfers = db.prepare('SELECT * FROM bank_transfers WHERE month=? ORDER BY date,id').all(month);
  const pendingPayroll = payroll ? null : {
    amount: salaries.pending.reduce((total, row) => total + row.salary, 0),
    employees: salaries.pending.length,
  };
  if (!opening || opening.date.slice(0, 7) > month) return { opening, payroll, transfers, pendingPayroll, balance: null, movements: [] };

  const movements = db.prepare(`
    WITH activity AS (
    SELECT date, 'Income' AS kind, projects.name AS label, amount*100 AS amount
      FROM income JOIN projects ON projects.id=income.project WHERE recipient='Qualitx'
    UNION ALL SELECT date, 'Expense',category,-amount*100 FROM expenses WHERE payer='Qualitx'
    UNION ALL SELECT date, 'Payroll',month,-amount*100 FROM payroll
    UNION ALL SELECT date, 'Salary payout',name,-(salary+bonus-loan)*100 FROM salary_payouts
    UNION ALL SELECT date, 'Partner transfer',partner,amount FROM bank_transfers
    )
    SELECT * FROM activity WHERE date BETWEEN ? AND ? ORDER BY date DESC
  `).all(opening.date, month + '-31');
  const balance = movements.reduce((total, row) => total + row.amount, opening.amount);
  return { opening, payroll, transfers, pendingPayroll, balance, movements: movements.filter(row => row.date.startsWith(month)) };
}
function state(month, user) {
  validMonth(month);
  const expenses = db.prepare("SELECT * FROM expenses WHERE date LIKE ? ORDER BY date DESC,id DESC").all(month + '-%');
  const income = db.prepare("SELECT i.*, p.name FROM income i JOIN projects p ON i.project=p.id WHERE i.date LIKE ? ORDER BY i.date DESC,i.id DESC").all(month + '-%');
  const projects = db.prepare('SELECT * FROM projects ORDER BY name').all();
  const { id, username, name, role } = user;
  const ledger = { demo, categories, payers, expenses, income, projects, user: { id, username, name, role } };
  if (role !== 'admin') return ledger;
  const budget = db.prepare('SELECT salary,office FROM budget WHERE id=1').get();
  const balances = new Map(db.prepare('SELECT * FROM employee_loan_balances').all()
    .map(({ employee, loanAmount, loanRemaining }) => [employee, { loanAmount, loanRemaining }]));
  const salaries = salaryState(month, balances);
  const bank = bankState(month, salaries);
  return {
    ...ledger, budget, bank, salaries,
    accounts: [primaryAccount, ...db.prepare('SELECT id,username,name,role,active FROM users ORDER BY username').all()],
    settlement: monthlySettlement({ income, expenses, budget, transfers: bank.transfers }),
    employees: db.prepare(`SELECT e.*, EXISTS(SELECT 1 FROM documents WHERE employee=e.id AND kind='photo') AS photo,
      EXISTS(SELECT 1 FROM documents WHERE employee=e.id AND kind='cnicFront') AS cnicFront,
      EXISTS(SELECT 1 FROM documents WHERE employee=e.id AND kind='cnicBack') AS cnicBack
      FROM employees e ORDER BY lastName,firstName,id`).all()
      .map(row => ({ ...row, ...(balances.get(row.id) ?? emptyLoan) })),
  };
}
function writeLedger(table, body, id) {
  const entryDate = date(body.date);
  const description = string(body.description ?? '', 'description', 1000, true);
  const amount = integer(body.amount, 'amount in PKR', 1);
  const fields = table === 'expenses'
    ? ['date,category,payer,description,amount', [entryDate, choice(body.category, categories, 'expense type'), choice(body.payer, payers, 'payer'), description, amount]]
    : ['date,project,description,amount,recipient', [entryDate, integer(body.project, 'project', 1), description, amount, choice(body.recipient ?? bankRecipient, payers, 'income recipient')]];
  const [columns, values] = fields;
  if (table === 'income') requireRow('projects', values[1]);
  if (!id) return { id: Number(db.prepare(`INSERT INTO ${table}(${columns}) VALUES(${values.map(() => '?').join(',')})`).run(...values).lastInsertRowid) };
  requireRow(table, id);
  db.prepare(`UPDATE ${table} SET ${columns.split(',').map(column => column + '=?').join(',')} WHERE id=?`).run(...values, id);
  return { id };
}

createServer(async (request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  const send = (status, value) => {
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify(value));
  };
  try {
    if (demo && request.headers.host !== originURL.host) throw new RequestError('Open the ERP using its localhost address.', 400);
    const url = new URL(request.url, origin);
    const method = request.method;
    const path = url.pathname;
    if (method === 'GET' && path === '/healthz') return send(200, { ok: true });
    const token = sessionToken(request);
    const user = sessionUser(token);
    if (method === 'POST' && path === '/api/login') {
      const body = await jsonBody(request, 4096);
      signIn(request, response, body);
      return send(200, { signedIn: true });
    }
    if (method === 'POST' && path === '/api/logout') {
      await jsonBody(request, 4096);
      if (token) sessions.delete(token);
      setSessionCookie(response, '', 0);
      return send(200, { signedOut: true });
    }
    if (method === 'GET' && ((path === '/' && !user) || (path === '/login' && user))) {
      response.writeHead(302, { Location: user ? '/' : '/login' });
      return response.end();
    }
    if (!user && !(method === 'GET' && publicAssets.has(path))) {
      return send(401, { error: 'ERP sign-in required.' });
    }
    if (method === 'GET' && Object.hasOwn(assets, path)) {
      const [file, mime] = assets[path];
      response.writeHead(200, { 'Content-Type': mime });
      return response.end(readFileSync(new URL('./public/' + file, import.meta.url)));
    }
    if (method === 'GET' && path === '/api/state') return send(200, state(url.searchParams.get('month') ?? '', user));
    if (user.role !== 'admin' && !(method === 'POST' && (path === '/api/expenses' || path === '/api/income'))) {
      return send(403, { error: 'Administrator access required.' });
    }
    if (method === 'POST' && path === '/api/users') {
      return send(201, createUser(await jsonBody(request, 4096)));
    }
    const account = /^\/api\/users\/(\d+)$/.exec(path);
    if (method === 'PATCH' && account) {
      const body = await jsonBody(request, 4096);
      return send(200, setUserActive(integer(Number(account[1]), 'user ID', 1), body.active, user.id));
    }
    const file = /^\/api\/employees\/(\d+)\/(photo|cnicFront|cnicBack)$/.exec(path);
    if (method === 'GET' && file) {
      const [, employee, kind] = file;
      const row = db.prepare('SELECT mime,payload FROM documents WHERE employee=? AND kind=?').get(employee, kind);
      if (!row) return send(404, { error: 'Image not found.' });
      const data = demo ? row.payload : decryptDocument(key, row.payload, employee, kind);
      response.writeHead(200, { 'Content-Type': row.mime });
      return response.end(data);
    }
    if (method === 'PUT' && path === '/api/bank/opening') {
      const body = await jsonBody(request);
      db.prepare('INSERT OR REPLACE INTO bank_opening VALUES(1,?,?)').run(date(body.date), integer(body.amount, 'initial balance', 0, 100_000_000_000_000));
      return send(200, { saved: true });
    }
    const payout = /^\/api\/salary-payouts\/(\d{4}-\d{2})\/(\d+)$/.exec(path);
    if (payout && (method === 'POST' || method === 'PUT')) {
      const [, month, employee] = payout;
      const body = await jsonBody(request);
      const result = saveSalaryPayout(validMonth(month), integer(Number(employee), 'employee ID', 1), body, method === 'PUT');
      return send(method === 'POST' ? 201 : 200, result);
    }
    if (method === 'POST' && path === '/api/bank/payroll') {
      const body = await jsonBody(request);
      const month = validMonth(body.month);
      const paidOn = date(body.date);
      if (paidOn.slice(0, 7) < month) throw new RequestError('Payment date cannot be before the payroll month.');
      const opening = db.prepare('SELECT date FROM bank_opening WHERE id=1').get();
      if (!opening || paidOn < opening.date) throw new RequestError('Set an opening date on or before the payment date.');
      if (db.prepare('SELECT 1 FROM salary_payouts WHERE month=? LIMIT 1').get(month)) {
        throw new RequestError('Individual salary payments already exist for this month.', 409);
      }
      const eligible = eligibleEmployees(month);
      const payroll = { amount: eligible.reduce((total, row) => total + row.salary, 0), employees: eligible.length };
      if (!payroll.amount) throw new RequestError('There are no salaries to record for this month.');
      const result = db.prepare('INSERT OR IGNORE INTO payroll VALUES(?,?,?,?)').run(month, paidOn, payroll.amount, payroll.employees);
      if (!result.changes) throw new RequestError('Payroll is already recorded for this month.', 409);
      return send(201, payroll);
    }
    if (method === 'POST' && path === '/api/bank/transfers') {
      const body = await jsonBody(request);
      const transferDate = date(body.date);
      const month = validMonth(body.month);
      const partner = choice(body.partner, partners, 'partner');
      const direction = choice(body.direction, ['deposit', 'payout'], 'transfer direction');
      const amount = integer(body.amount, 'transfer amount', 1, 100_000_000_000_000);
      const opening = db.prepare('SELECT date FROM bank_opening WHERE id=1').get();
      if (!opening || transferDate < opening.date) throw new RequestError('Set an opening date on or before the transfer date.');
      const result = db.prepare('INSERT INTO bank_transfers(date,month,partner,amount) VALUES(?,?,?,?)')
        .run(transferDate, month, partner, direction === 'deposit' ? amount : -amount);
      return send(201, { id: Number(result.lastInsertRowid) });
    }
    const bankRecord = /^\/api\/bank\/(transfers\/(\d+)|payroll\/(\d{4}-\d{2}))$/.exec(path);
    if (method === 'DELETE' && bankRecord) {
      await jsonBody(request);
      const result = bankRecord[2]
        ? db.prepare('DELETE FROM bank_transfers WHERE id=?').run(integer(Number(bankRecord[2]), 'record ID', 1))
        : db.prepare('DELETE FROM payroll WHERE month=?').run(validMonth(bankRecord[3]));
      if (!result.changes) throw new RequestError('Record not found.', 404);
      return send(200, { deleted: true });
    }
    if (method === 'PUT' && path === '/api/budget') {
      const body = await jsonBody(request);
      db.prepare('UPDATE budget SET salary=?,office=? WHERE id=1').run(integer(body.salary, 'salary budget'), integer(body.office, 'office budget'));
      return send(200, { saved: true });
    }
    if (method === 'POST' && path === '/api/projects') {
      const body = await jsonBody(request);
      const name = string(body.name, 'project or stakeholder name', 100);
      const result = db.prepare('INSERT OR IGNORE INTO projects(name) VALUES(?)').run(name);
      if (!result.changes) throw new RequestError('That project or stakeholder already exists.', 409);
      return send(201, { id: Number(result.lastInsertRowid) });
    }
    const record = /^\/api\/(employees|expenses|income)(?:\/(\d+))?$/.exec(path);
    if (record) {
      const [, table, idText] = record;
      const id = idText === undefined ? null : integer(Number(idText), 'record ID', 1);
      if ((method === 'POST' && id === null) || (method === 'PUT' && id !== null)) {
        const body = await jsonBody(request);
        const result = table === 'employees' ? saveEmployee(body, id) : writeLedger(table, body, id);
        return send(id ? 200 : 201, result);
      }
      if (method === 'DELETE' && id) {
        await jsonBody(request);
        requireRow(table, id);
        db.prepare(`DELETE FROM ${table} WHERE id=?`).run(id);
        return send(200, { deleted: true });
      }
    }
    send(404, { error: 'Page or endpoint not found.' });
  } catch (error) {
    if (!(error instanceof RequestError)) console.error('ERP request failed:', error.code ?? error.name);
    send(error.status ?? 500, { error: error.status ? error.message : 'Unable to complete the request.' });
  }
}).listen(port, bindHost, () => console.log(`Qualitx ERP listening at ${origin}${demo ? ' (demo)' : ''}`));
