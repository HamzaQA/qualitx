import { employeePDF, fuelAllowance } from './employee-pdf.mjs';
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { bankRecipient, donationAllocatedThrough, donationStartMonth, monthlySettlement, partners, previousMonth } from './accounting.mjs';
import { encryptDocument, decryptDocument } from './document-crypto.mjs';
import { initializeDatabase } from './schema.mjs';

export async function createERP({ db, demo = false, origin, port = 4174, hosted = false, previewOrigin }) {
  const samplePassword = 'QualitxDemo!2026';
  const password = process.env.ERP_ADMIN_PASSWORD ?? (demo ? samplePassword : undefined);
  const secret = process.env.ERP_DOCUMENT_KEY;
  const originURL = new URL(origin);
  const allowedOrigins = new Set([originURL.origin, ...(previewOrigin ? [new URL(previewOrigin).origin] : [])]);
  const loopback = ['127.0.0.1', '[::1]', 'localhost'].includes(originURL.hostname);
  if (demo && !loopback) throw new Error('Demo mode is only available on localhost.');
  if (!loopback && originURL.protocol !== 'https:') throw new Error('Use an HTTPS origin for private deployment.');
  if (!password || password.length < 16 || password.length > 512 || (!demo && !/^[a-f0-9]{64}$/i.test(secret ?? ''))) {
    throw new Error('Set ERP_ADMIN_PASSWORD (16–512 characters) and ERP_DOCUMENT_KEY (64 hex characters for private mode).');
  }
  if (!demo && password === samplePassword) throw new Error('Set a private administrator password.');
  const key = demo ? null : Buffer.from(secret, 'hex');
  const schema = await initializeDatabase(db, { allowMigrations: !hosted });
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
  const hash = value => createHash('sha256').update(value).digest('hex');
  const generation = createHmac('sha256', key ?? primarySalt).update(password).digest('hex');
  const loginWindow = 15 * 60 * 1000;
  const fileLimit = hosted ? 1_000_000 : 5_000_000;
  const publicAssets = new Set(['/login', '/login.js', '/employee-form', '/employee-form.js', '/style.css', '/qualitx-mark.png']);

  function sessionToken(request) {
    const prefix = cookieName + '=';
    const token = request.headers.cookie?.split(';').map(value => value.trim()).find(value => value.startsWith(prefix))?.slice(prefix.length);
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
    return hash(token);
  }
  async function sessionUser(token) {
    if (!token) return null;
    const session = await db.get('SELECT user_id, generation FROM erp_sessions WHERE token=? AND expires>?', token, Date.now());
    if (!session) return null;
    if (session.user_id === 0) return session.generation === generation ? primaryAccount : null;
    return await db.get('SELECT id,username,name,role,active FROM users WHERE id=? AND active=1', session.user_id) ?? null;
  }
  function setSessionCookie(response, token, maxAge) {
    response.setHeader('Set-Cookie', `${cookieName}=${token}; Max-Age=${maxAge}; Path=/; HttpOnly; SameSite=Strict${secureCookie ? '; Secure' : ''}`);
  }
  async function signIn(request, response, credentials) {
    const now = Date.now();
    const peer = hash((hosted && request.headers['x-vercel-forwarded-for']) || request.socket?.remoteAddress || 'unknown');
    const retryAfter = await db.transaction(async () => {
      await db.run('DELETE FROM erp_login_attempts WHERE expires<=?', now);
      const current = await db.get('SELECT expires, attempts FROM erp_login_attempts WHERE peer=?', peer);
      if (current?.attempts >= 10) return Math.ceil((current.expires - now) / 1000);
      await db.run(`INSERT INTO erp_login_attempts(peer,expires,attempts) VALUES(?,?,1)
        ON CONFLICT(peer) DO UPDATE SET attempts=attempts+1`, peer, now + loginWindow);
      return 0;
    });
    if (retryAfter) {
      response.setHeader('Retry-After', String(retryAfter));
      throw new RequestError('Too many sign-in attempts. Try again later.', 429);
    }
    const username = typeof credentials.username === 'string' ? credentials.username.trim().toLowerCase() : '';
    const candidate = typeof credentials.password === 'string' ? credentials.password : '';
    const row = await db.get('SELECT * FROM users WHERE username=?', username)
      ?? (username === primaryAccount.username ? primaryAccount : null);
    const expected = row?.passwordHash ? Buffer.from(row.passwordHash, 'hex') : primaryHash;
    const supplied = passwordDigest(candidate, row?.salt ?? primarySalt);
    if (!timingSafeEqual(supplied, expected) || !row?.active) {
      throw new RequestError('Incorrect username or password.', 401);
    }
    const token = randomBytes(32).toString('base64url');
    await db.transaction(async () => {
      const latest = await db.get('SELECT passwordHash,active FROM users WHERE id=?', row.id);
      if (latest?.passwordHash !== row.passwordHash || latest?.active === 0) throw new RequestError('Please sign in again.', 401);
      await db.run('DELETE FROM erp_login_attempts WHERE peer=?', peer);
      await db.run('DELETE FROM erp_sessions WHERE expires<=? OR token=?', now, sessionToken(request));
      await db.run('INSERT INTO erp_sessions VALUES(?,?,?,?)', hash(token), row.id, now + sessionMaxAge * 1000, row.id ? '' : generation);
    });
    setSessionCookie(response, token, sessionMaxAge);
  }
  const assets = {
    '/': [() => readFileSync(new URL('./public/index.html', import.meta.url)), 'text/html; charset=utf-8'],
    '/login': [() => readFileSync(new URL('./public/login.html', import.meta.url)), 'text/html; charset=utf-8'],
    '/login.js': [() => readFileSync(new URL('./public/login.js', import.meta.url)), 'application/javascript; charset=utf-8'],
    '/employee-form': [() => readFileSync(new URL('./public/employee-form.html', import.meta.url)), 'text/html; charset=utf-8'],
    '/employee-form.js': [() => readFileSync(new URL('./public/employee-form.js', import.meta.url)), 'application/javascript; charset=utf-8'],
    '/style.css': [() => readFileSync(new URL('./public/style.css', import.meta.url)), 'text/css; charset=utf-8'],
    '/qualitx-mark.png': [() => readFileSync(new URL('./public/qualitx-mark.png', import.meta.url)), 'image/png'],
    '/app.js': [() => readFileSync(new URL('./public/app.js', import.meta.url)), 'application/javascript; charset=utf-8'],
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
  async function createUser(body) {
    const username = string(body.username, 'username', 40).toLowerCase();
    if (!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(username)) {
      throw new RequestError('Use 3–40 letters, numbers, periods, underscores, or hyphens for the username.');
    }
    if (username === primaryAccount.username || await db.get('SELECT 1 FROM users WHERE username=?', username)) {
      throw new RequestError('That username is already in use.', 409);
    }
    const name = string(body.name, 'full name', 100);
    const role = choice(body.role, ['admin','user'], 'role');
    const { salt, hash } = newPassword(body);
    const result = await db.run('INSERT OR IGNORE INTO users(username,name,role,salt,passwordHash) VALUES(?,?,?,?,?)', username, name, role, salt, hash);
    if (!result.changes) throw new RequestError('That username is already in use.', 409);
    return { id: Number(result.lastInsertRowid) };
  }
  function newPassword(body) {
    if (typeof body.password !== 'string' || body.password.length < 16 || body.password.length > 512 || !body.password.trim()) {
      throw new RequestError('Use a password with 16–512 characters.');
    }
    const salt = randomBytes(16).toString('hex');
    const hash = passwordDigest(body.password, salt).toString('hex');
    return { salt, hash };
  }
  async function changePassword(user, id, body) {
    const self = id === user.id;
    if (!self && (!id || user.role !== 'admin')) throw new RequestError('Access denied.', 403);
    const { salt, hash } = newPassword(body);
    await db.transaction(async () => {
      const row = await db.get('SELECT salt,passwordHash FROM users WHERE id=?', id);
      if (id && !row) throw new RequestError('Account not found.', 404);
      if (self) {
        const current = passwordDigest(String(body.current ?? ''), row?.salt ?? primarySalt);
        if (!timingSafeEqual(current, row ? Buffer.from(row.passwordHash, 'hex') : primaryHash))
          throw new RequestError('Current password is incorrect.');
      }
      if (row) await db.run('UPDATE users SET salt=?,passwordHash=? WHERE id=?', salt, hash, id);
      else await db.run("INSERT INTO users VALUES(0,'admin','Primary administrator','admin',1,?,?)", salt, hash);
      await db.run('DELETE FROM erp_sessions WHERE user_id=?', id);
    });
  }
  async function setUserActive(id, active, adminId) {
    if (typeof active !== 'boolean') throw new RequestError('Choose a valid status.');
    if (id === adminId) throw new RequestError('You cannot disable your own account.');
    return db.transaction(async () => {
      const result = await db.run('UPDATE users SET active=? WHERE id=?', Number(active), id);
      if (!result.changes) throw new RequestError('User not found.', 404);
      if (!active) await db.run('DELETE FROM erp_sessions WHERE user_id=?', id);
      return { active };
    });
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
  async function jsonBody(request, maximumBytes = hosted ? 4_200_000 : 21_000_000) {
    if (request.headers.origin && !allowedOrigins.has(request.headers.origin)) throw new RequestError('Origin mismatch.', 403);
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
    if (!data.length || data.length > fileLimit) throw new RequestError(`Each image must be ${fileLimit / 1_000_000} MB or smaller.`);
    const matchesMime = {
      'image/png': data.subarray(0, 8).toString('hex') === '89504e470d0a1a0a',
      'image/jpeg': data.subarray(0, 3).toString('hex') === 'ffd8ff',
      'image/webp': data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP',
    };
    if (!matchesMime[mime]) throw new RequestError('Image contents do not match the file format.');
    return { mime, data };
  }
  async function requireRow(table, id) {
    if (!await db.get(`SELECT id FROM ${table} WHERE id=?`, id)) throw new RequestError('Record not found.', 404);
  }
  const emptyLoan = { loanAmount: 0, loanRemaining: 0 };
  async function loanBalance(employee) {
    return (await db.get('SELECT loanAmount,loanRemaining FROM employee_loan_balances WHERE employee=?', employee)) ?? emptyLoan;
  }
  async function saveLoanAmount(employee, amount) {
    const { loanAmount, loanRemaining } = await loanBalance(employee);
    if (amount < loanAmount - loanRemaining) throw new RequestError('Loan amount cannot be lower than the amount already repaid.');
    await db.run('INSERT INTO employee_loans VALUES(?,?) ON CONFLICT(employee) DO UPDATE SET amount=excluded.amount', employee, amount);
  }
  const sharedToken = createHmac('sha256', key ?? primarySalt).update('qualitx-shared-employee-intake-v1').digest('hex');
  const formURL = token => originURL.origin + '/employee-form#' + token;
  const inviteToken = /^[a-f0-9]{64}$/;
  const inviteError = () => new RequestError('This link has expired, has already been used, or is invalid. Ask your administrator for a new link.', 404);
  async function findInvitation(token) {
    if (typeof token !== 'string' || !inviteToken.test(token)) throw inviteError();
    const invitation = await db.get('SELECT * FROM employee_invitations WHERE token=? AND expires>?', hash(token), Date.now());
    if (!invitation) throw inviteError();
    return invitation;
  }
  async function createInvitation(body) {
    const salary = integer(body.salary, 'monthly salary');
    const joinDate = date(body.joinDate);
    const leaveQuota = integer(body.leaveQuota, 'leave quota', 0, 365);
    const token = randomBytes(32).toString('hex');
    const now = Date.now();
    await db.transaction(async () => {
      await db.run('DELETE FROM employee_invitations WHERE expires<=?', now);
      await db.run('INSERT INTO employee_invitations VALUES(?,?,?,?,?)', hash(token), now + 7 * 24 * 60 * 60 * 1000, salary, joinDate, leaveQuota);
    });
    return { url: formURL(token) };
  }
  async function saveEmployee(body, id, invitation) {
    const fields = [
      string(body.firstName, 'first name', 80), string(body.lastName, 'last name', 80),
      integer(body.salary, 'monthly salary'), date(body.joinDate), integer(body.leaveQuota, 'leave quota', 0, 365),
      choice(body.status, ['Active', 'Inactive'], 'employee status'),
    ];
    const files = kinds.map(kind => [kind, image(body[kind], kind)]);
    const loan = body.loanAmount === undefined ? undefined : integer(body.loanAmount, 'loan amount');
    return db.transaction(async () => {
      if (invitation) {
        const consumed = await db.run('DELETE FROM employee_invitations WHERE token=? AND expires>?', invitation.token, Date.now());
        if (!consumed.changes) throw inviteError();
      }
      if (id) {
        await requireRow('employees', id);
        await db.run('UPDATE employees SET firstName=?, lastName=?, salary=?, joinDate=?, leaveQuota=?, status=? WHERE id=?', ...fields, id);
      } else {
        id = (await db.get('SELECT COALESCE(MAX(id),0)+1 AS id FROM (SELECT id FROM employees UNION ALL SELECT employee AS id FROM salary_payouts UNION ALL SELECT employee AS id FROM employee_loans)')).id;
        await db.run('INSERT INTO employees(id,firstName,lastName,salary,joinDate,leaveQuota,status) VALUES(?,?,?,?,?,?,?)', id, ...fields);
      }
      if (loan !== undefined) await saveLoanAmount(id, loan);
      for (const [kind, file] of files) {
        if (file === null) await db.run('DELETE FROM documents WHERE employee=? AND kind=?', id, kind);
        if (file) await db.run('INSERT OR REPLACE INTO documents VALUES(?,?,?,?)', id, kind, file.mime, demo ? file.data : encryptDocument(key, file.data, id, kind));
      }
      return { id };
    });
  }
  function validMonth(month) {
    if (typeof month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new RequestError('Choose a valid month.');
    return month;
  }
  async function eligibleEmployees(month) {
    return await db.all("SELECT id, firstName || ' ' || lastName AS name, salary FROM employees WHERE status='Active' AND substr(joinDate,1,7)<=? ORDER BY lastName, firstName", month);
  }
  async function salaryState(month, balances) {
    const eligible = await eligibleEmployees(month);
    const paid = await db.all('SELECT *, salary+bonus-loan AS transferred FROM salary_payouts WHERE month=? ORDER BY name,employee', month);
    const paidIds = new Set(paid.map(row => row.employee));
    return {
      month,
      legacy: await db.get('SELECT * FROM payroll WHERE month=?', month),
      paid: paid.map(row => ({ ...row, ...(balances.get(row.employee) ?? emptyLoan) })),
      pending: eligible.filter(employee => !paidIds.has(employee.id))
        .map(row => ({ ...row, ...(balances.get(row.id) ?? emptyLoan) })),
    };
  }
  async function saveSalaryPayout(month, employee, body, correction) {
    const salary = integer(body.salary, 'total salary');
    const bonus = integer(body.bonus, 'bonus');
    const loan = integer(body.loan, 'loan deduction', 0, salary + bonus);
    return db.transaction(() => writeSalaryPayout(month, employee, body, correction, salary, bonus, loan));
  }
  async function writeSalaryPayout(month, employee, body, correction, salary, bonus, loan) {
    const existing = await db.get('SELECT * FROM salary_payouts WHERE month=? AND employee=?', month, employee);
    if (correction) {
      if (!existing) throw new RequestError('Salary payment not found.', 404);
      if (existing.revision !== body.revision) throw new RequestError('This payment has changed. Refresh before editing it.', 409);
      if (loan > (await loanBalance(employee)).loanRemaining + existing.loan) throw new RequestError('Loan deduction cannot exceed the outstanding loan balance.');
      const updated = await db.run('UPDATE salary_payouts SET salary=?,bonus=?,loan=?,revision=revision+1 WHERE month=? AND employee=? AND revision=?', salary, bonus, loan, month, employee, body.revision);
      if (!updated.changes) throw new RequestError('This payment has changed. Refresh before editing it.', 409);
      return { transferred: salary + bonus - loan };
    }

    if (existing) throw new RequestError('This salary has already been paid. Edit the existing payment to correct it.', 409);
    if (await db.get('SELECT 1 FROM payroll WHERE month=?', month)) throw new RequestError('This month has a legacy payroll entry. Reverse it before recording individual payments.', 409);
    const payee = (await eligibleEmployees(month)).find(row => row.id === employee);
    if (!payee) throw new RequestError('This employee is not eligible for the selected month.', 404);
    if (loan > (await loanBalance(employee)).loanRemaining) throw new RequestError('Loan deduction cannot exceed the outstanding loan balance.');
    const paymentDate = date(body.date);
    const opening = await db.get('SELECT date FROM bank_opening WHERE id=1');
    if (paymentDate.slice(0, 7) <= month) throw new RequestError('Payment date must be after the salary month ends.');
    if (!opening || paymentDate < opening.date) throw new RequestError('Set an opening date on or before the payment date.');
    await db.run('INSERT INTO salary_payouts(month,employee,name,date,salary,bonus,loan) VALUES(?,?,?,?,?,?,?)', month, employee, payee.name, paymentDate, salary, bonus, loan);
    return { transferred: salary + bonus - loan };
  }
  const todayInKarachi = () => new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());

  async function checkPartnerBalance(partner, table) {
    const rows = await db.all(`SELECT kind,amount FROM ${table} WHERE partner=? AND voidReason IS NULL ORDER BY date,id`, partner);
    let outstanding = 0;
    for (const row of rows) {
      outstanding += row.kind === 'Repayment' ? -row.amount : row.amount;
      if (outstanding < 0 || !Number.isSafeInteger(outstanding)) throw new RequestError('Check the date and amount. Repayments cannot exceed outstanding debt.');
    }
  }
  async function bankState(month, salaries) {
    const today = todayInKarachi();
    const monthEnd = month + '-31';
    const opening = await db.get('SELECT date, amount FROM bank_opening WHERE id=1');
    const payroll = salaries.legacy;
    const transfers = await db.all('SELECT * FROM bank_transfers WHERE month=? ORDER BY date,id', month);
    const loans = schema >= 4 ? await db.all('SELECT * FROM partner_loans ORDER BY date DESC,id DESC') : null;
    if (!opening) return { loans, opening, payroll, transfers, today, currentBalance: null, currentTotals: null, movements: [] };

    const movements = await db.all(`
      WITH activity AS (
      SELECT date, 'Income' AS kind, projects.name AS label, amount*100 AS amount
        FROM income JOIN projects ON projects.id=income.project WHERE recipient='Qualitx'
      UNION ALL SELECT date, 'Expense',category,-amount*100 FROM expenses WHERE payer='Qualitx'
      UNION ALL SELECT date, 'Payroll',month,-amount*100 FROM payroll
      UNION ALL SELECT date, 'Salary payout',name,-(salary+bonus-loan)*100 FROM salary_payouts
      ${schema >= 4 ? `UNION ALL SELECT date,kind,partner,CASE WHEN kind='Withdrawal' THEN -amount ELSE amount END
        FROM partner_loans WHERE voidReason IS NULL AND kind<>'Opening debt'` : ''}
      UNION ALL SELECT date, 'Partner transfer',partner,amount FROM bank_transfers
      )
      SELECT * FROM activity WHERE date BETWEEN ? AND ? ORDER BY date DESC
    `, opening.date, today > monthEnd ? today : monthEnd);
    const currentTotals = opening.date > today ? null : { income: 0, expenses: 0, salaries: 0, deposits: 0, payouts: 0, withdrawals: 0, repayments: 0 };
    if (currentTotals) {
      for (const { date, kind, amount } of movements) {
        if (date > today) continue;
        if (kind === 'Income') currentTotals.income += amount;
        else if (kind === 'Expense') currentTotals.expenses -= amount;
        else if (kind === 'Withdrawal') currentTotals.withdrawals -= amount;
        else if (kind === 'Repayment') currentTotals.repayments += amount;
        else if (kind === 'Partner transfer') {
          if (amount > 0) currentTotals.deposits += amount;
          else currentTotals.payouts -= amount;
        } else currentTotals.salaries -= amount;
      }
    }
    const currentBalance = currentTotals ? opening.amount + currentTotals.income + currentTotals.deposits
      - currentTotals.expenses - currentTotals.salaries - currentTotals.payouts + currentTotals.repayments - currentTotals.withdrawals : null;
    return {
      loans, opening, payroll, transfers, today, currentBalance, currentTotals,
      movements: movements.filter(row => row.date.startsWith(month)),
    };
  }
  async function state(month, user) {
    validMonth(month);
    const priorMonth = previousMonth(month);
    const datePattern = month + '-%';
    const expenses = await db.all("SELECT * FROM expenses WHERE date LIKE ? ORDER BY date DESC,id DESC", datePattern);
    const income = await db.all("SELECT i.*, p.name FROM income i JOIN projects p ON i.project=p.id WHERE i.date LIKE ? ORDER BY i.date DESC,i.id DESC", datePattern);
    const projects = await db.all('SELECT * FROM projects ORDER BY name');
    const { id, username, name, role } = user;
    const ledger = { demo, fileLimit, categories, payers, expenses, income, ledgerMonth: month, projects, user: { id, username, name, role } };
    if (role !== 'admin') return ledger;
    const budget = await db.get('SELECT salary,office FROM budget WHERE id=1');
    const balances = new Map((await db.all('SELECT * FROM employee_loan_balances'))
      .map(({ employee, loanAmount, loanRemaining }) => [employee, { loanAmount, loanRemaining }]));
    const salaries = await salaryState(priorMonth, balances);
    const bank = await bankState(month, salaries);
    const officeBudgets = await db.all('SELECT month,office FROM donation_office_budgets WHERE month<=? ORDER BY month', month);
    const office = officeBudgets.at(-1)?.office ?? budget.office;
    const allocated = donationAllocatedThrough(month, officeBudgets);
    const { spent } = await db.get(`
      SELECT COALESCE(SUM(amount),0)*100 AS spent FROM expenses
      WHERE category='Donation' AND date BETWEEN ? AND ?
    `, donationStartMonth + '-01', month + '-31');
    const { amount: monthlySalariesPaid } = await db.get(`
      SELECT COALESCE(SUM(amount), 0) AS amount FROM (
        SELECT amount FROM payroll WHERE date LIKE ?
        UNION ALL SELECT salary + bonus - loan FROM salary_payouts WHERE date LIKE ?
      )
    `, datePattern, datePattern);
    return {
      ...ledger, budget, bank, salaries, monthlySalariesPaid,
      personalLoans: schema >= 5 ? await db.all('SELECT * FROM personal_loans ORDER BY date DESC,id DESC') : null,
      donation: { startMonth: donationStartMonth, allocated, spent, remaining: allocated - spent },
      accounts: [primaryAccount, ...(await db.all('SELECT id,username,name,role,active FROM users WHERE id<>0 ORDER BY username'))],
      settlement: monthlySettlement({ month, income, expenses, budget: { ...budget, office }, transfers: bank.transfers }),
      employees: (await db.all(`SELECT e.*, EXISTS(SELECT 1 FROM documents WHERE employee=e.id AND kind='photo') AS photo,
        EXISTS(SELECT 1 FROM documents WHERE employee=e.id AND kind='cnicFront') AS cnicFront,
        EXISTS(SELECT 1 FROM documents WHERE employee=e.id AND kind='cnicBack') AS cnicBack
        FROM employees e ORDER BY lastName,firstName,id`))
        .map(row => ({ ...row, ...(balances.get(row.id) ?? emptyLoan) })),
    };
  }
  async function writeLedger(table, body, id) {
    const entryDate = date(body.date);
    const description = string(body.description ?? '', 'description', 1000, true);
    const amount = integer(body.amount, 'amount in PKR', 1);
    const fields = table === 'expenses'
      ? ['date,category,payer,description,amount', [entryDate, choice(body.category, categories, 'expense type'), choice(body.payer, payers, 'payer'), description, amount]]
      : ['date,project,description,amount,recipient', [entryDate, integer(body.project, 'project', 1), description, amount, choice(body.recipient ?? bankRecipient, payers, 'income recipient')]];
    const [columns, values] = fields;
    if (table === 'income') await requireRow('projects', values[1]);
    if (!id) return { id: Number((await db.run(`INSERT INTO ${table}(${columns}) VALUES(${values.map(() => '?').join(',')})`, ...values)).lastInsertRowid) };
    await requireRow(table, id);
    await db.run(`UPDATE ${table} SET ${columns.split(',').map(column => column + '=?').join(',')} WHERE id=?`, ...values, id);
    return { id };
  }

  return async function handleRequest(request, response) {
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
      if (method === 'POST' && ['/api/employee-intake/check', '/api/employee-intake'].includes(path)) {
        const token = request.headers['x-employee-invitation'];
        const shared = typeof token === 'string' && inviteToken.test(token) &&
          timingSafeEqual(Buffer.from(token, 'hex'), Buffer.from(sharedToken, 'hex'));
        const invitation = shared ? undefined : await findInvitation(token);
        if (path.endsWith('/check')) {
          await jsonBody(request, 4096);
          return send(200, { demo, fileLimit, shared });
        }
        const body = await jsonBody(request);
        const { firstName, lastName, photo, cnicFront, cnicBack } = body;
        const employment = invitation
          ? { salary: invitation.salary, joinDate: invitation.joinDate, leaveQuota: invitation.leaveQuota, status: 'Active' }
          : { salary: 0, joinDate: body.joinDate, leaveQuota: 0, status: 'Inactive' };
        await saveEmployee({ firstName, lastName, photo, cnicFront, cnicBack, ...employment }, undefined, invitation);
        return send(201, { submitted: true });
      }
      const token = sessionToken(request);
      const user = await sessionUser(token);
      if (method === 'POST' && path === '/api/login') {
        const body = await jsonBody(request, 4096);
        await signIn(request, response, body);
        return send(200, { signedIn: true });
      }
      if (method === 'POST' && path === '/api/logout') {
        await jsonBody(request, 4096);
        if (token) await db.run('DELETE FROM erp_sessions WHERE token=?', token);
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
        const [read, mime] = assets[path];
        const content = read();
        response.writeHead(200, { 'Content-Type': mime });
        return response.end(content);
      }
      if (method === 'GET' && path === '/api/state') return send(200, await db.transaction(() => state(url.searchParams.get('month') ?? '', user), 'read'));
      const passwordRoute = /^\/api\/users\/(\d+)\/password$/.exec(path);
      if (method === 'PUT' && passwordRoute) {
        const id = integer(Number(passwordRoute[1]), 'account');
        await changePassword(user, id, await jsonBody(request, 8192));
        if (id === user.id) setSessionCookie(response, '', 0);
        return send(200, { changed: true });
      }
      if (user.role !== 'admin' && !(method === 'POST' && (path === '/api/expenses' || path === '/api/income'))) {
        return send(403, { error: 'Administrator access required.' });
      }
      if (method === 'GET' && path === '/api/employee-invitations/shared') {
        return send(200, { url: formURL(sharedToken) });
      }
      if (method === 'POST' && path === '/api/employee-invitations') {
        return send(201, await createInvitation(await jsonBody(request, 4096)));
      }
      if (method === 'POST' && path === '/api/users') {
        return send(201, await createUser(await jsonBody(request, 4096)));
      }
      const account = /^\/api\/users\/(\d+)$/.exec(path);
      if (method === 'PUT' && account) {
        const id = integer(Number(account[1]), 'account', 1);
        const body = await jsonBody(request, 4096);
        const role = choice(body.role, ['admin','user'], 'role');
        if (id === user.id && role !== user.role) throw new RequestError('You cannot change your own role.');
        await db.transaction(async () => {
          const old = await db.get('SELECT role FROM users WHERE id=?', id);
          if (!old) throw new RequestError('Account not found.', 404);
          await db.run('UPDATE users SET name=?,role=? WHERE id=?', string(body.name,'name',100), role, id);
          if (old.role !== role) await db.run('DELETE FROM erp_sessions WHERE user_id=?', id);
        });
        return send(200, { updated: true });
      }
      if (method === 'PATCH' && account) {
        const body = await jsonBody(request, 4096);
        return send(200, await setUserActive(integer(Number(account[1]), 'user ID', 1), body.active, user.id));
      }
      const pdf = /^\/api\/employees\/(\d+)\/(experience|salary)$/.exec(path);
      if (method === 'POST' && pdf) {
        const body = await jsonBody(request, 4096);
        const employee = await db.get('SELECT * FROM employees WHERE id=?', pdf[1]);
        if (!employee) throw new RequestError('Employee not found.', 404);
        const details = {
          name: employee.firstName + ' ' + employee.lastName,
          current: body.current ?? (employee.status === 'Active' && !body.end),
          designation: string(body.designation, 'designation', 100),
          cnic: string(body.cnic ?? '', 'CNIC', 15, true),
        };
        if (typeof details.current !== 'boolean') throw new RequestError('Check employment status.');
        if (details.cnic && !/^\d{5}-\d{7}-\d$/.test(details.cnic)) throw new RequestError('Use CNIC format 12345-1234567-1.');
        if (pdf[2] === 'experience') {
          details.start = date(body.start);
          if (!details.current && !body.end) throw new RequestError('Enter an end date or select currently employed.');
          details.end = details.current ? null : date(body.end);
          if (details.start > todayInKarachi() || (details.end && (details.end < details.start || details.end > todayInKarachi())))
            throw new RequestError('Check employment dates.');
          details.salary = body.salary == null || body.salary === '' ? null : integer(Number(body.salary), 'salary');
        } else {
          const last = validMonth(body.month);
          const count = integer(Number(body.count), 'months', 1, 3);
          let first = last;
          for (let i = 1; i < count; i++) first = previousMonth(first);
          details.payments = await db.all('SELECT * FROM salary_payouts WHERE employee=? AND month BETWEEN ? AND ? ORDER BY month', employee.id, first, last);
          if (details.payments.some(row => row.salary < fuelAllowance))
            throw new RequestError('Recorded salary is below the PKR 5,000 fuel allowance. Review the selected pay periods.');
          if (details.payments.length !== count) throw new RequestError('Choose months with recorded individual salary payouts.');
        }
        let bytes;
        try { bytes = await employeePDF(details); }
        catch { throw new RequestError('Unable to render PDF. Check text length and use Latin characters.'); }
        response.writeHead(200, { 'Content-Type':'application/pdf', 'Content-Disposition':'attachment; filename="'+pdf[2]+'-'+employee.id+'.pdf"' });
        return response.end(Buffer.from(bytes));
      }
      const file = /^\/api\/employees\/(\d+)\/(photo|cnicFront|cnicBack)$/.exec(path);
      if (method === 'GET' && file) {
        const [, employee, kind] = file;
        const row = await db.get('SELECT mime,payload FROM documents WHERE employee=? AND kind=?', employee, kind);
        if (!row) return send(404, { error: 'Image not found.' });
        const data = demo ? row.payload : decryptDocument(key, row.payload, employee, kind);
        response.writeHead(200, { 'Content-Type': row.mime });
        return response.end(data);
      }
      if (method === 'PUT' && path === '/api/bank/opening') {
        const body = await jsonBody(request);
        await db.run('INSERT OR REPLACE INTO bank_opening VALUES(1,?,?)', date(body.date), integer(body.amount, 'initial balance', 0, 100_000_000_000_000));
        return send(200, { saved: true });
      }
      const payout = /^\/api\/salary-payouts\/(\d{4}-\d{2})\/(\d+)$/.exec(path);
      if (payout && (method === 'POST' || method === 'PUT')) {
        const [, month, employee] = payout;
        const body = await jsonBody(request);
        const result = await saveSalaryPayout(validMonth(month), integer(Number(employee), 'employee ID', 1), body, method === 'PUT');
        return send(method === 'POST' ? 201 : 200, result);
      }
      if (method === 'POST' && path === '/api/bank/payroll') {
        const body = await jsonBody(request);
        const month = validMonth(body.month);
        const paidOn = date(body.date);
        if (paidOn.slice(0, 7) <= month) throw new RequestError('Payment date must be after the payroll month ends.');
        const payroll = await db.transaction(async () => {
          const opening = await db.get('SELECT date FROM bank_opening WHERE id=1');
          if (!opening || paidOn < opening.date) throw new RequestError('Set an opening date on or before the payment date.');
          if (await db.get('SELECT 1 FROM salary_payouts WHERE month=? LIMIT 1', month)) {
            throw new RequestError('Individual salary payments already exist for this month.', 409);
          }
          const eligible = await eligibleEmployees(month);
          const payroll = { amount: eligible.reduce((total, row) => total + row.salary, 0), employees: eligible.length };
          if (!payroll.amount) throw new RequestError('There are no salaries to record for this month.');
          const result = await db.run('INSERT OR IGNORE INTO payroll VALUES(?,?,?,?)', month, paidOn, payroll.amount, payroll.employees);
          if (!result.changes) throw new RequestError('Payroll is already recorded for this month.', 409);
          return payroll;
        });
        return send(201, payroll);
      }
      const loanRoute = /^\/api\/(bank|personal)\/loans(?:\/(\d+)\/void)?$/.exec(path);
      if (method === 'POST' && loanRoute) {
        const personal = loanRoute[1] === 'personal';
        if (schema < (personal ? 5 : 4)) throw new RequestError('Loan ledger unavailable on this database.', 409);
        const table = personal ? 'personal_loans' : 'partner_loans';
        const body = await jsonBody(request,4096);
        const id = loanRoute[2];
        if (id) {
          await db.transaction(async () => {
            const row = await db.get(`SELECT partner FROM ${table} WHERE id=? AND voidReason IS NULL`, id);
            if (!row) throw new RequestError('Entry missing or already voided.',409);
            await db.run(`UPDATE ${table} SET voidReason=?,voidBy=? WHERE id=?`,string(body.reason,'reason',250),user.username,id);
            await checkPartnerBalance(row.partner, table);
          });
          return send(200, { voided:true });
        }
        const partner = choice(body.partner, partners, 'borrower');
        const kinds = personal ? ['Loan','Repayment'] : ['Opening debt','Withdrawal','Repayment'];
        const kind = choice(body.kind, kinds, 'entry type');
        const when = date(body.date);
        if (when > todayInKarachi()) throw new RequestError('Use today or an earlier date.');
        await db.transaction(async () => {
          if (!personal && kind !== 'Opening debt') {
            const opening = await db.get('SELECT date FROM bank_opening WHERE id=1');
            if (!opening || when < opening.date)
              throw new RequestError('Set the bank opening date first. Use opening debt for earlier borrowing.');
          }
          await db.run(`INSERT INTO ${table}(partner,date,kind,amount,note) VALUES(?,?,?,?,?)`,
            partner, when, kind, integer(body.amount,'amount',1), string(body.note ?? '', 'note', 250, true));
          await checkPartnerBalance(partner, table);
        });
        return send(201, { recorded: true });
      }
      if (method === 'POST' && path === '/api/bank/transfers') {
        const body = await jsonBody(request);
        const transferDate = date(body.date);
        const month = validMonth(body.month);
        const partner = choice(body.partner, partners, 'partner');
        const direction = choice(body.direction, ['deposit', 'payout'], 'transfer direction');
        const amount = integer(body.amount, 'transfer amount', 1, 100_000_000_000_000);
        const opening = await db.get('SELECT date FROM bank_opening WHERE id=1');
        if (!opening || transferDate < opening.date) throw new RequestError('Set an opening date on or before the transfer date.');
        const result = await db.run('INSERT INTO bank_transfers(date,month,partner,amount) VALUES(?,?,?,?)', transferDate, month, partner, direction === 'deposit' ? amount : -amount);
        return send(201, { id: Number(result.lastInsertRowid) });
      }
      const bankRecord = /^\/api\/bank\/(transfers\/(\d+)|payroll\/(\d{4}-\d{2}))$/.exec(path);
      if (method === 'DELETE' && bankRecord) {
        await jsonBody(request);
        const result = bankRecord[2]
          ? await db.run('DELETE FROM bank_transfers WHERE id=?', integer(Number(bankRecord[2]), 'record ID', 1))
          : await db.run('DELETE FROM payroll WHERE month=?', validMonth(bankRecord[3]));
        if (!result.changes) throw new RequestError('Record not found.', 404);
        return send(200, { deleted: true });
      }
      if (method === 'PUT' && path === '/api/budget') {
        const body = await jsonBody(request);
        const salary = integer(body.salary, 'salary budget');
        const office = integer(body.office, 'office budget');
        const currentMonth = todayInKarachi().slice(0, 7);
        await db.transaction(async () => {
          const previous = await db.get('SELECT office FROM budget WHERE id=1');
          await db.run('UPDATE budget SET salary=?,office=? WHERE id=1', salary, office);
          if (office !== previous.office) {
            await db.run('INSERT OR REPLACE INTO donation_office_budgets VALUES(?,?)',
              currentMonth < donationStartMonth ? donationStartMonth : currentMonth, office);
          }
        });
        return send(200, { saved: true });
      }
      if (method === 'POST' && path === '/api/projects') {
        const body = await jsonBody(request);
        const name = string(body.name, 'project or stakeholder name', 100);
        const result = await db.run('INSERT OR IGNORE INTO projects(name) VALUES(?)', name);
        if (!result.changes) throw new RequestError('That project or stakeholder already exists.', 409);
        return send(201, { id: Number(result.lastInsertRowid) });
      }
      const record = /^\/api\/(employees|expenses|income)(?:\/(\d+))?$/.exec(path);
      if (record) {
        const [, table, idText] = record;
        const id = idText === undefined ? null : integer(Number(idText), 'record ID', 1);
        if ((method === 'POST' && id === null) || (method === 'PUT' && id !== null)) {
          const body = await jsonBody(request);
          const result = table === 'employees' ? await saveEmployee(body, id) : await writeLedger(table, body, id);
          return send(id ? 200 : 201, result);
        }
        if (method === 'DELETE' && id) {
          await jsonBody(request);
          await db.transaction(async () => {
            await requireRow(table, id);
            if (table === 'employees') await db.run('DELETE FROM documents WHERE employee=?', id);
            await db.run(`DELETE FROM ${table} WHERE id=?`, id);
          });
          return send(200, { deleted: true });
        }
      }
      send(404, { error: 'Page or endpoint not found.' });
    } catch (error) {
      if (!(error instanceof RequestError)) console.error('ERP request failed:', error.code ?? error.name);
      send(error.status ?? 500, { error: error.status ? error.message : 'Unable to complete the request.' });
    }
  };
}
