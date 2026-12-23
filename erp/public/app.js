const view = document.querySelector('#view');
const month = document.querySelector('#month');
const dialog = document.querySelector('#dialog');
dialog.setAttribute('aria-labelledby', 'dialog-title');
const editor = document.querySelector('#editor');
const fields = document.querySelector('#fields');
const formError = document.querySelector('#form-error');
const submit = document.querySelector('#submit');
const notice = document.querySelector('#notice');
const currency = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 });
const isoToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const pkr = value => `PKR ${currency.format(value)}`;
const escape = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const sum = rows => rows.reduce((total, row) => total + row.amount, 0);
const ledgerViews = ['expenses', 'income'];
const adminViews = ['overview', 'employees', 'salary', ...ledgerViews, 'bank', 'personal', 'users'];
const roleLabel = role => role === 'admin' ? 'Administrator' : 'ERP User';
const accountName = value => ({ Qualitx: 'Qualitx bank account', Hamza: 'Hamza Majid', 'Abdul Rehman': 'Abdul Rehman' })[value];
const bankCurrency = new Intl.NumberFormat('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const paisa = value => `PKR ${bankCurrency.format(value / 100)}`;
const toPaisa = value => Math.round(Number(value) * 100);
const documentTypes = [['photo', 'Employee photo'], ['cnicFront', 'CNIC front'], ['cnicBack', 'CNIC back']];
let state;
let loadedMonth;
let save;
let employeeInvitation;
let sharedEmployeeLink;
let loading = 0;
let busy = false;
const payoutDrafts = new Map();

month.value = isoToday().slice(0, 7);
let selectedMonth = month.value;
const allowedViews = () => state?.user.role === 'admin' ? adminViews.filter(page => page !== 'personal' || state.personalLoans) : ledgerViews;
const monthLabel = (value = month.value) => new Intl.DateTimeFormat('en-PK', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(value + '-01T00:00:00Z'));

async function api(path, method = 'GET', body) {
  const response = await fetch('/api/' + path, {
    method,
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  const data = await response.json();
  if (response.status === 401) location.replace('/login' + location.hash);
  if (!response.ok) throw new Error(data.error || 'Unable to complete the request.');
  return data;
}
function message(text, error = false) {
  notice.hidden = !text;
  notice.classList.toggle('error', error);
  notice.textContent = text;
}
async function refresh() {
  const request = ++loading;
  const requestedMonth = month.value;
  if (loadedMonth !== requestedMonth) {
    state = undefined;
    view.innerHTML = '<p role="status">Loading workspace…</p>';
  }
  try {
    const result = await api('state?month=' + encodeURIComponent(requestedMonth));
    if (request !== loading) return;
    state = result;
    loadedMonth = requestedMonth;
    const mode = document.querySelector('#mode');
    const local = location.origin === 'http://127.0.0.1:4198' && !state.demo;
    mode.hidden = !state.demo && !local;
    mode.textContent = local ? 'Local database' : 'Local demo';
    const accountLabel = document.querySelector('#account-label');
    document.querySelector('#account-name').textContent = state.user.username;
    document.querySelector('#account-role').textContent = roleLabel(state.user.role);
    document.querySelector('#account-avatar').textContent = state.user.username.slice(0, 1).toUpperCase();
    accountLabel.hidden = false;
    render();
  } catch (error) {
    if (request !== loading) return;
    state = undefined;
    view.textContent = '';
    message(error.message, true);
    throw error;
  }
}
function header(title, description, actions = '') {
  return `<div class="page-heading"><div><h1>${title}</h1><p>${description}</p></div>${actions ? `<div class="actions">${actions}</div>` : ''}</div>`;
}
const button = (action, text, secondary = false) => `<button type="button" data-action="${action}"${secondary ? ' class="quiet"' : ''}>${text}</button>`;
function budgetCard(title, used, limit, detail) {
  const remaining = limit - used;
  return `<article class="card metric metric-budget"><h2>${title}</h2><strong>${pkr(used)}</strong><p>${detail}</p>
    ${limit ? `<progress class="${remaining < 0 ? 'budget-over' : ''}" max="${limit}" value="${Math.min(used, limit)}" aria-label="${title} used"></progress><div class="budget-line"><span>${pkr(limit)} budget</span><b class="${remaining < 0 ? 'over' : ''}">${pkr(Math.abs(remaining))} ${remaining < 0 ? 'over' : 'remaining'}</b></div>` : '<div class="budget-line">Monthly budget pending</div>'}</article>`;
}
function totals(rows, key) {
  const groups = new Map();
  for (const row of rows) groups.set(row[key], (groups.get(row[key]) ?? 0) + row.amount);
  return groups;
}
function breakdown(title, pairs) {
  return `<section class="card breakdown"><h2>${title}</h2>${pairs.length
    ? `<dl>${pairs.map(([label, amount]) => `<div><dt>${escape(label)}</dt><dd>${pkr(amount)}</dd></div>`).join('')}</dl>`
    : '<p class="muted">No entries for this month.</p>'}</section>`;
}
function incomeAndCosts(income, expenses, salaries, donations) {
  const rows = [['Income', income, 'income'], ['Office expenses', expenses, 'office'], ['Salaries paid', salaries, 'salary'], ['Donations', donations, 'donation']];
  const scale = Math.max(1, ...rows.map(([, amount]) => amount));
  return `<section class="card chart-panel" aria-labelledby="income-costs">
    <h2 id="income-costs">Income and costs</h2>
    <ul class="finance-chart">${rows.map(([label, amount, tone]) =>
      `<li><div><span>${label}</span><strong>${pkr(amount)}</strong></div><meter class="chart-${tone}" min="0" max="${scale}" value="${amount}" aria-label="${label}"></meter></li>`
    ).join('')}</ul>
  </section>`;
}
function overview() {
  const salaries = state.monthlySalariesPaid;
  const officeExpenses = state.expenses.filter(row => row.category !== 'Donation');
  const expenses = sum(officeExpenses);
  const donations = sum(state.expenses.filter(row => row.category === 'Donation'));
  const { allocated, spent, remaining, startMonth } = state.donation;
  const income = sum(state.income);
  const payerTotals = totals(state.expenses, 'payer');
  return header('Overview', `Monthly finances for ${escape(monthLabel())}`, button('budget', 'Edit monthly budgets', true)) +
    `<div class="metric-grid">
      <article class="card metric metric-income"><h2>Income · ${monthLabel(state.ledgerMonth)}</h2><strong>${pkr(income)}</strong>
        <p>${state.income.length} recorded ${state.income.length === 1 ? 'entry' : 'entries'}</p>
        <a class="metric-link" href="#income">View income</a>
      </article>
      ${budgetCard(`Office expenses · ${monthLabel(state.ledgerMonth)}`, expenses, state.settlement.officeReserve / 100, `${officeExpenses.length} recorded ${officeExpenses.length === 1 ? 'expense' : 'expenses'}`)}
      ${budgetCard(`Salaries paid · ${monthLabel()}`, salaries, state.budget.salary, 'By payment date')}
      <article class="card metric breakdown"><h2>Donations</h2><strong>${pkr(donations)}</strong><p>Recorded in ${monthLabel()}</p>
        ${state.ledgerMonth >= startMonth ? `<dl>
          <div><dt>Set aside this month</dt><dd>${paisa(state.settlement.donation)}</dd></div>
          <div><dt>Total set aside</dt><dd>${paisa(allocated)}</dd></div>
          <div><dt>Total donations spent</dt><dd>${paisa(spent)}</dd></div>
          <div><dt>${remaining < 0 ? 'Over reserve' : 'Reserve remaining'}</dt><dd>${paisa(Math.abs(remaining))}</dd></div>
        </dl>` : `<p>Reserve starts in ${monthLabel(startMonth)}.</p>`}
      </article>
    </div>
    <div class="dashboard-grid">
      ${incomeAndCosts(income, expenses, salaries, donations)}
      <section class="card balance-card">
        <div><h2>Account balance</h2><strong>${state.bank.currentBalance === null ? 'Unavailable' : paisa(state.bank.currentBalance)}</strong>
          <p>Recorded through ${state.bank.today}</p></div>
        <div class="balance-card-footer">
          <a href="#bank">Open bank account</a></div>
      </section>
    </div>
    <div class="breakdown-grid">
      ${breakdown('Expenses by payer', state.payers.map(payer => [accountName(payer), payerTotals.get(payer) ?? 0]))}
      ${breakdown('Income by project or stakeholder', [...totals(state.income, 'name')])}
    </div>`;
}
function table(columns, rows, empty, search) {
  if (!rows.length) return `<div class="card empty"><span class="empty-mark" aria-hidden="true"></span><p>${empty}</p></div>`;
  const markedRows = rows.map(row => {
    let index = 0;
    return row.replace('<tr>', '<tr role="row">').replace(/<td([^>]*)>/g, (_, attrs) => `<td role="cell" data-label="${escape(columns[index++])}"${attrs}>`);
  });
  return `<section class="card record-list" aria-label="${search?.title ?? 'Records'}">
    ${search ? `<div class="table-toolbar"><h2>${search.title}</h2>
      <div class="search-box"><label class="sr-only" for="record-search">${search.label}</label><input type="search" id="record-search" data-record-search placeholder="${search.label}"></div>
      <span class="record-count" data-record-count role="status">${rows.length} ${rows.length === 1 ? 'record' : 'records'}</span></div>` : ''}
    <div class="table-wrap record-table" tabindex="0" role="region" aria-label="${search?.title ?? 'Record details'}">
      <table role="table"><thead role="rowgroup"><tr role="row">${columns.map(c => `<th scope="col" role="columnheader">${c}</th>`).join('')}</tr></thead>
      <tbody role="rowgroup">${markedRows.join('')}</tbody></table>
    </div>
    ${search ? '<p class="empty search-empty" data-search-empty hidden>No records match your search.</p>' : ''}
  </section>`;
}
view.addEventListener('input', event => {
  if (!event.target.matches('[data-record-search]')) return;
  const terms = event.target.value.toLowerCase().trim().split(/\s+/);
  const list = event.target.closest('.record-list');
  let count = 0;
  for (const row of list.querySelectorAll('tbody tr')) {
    const text = [...row.querySelectorAll('td:not([data-label="Action"], [data-label="Actions"])')].map(cell => cell.textContent).join(' ').toLowerCase();
    row.hidden = !terms.every(term => text.includes(term));
    if (!row.hidden) count++;
  }
  list.querySelector('[data-record-count]').textContent = `${count} ${count === 1 ? 'record' : 'records'}`;
  list.querySelector('[data-search-empty]').hidden = count > 0;
});
const actionsFor = (type, id) => `<div class="row-actions">${button(`${type}:edit:${id}`, 'Edit', true)}${button(`${type}:delete:${id}`, 'Delete', true)}</div>`;
function employees() {
  const active = state.employees.filter(employee => employee.status === 'Active').length;
  return header('Employees', `${active} active · ${state.employees.length - active} inactive`, button('employees:shared-link', 'Get shared form link', true) + button('employees:invite', 'Create employee link', true) + button('employees:new', 'Add employee')) +
    (sharedEmployeeLink ? `<section class="card employee-link"><label>Shared employee form link
      <input type="url" readonly value="${escape(sharedEmployeeLink)}"></label>
      <p class="muted">Send this link to your employee group. Submissions appear as inactive employees until reviewed.</p></section>` : '') +
    (employeeInvitation ? `<section class="card employee-link"><label>Employee form link
      <input type="url" readonly value="${escape(employeeInvitation)}"></label>
      <p class="muted">Send this link to one employee. It expires after seven days or after submission.</p></section>` : '') +
    table(['Employee', 'Status', 'Monthly salary', 'Loan remaining', 'Join date', 'Leave quota', 'Documents', 'Actions'],
      state.employees.map(e => `<tr><td><div class="person">${e.photo
        ? `<img src="/api/employees/${e.id}/photo" alt="" width="38" height="38" loading="lazy">`
        : `<span class="initials" aria-hidden="true">${escape(e.firstName[0] + e.lastName[0])}</span>`}<strong>${escape(e.firstName + ' ' + e.lastName)}</strong></div></td>
        <td><span class="status ${e.status.toLowerCase()}">${e.status}</span></td><td>${pkr(e.salary)}</td><td>${pkr(e.loanRemaining ?? 0)}</td><td>${e.joinDate}</td><td>${e.leaveQuota} days</td>
        <td class="files">${documentTypes.slice(1).filter(([key]) => e[key]).map(([key, label]) => `<a href="/api/employees/${e.id}/${key}" target="_blank" rel="noopener">${label}</a>`).join('') || 'None'}</td>
        <td><div class="doc-buttons">${button('pdf:experience:'+e.id,'Experience letter',true)}${button('pdf:salary:'+e.id,'Salary slip',true)}</div>${actionsFor('employees', e.id)}</td></tr>`), 'No employee records yet.', { title: 'Employee directory', label: 'Search employees' });
}
function ledger(type) {
  const expense = type === 'expenses';
  const rows = state[type];
  const title = expense ? 'Expenses' : 'Income';
  const isAdmin = state.user.role === 'admin';
  const actions = expense ? button('expenses:new', 'Add expense')
    : (isAdmin ? button('project', 'Add project or stakeholder', true) : '') + button('income:new', 'Add income');
  const columns = expense
    ? ['Date', 'Expense type', 'Paid by', 'Description', 'Amount']
    : ['Date', 'Project or stakeholder', 'Received by', 'Description', 'Amount'];
  if (isAdmin) columns.push('Actions');
  const summary = expense
    ? breakdown('By payer', state.payers.map(payer => [payer, totals(rows, 'payer').get(payer) ?? 0]))
    : breakdown('By project or stakeholder', [...totals(rows, 'name')]);
  return header(title, `${escape(monthLabel(state.ledgerMonth))} · ${pkr(sum(rows))} total`, actions) +
    `<div class="ledger">${table(columns,
      rows.map(row => `<tr><td>${row.date}</td><td><strong>${escape(expense ? row.category : row.name)}</strong></td>
        ${expense ? `<td>${escape(accountName(row.payer))}</td>` : `<td>${escape(accountName(row.recipient))}</td>`}<td>${escape(row.description || '—')}</td><td>${pkr(row.amount)}</td>${isAdmin ? `<td>${actionsFor(type, row.id)}</td>` : ''}</tr>`),
      `No ${title.toLowerCase()} recorded for this month.`, { title: `${title} ledger`, label: `Search ${title.toLowerCase()}` })}${summary}</div>`;
}
function bankPage() {
  const { bank, settlement } = state;
  const salaryMonthLabel = monthLabel(state.salaries.month);
  const totals = bank.currentTotals;
  const paid = state.salaries.paid.reduce((total, row) => total + row.transferred, 0);
  const payrollNote = bank.payroll
    ? `${salaryMonthLabel} payroll of ${pkr(bank.payroll.amount)} was recorded on ${bank.payroll.date}.`
    : `${pkr(paid)} recorded for ${salaryMonthLabel} · ${state.salaries.pending.length} pending`;
  const payrollAction = bank.payroll
    ? button('bank:undo-payroll', 'Reverse payroll entry', true)
    : '<a class="quiet-link" href="#salary">Open Salary Payout</a>';
  const settlementRows = settlement.partners.map(row => {
    const title = row.due < 0 ? 'Deposit to Qualitx' : row.due > 0 ? 'Pay out from Qualitx' : 'Settled';
    const action = bank.opening && row.due
      ? button(`bank:transfer:${row.partner}`, row.due < 0 ? 'Record deposit' : 'Record payout', true)
      : '';
    return `<article class="card breakdown">
      <h3>${accountName(row.partner)}</h3>
      <dl><div><dt>Equal share</dt><dd>${paisa(settlement.equalShare)}</dd></div>
      <div><dt>Expenses paid personally</dt><dd>+${paisa(row.reimbursable)}</dd></div>
      <div><dt>Income already held</dt><dd>−${paisa(row.held)}</dd></div>
      <div><dt>Net transfers to Qualitx</dt><dd>${paisa(row.transferred)}</dd></div>
      <div class="settlement-due"><dt>${title}</dt><dd>${paisa(Math.abs(row.due))}</dd></div></dl>${action}</article>`;
  }).join('');
  return header('Bank Account', 'Qualitx bank account',
    button('bank:opening', bank.opening ? 'Edit initial balance' : 'Set initial balance', true)) +
    `<article class="card metric breakdown bank-balance">
      <h2>Account balance</h2>
      <strong>${bank.currentBalance === null ? 'Unavailable' : paisa(bank.currentBalance)}</strong>
      ${totals ? `<p>From ${bank.opening.date} through ${bank.today}</p>
      <dl>
        <div><dt>Initial balance</dt><dd>${paisa(bank.opening.amount)}</dd></div>
        <div><dt>Income received by Qualitx</dt><dd>+${paisa(totals.income)}</dd></div>
        ${totals.deposits ? `<div><dt>Partner deposits</dt><dd>+${paisa(totals.deposits)}</dd></div>` : ''}
        <div><dt>Expenses paid by Qualitx</dt><dd>−${paisa(totals.expenses)}</dd></div>
        <div><dt>Salaries paid</dt><dd>−${paisa(totals.salaries)}</dd></div>
        ${totals.withdrawals ? `<div><dt>Partner withdrawals</dt><dd>−${paisa(totals.withdrawals)}</dd></div>` : ''}
        ${totals.repayments ? `<div><dt>Loan repayments</dt><dd>+${paisa(totals.repayments)}</dd></div>` : ''}
        ${totals.payouts ? `<div><dt>Partner payouts</dt><dd>−${paisa(totals.payouts)}</dd></div>` : ''}
      </dl>
      <p>Income received by a partner counts here once a deposit to Qualitx is recorded.</p>`
      : `<p>${bank.opening ? `The opening date is ${bank.opening.date}.` : 'Set the initial balance and opening date to start tracking.'}</p>`}
    </article>
    ${bank.loans ? loanPanel(bank) : ''}
    <details class="card breakdown bank-section bank-planning">
      <summary>Monthly settlement and salary planning · ${escape(monthLabel())}</summary>
      <p>${payrollNote}</p>${payrollAction}
      <div class="breakdown-grid">
        <article class="card breakdown"><h3>Income allocation</h3>
          <dl><div><dt>Income for ${monthLabel(state.ledgerMonth)}</dt><dd>${paisa(settlement.totalIncome)}</dd></div>
          ${settlement.donationPercent ? `<div><dt>Donation (${settlement.donationPercent}% of office budget)</dt><dd>−${paisa(settlement.donation)}</dd></div>` : ''}
          <div><dt>Employee salary budget</dt><dd>−${paisa(settlement.salaryReserve)}</dd></div>
          <div><dt>${settlement.donationPercent ? 'Office expense budget after donation' : 'Office expense budget'}</dt><dd>−${paisa(settlement.officeReserve)}</dd></div>
          <div><dt>${settlement.remaining < 0 ? 'Budget shortfall' : 'Remaining after reserves'}</dt><dd>${paisa(Math.abs(settlement.remaining))}</dd></div>
          ${settlement.roundingReserve ? `<div><dt>Rounding retained by Qualitx</dt><dd>${paisa(settlement.roundingReserve)}</dd></div>` : ''}
          </dl>
        </article>
        ${settlementRows}
      </div>
    </details>
    <section class="bank-section" aria-labelledby="movements-title">
      <h2 id="movements-title">Bank activity · ${escape(monthLabel())}</h2>
      ${table(['Date', 'Transaction', 'Details', 'Amount'], bank.movements.map(row =>
        `<tr><td>${row.date}</td><td>${row.kind}</td><td>${escape(row.kind === 'Partner transfer' ? accountName(row.label) : row.label)}</td><td>${row.amount > 0 ? '+' : ''}${paisa(row.amount)}</td></tr>`),
        'No bank activity recorded from the opening date for this month.')}
    </section>
    ${bank.transfers.length ? `<section class="bank-section" aria-labelledby="transfers-title"><h2 id="transfers-title">Recorded settlement transfers</h2>
      ${table(['Date', 'Partner', 'Direction', 'Amount', 'Actions'], bank.transfers.map(row =>
        `<tr><td>${row.date}</td><td>${accountName(row.partner)}</td><td>${row.amount > 0 ? 'Deposit' : 'Payout'}</td><td>${paisa(Math.abs(row.amount))}</td><td>${button('bank:undo-transfer:' + row.id, 'Reverse entry', true)}</td></tr>`),
        '')}</section>` : ''}`;
}

function bankEditor(action, id) {
  const reportingMonth = month.value;
  const bank = state.bank;
  if (action === 'void') {
    const row = bank.loans.find(entry => entry.id === Number(id));
    return openEditor('Void loan entry', `<p>${accountName(row.partner)} · ${row.kind} · ${paisa(row.amount)} · ${row.date}</p>
      <p>This removes the entry from balances and keeps it in history.</p>` +
      input('reason','Reason','','text','required maxlength="250"'), async data => {
        await api('bank/loans/'+id+'/void','POST',{reason:data.get('reason')});
        return 'Loan entry voided.';
      },'Void entry');
  }
  if (['borrow','repay'].includes(action)) return loanEditor(action,id);
  if (action === 'opening') {
    const opening = bank.opening ?? {};
    openEditor('Initial bank balance', input('date', 'Opening date', opening.date ?? reportingMonth + '-01', 'date') +
      input('amount', 'Initial balance (PKR)', opening.amount === undefined ? '' : (opening.amount / 100).toFixed(2), 'number', 'required min="0" step="0.01"') +
      '<p class="muted">Enter the bank balance before the first transaction on the opening date. The ERP applies recorded transactions dated on or after that date.</p>', async data => {
      await api('bank/opening', 'PUT', { date: data.get('date'), amount: toPaisa(data.get('amount')) });
      return 'Initial balance saved.';
    });
  } else if (action === 'transfer') {
    const row = state.settlement.partners.find(partner => partner.partner === id);
    const direction = row.due < 0 ? 'deposit' : 'payout';
    openEditor(direction === 'deposit' ? 'Record partner deposit' : 'Record partner payout',
      `<p>${accountName(id)} · Settlement for ${escape(monthLabel())}</p>` +
      input('date', 'Transfer date', isoToday(), 'date') +
      input('amount', 'Amount (PKR)', (Math.abs(row.due) / 100).toFixed(2), 'number', 'required min="0.01" step="0.01"'), async data => {
        await api('bank/transfers', 'POST', { month: reportingMonth, date: data.get('date'), partner: id, direction, amount: toPaisa(data.get('amount')) });
        return 'Bank transfer recorded.';
      }, 'Record transfer');
  } else {
    const salaryMonth = state.salaries.month;
    const payroll = action === 'undo-payroll';
    openEditor('Reverse bank entry', `<p>Reverse this ${payroll ? 'salary payment' : 'partner transfer'} in the bank ledger?</p>`, async () => {
      await api(payroll ? 'bank/payroll/' + salaryMonth : 'bank/transfers/' + id, 'DELETE', {});
      return 'Bank entry reversed.';
    }, 'Reverse entry');
  }
}

const salaryFields = [['salary', 'Total salary'], ['bonus', 'Bonus'], ['loan', 'Loan deduction']];
function payoutPreview(values, available) {
  const net = Number(values.salary) + Number(values.bonus) - Number(values.loan);
  const remaining = available - Number(values.loan);
  const error = net < 0 ? 'Loan deduction cannot exceed salary plus bonus.'
    : remaining < 0 ? 'Loan deduction cannot exceed the outstanding loan balance.' : '';
  return { net, remaining, error };
}
function salaryPage() {
  const { month: salaryMonth, legacy, paid, pending } = state.salaries;
  const rows = [
    ...pending.map(row => ({ ...row, employee: row.id, bonus: 0, loan: 0 })),
    ...paid,
  ];
  const paidTotal = legacy?.amount ?? paid.reduce((total, row) => total + row.transferred, 0);
  const note = legacy
    ? 'This month has a recorded payroll total. To replace it with individual payments, first reverse that entry in the Bank Account tab.'
    : !state.bank.opening ? 'Set an initial balance in the Bank Account tab before recording a payment.' : '';
  const heading = header('Salary Payout', `Pay period ${monthLabel(salaryMonth)} · Reporting month ${monthLabel()}`) +
    `<div class="payroll-summary card" aria-label="Payroll summary"><div><span>Paid for this pay period</span><strong>${pkr(paidTotal)}</strong></div>
      <div><span>Individual payments</span><strong>${paid.length}</strong></div><div><span>Pending employees</span><strong>${legacy ? '—' : pending.length}</strong></div></div>` +
    (note ? `<p class="salary-note">${note} <a href="#bank">Bank Account</a></p>` : '');
  if (!rows.length) return heading + '<div class="card empty"><p>No active employees or recorded salary payments for this month.</p></div>';

  return heading + `<div class="card table-wrap salary-table" role="region" aria-label="Salary payments">
    <table role="table"><thead role="rowgroup"><tr role="row">${['Employee', 'Total salary', 'Bonus', 'Loan deduction', 'Loan remaining', 'Actual transferred', 'Action'].map(label => `<th scope="col" role="columnheader">${label}</th>`).join('')}</tr></thead>
    <tbody role="rowgroup">${rows.map(row => {
      const form = 'payout-' + row.employee;
      const draft = payoutDrafts.get(salaryMonth + ':' + row.employee);
      const values = draft && draft.revision === row.revision ? draft.values : row;
      const locked = Boolean(legacy);
      const loanRemaining = row.loanRemaining ?? 0;
      const available = loanRemaining + row.loan;
      const { net, remaining, error } = payoutPreview(values, available);
      return `<tr role="row" data-payout-row data-available-loan="${available}">
        <td role="cell"><strong>${escape(row.name)}</strong><small>${row.date ? `<span class="status active">Paid</span> ${row.date}` : legacy ? 'Covered by monthly payroll' : '<span class="status pending">Pending</span>'}</small>
          ${row.loanAmount ? `<small>Total loan issued ${pkr(row.loanAmount)}</small>` : ''}</td>
        ${salaryFields.map(([key, label]) => `<td role="cell" data-label="${label}">${locked
          ? pkr(values[key])
          : `<input form="${form}" type="number" name="${key}" inputmode="numeric" min="0" max="1000000000000" step="1" required aria-label="${label} for ${escape(row.name)}" value="${escape(values[key])}">`}</td>`).join('')}
        <td role="cell" data-label="Loan remaining"><output form="${form}" data-loan-balance>${locked ? pkr(loanRemaining) : error ? '—' : pkr(remaining)}</output></td>
        <td role="cell" data-label="Actual transferred"><output form="${form}" data-net>${locked ? '—' : error ? '—' : pkr(net)}</output></td>
        <td role="cell"><form id="${form}" data-payout="${row.employee}">
          <button type="submit"${row.date ? ' class="quiet"' : ''}${locked || !row.date && !state.bank.opening ? ' disabled' : ''}>${row.date ? 'Save correction' : 'Pay'}</button>
        </form></td>
      </tr>`;
    }).join('')}</tbody></table>
  </div><p class="footnote">Loan remaining shows the balance after the entered deduction. Pay records the transfer and applies the deduction to the employee loan.</p>`;
}

function payoutValues(form) {
  return Object.fromEntries(salaryFields.map(([field]) => [field, Number(form.elements.namedItem(field).value)]));
}

view.addEventListener('input', event => {
  const form = event.target.form;
  if (!form?.dataset.payout) return;
  const row = form.closest('[data-payout-row]');
  const values = payoutValues(form);
  const { net, remaining, error } = payoutPreview(values, Number(row.dataset.availableLoan));
  form.elements.namedItem('loan').setCustomValidity(error);
  row.querySelector('[data-net]').textContent = error ? '—' : pkr(net);
  row.querySelector('[data-loan-balance]').textContent = error ? '—' : pkr(remaining);
  const employee = Number(form.dataset.payout);
  const revision = state.salaries.paid.find(payment => payment.employee === employee)?.revision;
  payoutDrafts.set(state.salaries.month + ':' + employee, {
    revision,
    values: Object.fromEntries(salaryFields.map(([field]) => [field, form.elements.namedItem(field).value])),
  });
});

view.addEventListener('submit', event => {
  const form = event.target;
  if (!form.dataset.payout || !state) return;
  event.preventDefault();
  const employee = Number(form.dataset.payout);
  const previous = state.salaries.paid.find(row => row.employee === employee);
  const payee = previous ?? state.salaries.pending.find(row => row.id === employee);
  const reportingMonth = month.value;
  const salaryMonth = state.salaries.month;
  const values = payoutValues(form);
  const { net, remaining, error } = payoutPreview(values, Number(form.closest('[data-payout-row]').dataset.availableLoan));
  if (error) {
    const loan = form.elements.namedItem('loan');
    loan.setCustomValidity(error);
    loan.reportValidity();
    return;
  }
  const earliest = [reportingMonth + '-01', state.bank.opening?.date ?? ''].sort().at(-1);
  const paymentDate = [isoToday(), earliest].sort().at(-1);
  const title = previous ? 'Correct salary payment' : 'Record salary payment';
  const detail = previous
    ? `<p>Change the recorded transfer for ${escape(payee.name)} from ${pkr(previous.transferred)} to ${pkr(net)}. The original bank deduction will be updated.</p>`
    : `<p>Record a ${pkr(net)} salary payment for ${monthLabel(salaryMonth)} to ${escape(payee.name)} and deduct it from the Qualitx bank ledger.</p>` +
      input('date', 'Payment date', paymentDate, 'date', `required min="${earliest}"`);
  openEditor(title, detail + (payee.loanAmount ? `<p>Loan remaining after this payment ${pkr(remaining)}.</p>` : ''), async data => {
    await api(`salary-payouts/${salaryMonth}/${employee}`, previous ? 'PUT' : 'POST',
      previous ? { ...values, revision: previous.revision } : { ...values, date: data.get('date') });
    payoutDrafts.delete(salaryMonth + ':' + employee);
    return previous ? 'Salary payment and bank deduction corrected.' : 'Salary payment recorded.';
  }, previous ? 'Save correction' : 'Confirm payment');
});

function passwordEditor(account) {
  const self = account.id === state.user.id;
  const attrs = 'required minlength="16" maxlength="512" autocomplete="new-password"';
  openEditor(self ? 'Change password' : 'Reset password', `
    <p><strong>${escape(account.username)}</strong> · All sessions for this account will end.</p>
    ${self ? input('current','Current password','','password','required autocomplete="current-password"') : ''}
    ${input('password','New password · minimum 16 characters','','password',attrs)}
    ${input('confirm','Confirm new password','','password',attrs)}`, async data => {
    if (data.get('password') !== data.get('confirm')) throw new Error('Passwords do not match.');
    await api('users/' + account.id + '/password','PUT',{current:data.get('current'),password:data.get('password')});
    if (self) location.replace('/login');
    return 'Password updated. Sign in with the new password.';
  }, self ? 'Change and sign out' : 'Reset password');
}
document.querySelector('#change-password').onclick = () => {
  if (state) passwordEditor(state.user);
};

const personalPartners = ['Hamza','Abdul Rehman'];
const otherPartner = borrower => personalPartners.find(name => name !== borrower);
function personalBalance(borrower) {
  return state.personalLoans.reduce((sum,row) => row.partner !== borrower || row.voidReason
    ? sum : sum + (row.kind === 'Loan' ? row.amount : -row.amount), 0);
}
function personalDirection(row) {
  const verb = row.kind === 'Loan' ? ' borrowed from ' : ' repaid ';
  return accountName(row.partner) + verb + accountName(otherPartner(row.partner));
}
const personalAmount = amount => amount % 100 ? paisa(amount) : pkr(amount / 100);
const personalNet = () => personalBalance('Hamza') - personalBalance('Abdul Rehman');

function personalPage() {
  const net = personalNet();
  const payer = net > 0 ? 'Hamza' : 'Abdul Rehman';
  const summary = net ? accountName(payer) + ' owes ' + accountName(otherPartner(payer)) : 'No payment due';
  const open = personalPartners.filter(personalBalance);
  return header('Personal Loans','All dates · Separate from Qualitx finances') +
    `<section class="card personal-summary">
      <div><h2>${summary}</h2><strong>${personalAmount(Math.abs(net))}</strong>
      ${open.length === 2 ? `<details><summary>How this is calculated</summary>
        ${open.map(name => `<p>${accountName(name)} still owes ${personalAmount(personalBalance(name))} on individual loans.</p>`).join('')}
        <p>The difference is the amount needed to settle up.</p></details>` : ''}</div>
      <div class="actions">${button('personal:loan','Record loan',!!open.length)}
      ${open.length ? button('personal:repay','Record repayment') : ''}</div>
    </section>
    <section class="bank-section">${table(['Date','Transaction','Amount','Action'],
      state.personalLoans.map(row => `<tr><td>${row.date}</td><td>${personalDirection(row)}
      ${row.note ? `<small>${escape(row.note)}</small>` : ''}</td><td>${personalAmount(row.amount)}</td>
      <td>${row.voidReason ? 'Voided by '+escape(row.voidBy)+' · '+escape(row.voidReason) : button('personal:void:'+row.id,'Void',true)}</td></tr>`),
      'No personal loans recorded.',{title:'History',label:'Search history'})}</section>`;
}
function personalEditor(action, id) {
  if (action === 'void') {
    const row = state.personalLoans.find(item => item.id === Number(id));
    return openEditor('Void personal entry', `<p>${personalDirection(row)} · ${row.kind} · ${paisa(row.amount)} · ${row.date}</p>` +
      input('reason','Reason','','text','required maxlength="250"'), async data => {
        await api('personal/loans/'+id+'/void','POST',{reason:data.get('reason')});
        return 'Entry voided and kept in history.';
      },'Void entry');
  }
  const repay = action === 'repay';
  const kind = repay ? 'Repayment' : 'Loan';
  const net = personalNet();
  const choices = personalPartners.filter(name => !repay || personalBalance(name))
    .map(name => [name,personalDirection({partner:name,kind})]);
  const selected = repay && net ? (net > 0 ? 'Hamza' : 'Abdul Rehman') : null;
  openEditor(repay ? 'Record repayment' : 'Record loan',
    select('partner',repay ? 'Who paid back the money?' : 'Who borrowed the money?',choices,selected) +
    input('date','Transaction date',state.bank.today,'date',`required max="${state.bank.today}"`) +
    input('amount','Amount (PKR)','','number','required min="0.01" step="0.01"') +
    input('note','Note (optional)','','text','maxlength="250"'), async data => {
      await api('personal/loans','POST',{...Object.fromEntries(data),kind,amount:toPaisa(data.get('amount'))});
      return 'Personal '+kind.toLowerCase()+' recorded.';
    },repay ? 'Record repayment' : 'Record loan');
  if (selected) fields.querySelector('[name=amount]').value = Math.abs(net) / 100;
  if (repay) fields.querySelector('[name=partner]').onchange = () => { fields.querySelector('[name=amount]').value = ''; };
}

function loanPanel(bank) {
  const cards = state.settlement.partners.map(({partner}) => {
    const entries = bank.loans.filter(row => row.partner === partner && !row.voidReason);
    const total = kind => entries.reduce((sum,row) => sum + (row.kind === kind ? row.amount : 0),0);
    const borrowed = total('Withdrawal') + total('Opening debt');
    const repaid = total('Repayment');
    return `<article class="card breakdown"><h3>${accountName(partner)}</h3>
      <dl><div><dt>Borrowed incl. opening debt</dt><dd>${paisa(borrowed)}</dd></div>
      <div><dt>Repaid</dt><dd>${paisa(repaid)}</dd></div>
      <div class="settlement-due"><dt>Outstanding</dt><dd>${paisa(borrowed - repaid)}</dd></div></dl>
      <div class="actions">${button('bank:borrow:'+partner,'Record borrowing',true)}
      ${borrowed > repaid ? button('bank:repay:'+partner,'Record repayment') : ''}</div></article>`;
  }).join('');
  return `<section class="bank-section"><h2>Partner loans</h2>
    <p class="muted">All dates · Separate from monthly profit settlements and employee loans.</p>
    <div class="breakdown-grid loan-cards">${cards}</div>
    <details class="loan-history"><summary>Borrowing and repayment history (${bank.loans.length})</summary>
    ${table(['Date','Partner','Entry','Note','Amount','Action'], bank.loans.map(row =>
      `<tr><td>${row.date}</td><td>${accountName(row.partner)}</td><td>${row.kind}</td><td>${escape(row.note || '—')}</td><td>${paisa(row.amount)}</td>
        <td>${row.voidReason ? 'Voided by '+escape(row.voidBy)+' · '+escape(row.voidReason) : button('bank:void:'+row.id,'Void',true)}</td></tr>`),'No entries yet.')}</details></section>`;
}
function loanEditor(action, partner) {
  const repay = action === 'repay';
  const kinds = [['Withdrawal','Withdrawal from Qualitx'],['Opening debt','Opening debt · already reflected in bank balance']];
  openEditor(repay ? 'Record repayment' : 'Record borrowing',
    `<p><strong>${accountName(partner)}</strong></p>` +
    (repay ? '<p>Repayment increases the Qualitx bank balance.</p>' :
      select('kind','Entry type',kinds,null) + '<p class="muted">Use opening debt for money taken before tracking began. It increases the amount owed without deducting cash again.</p>') +
    input('date','Transaction date',state.bank.today,'date',`required max="${state.bank.today}"`) +
    input('amount','Amount (PKR)','','number','required min="0.01" step="0.01"') +
    input('note','Note (optional)','','text','maxlength="250"'), async data => {
      await api('bank/loans','POST',{...Object.fromEntries(data),partner,kind:repay?'Repayment':data.get('kind'),amount:toPaisa(data.get('amount'))});
      return 'Partner ledger updated.';
    },'Record entry');
}

function documentEditor(employee, kind) {
  const letter = kind === 'experience';
  const name = employee.firstName + ' ' + employee.lastName;
  openEditor(letter ? 'Experience letter' : 'Salary slip',
    `<p><strong>${escape(name)}</strong> · Qualitx letterhead</p>` +
    input('designation','Designation','','text','required maxlength="100"') +
    input('cnic','CNIC (optional)','','text','placeholder="12345-1234567-1" maxlength="15" autocomplete="off"') +
    `<label class="checkbox"><input type="checkbox" name="current" ${employee.status === 'Active' ? 'checked' : ''}> Currently employed at Qualitx</label>` +
    (letter ? '<div class="field-grid">' + input('start','Start date',employee.joinDate,'date') +
      input('end','End date', '', 'date') + '</div>' +
      input('salary','Monthly salary (PKR) · clear to omit',employee.salary || '','number','min="0" step="1"') :
      input('month','Last pay period',state.salaries.month,'month') +
      select('count','Include',['1','2','3'].map(n=>[n,n === '1' ? 'One month' : n+' consecutive months']),'1') +
      '<p class="muted">Each paid month includes PKR 5,000 fuel allowance within salary. Bonuses are added once. Check the box to confirm current employment on the slip.</p>'),
    async data => {
      const res = await fetch('/api/employees/'+employee.id+'/'+kind,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...Object.fromEntries(data),current:data.has("current")})});
      if (!res.ok) throw new Error((await res.json()).error);
      const link = document.createElement('a');
      link.href = URL.createObjectURL(await res.blob());
      link.download = (letter ? 'Experience letter' : 'Salary slip') + ' - ' + name + '.pdf';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      return 'PDF generated.';
    },'Download PDF');
  if (letter) {
    const current = fields.querySelector('[name=current]');
    const end = fields.querySelector('[name=end]');
    function updatePeriod() {
      end.disabled = current.checked;
      end.required = !current.checked;
      end.closest('label').hidden = current.checked;
    }
    current.onchange = updatePeriod;
    updatePeriod();
  }
}

function usersPage() {
  return header('Users', 'Manage who can sign in to Qualitx ERP.', button('users:new', 'Add user')) +
    table(['Name', 'Username', 'Role', 'Status', 'Action'], state.accounts.map(account => {
      const status = account.active ? 'Active' : 'Disabled';
      const self = account.id === state.user.id;
      const action = [
        account.id ? button('users:edit:'+account.id,'Edit',true) : 'Primary account',
        self || account.id ? button('users:password:'+account.id,self ? 'Change password' : 'Reset password',true) : '',
        account.id && !self ? button('users:toggle:'+account.id,account.active ? 'Disable' : 'Enable',true) : '',
      ].join('');
      return `<tr><td><strong>${escape(account.name)}</strong></td><td>${escape(account.username)}</td>
        <td>${roleLabel(account.role)}</td><td><span class="status ${account.active ? 'active' : ''}">${status}</span></td>
        <td><div class="actions">${action}</div></td></tr>`;
    }), 'No ERP accounts yet.', { title: 'Account directory', label: 'Search users' });
}
function userEditor(action, id) {
  if (action === 'new') {
    openEditor('Add ERP user', `<div class="field-grid">
      ${input('name', 'Full name', '', 'text', 'required maxlength="100"')}
      ${input('username', 'Username', '', 'text', 'required minlength="3" maxlength="40" pattern="[a-zA-Z0-9][a-zA-Z0-9._\\-]{2,39}" autocapitalize="none" spellcheck="false"')}
      </div>${select('role', 'Role', [['user', 'ERP User'], ['admin', 'Administrator']], 'user')}
      <p class="muted">ERP Users can view and add expenses and income. Administrators manage all pages and accounts.</p>
      ${input('password', 'Initial password', '', 'password', 'required minlength="16" maxlength="512" autocomplete="new-password"')}
      <p class="muted">Use at least 16 characters. Share the password privately with this user.</p>`, async data => {
      await api('users', 'POST', Object.fromEntries(data));
      return 'ERP user added.';
    }, 'Create user');
    return;
  }
  const account = state.accounts.find(row => row.id === Number(id));
  if (action === 'password') return passwordEditor(account);
  if (action === 'edit') {
    const self = account.id === state.user.id;
    return openEditor('Edit ' + account.username, input('name','Full name',account.name,'text','required maxlength="100"') +
      (self ? '' : select('role','Role',[['user','ERP User'],['admin','Administrator']],account.role) +
      '<p class="muted">Changing roles signs this user out. Administrators have full access to payroll, accounts and employee documents.</p>'), async data => {
        await api('users/'+id,'PUT',{name:data.get('name'),role:data.get('role') ?? account.role});
        return 'Account updated.';
      });
  }
  const next = !account.active;
  const title = next ? 'Enable user' : 'Disable user';
  openEditor(title, `<p>${title} <strong>${escape(account.username)}</strong>?${next ? '' : ' This will sign the user out.'}</p>`, async () => {
    await api('users/' + account.id, 'PATCH', { active: next });
    return next ? 'ERP user enabled.' : 'ERP user disabled.';
  }, title);
}

function render() {
  if (!state) return;
  const pages = allowedViews();
  const requested = location.hash.slice(1);
  const current = pages.includes(requested) ? requested : pages[0];
  if (requested && requested !== current) history.replaceState(null, '', '#' + current);
  for (const link of document.querySelectorAll('nav a')) {
    link.hidden = !pages.includes(link.hash.slice(1));
    if (link.hash === '#' + current) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  for (const group of document.querySelectorAll('.nav-group')) group.hidden = !group.querySelector('a:not([hidden])');
  const pagesByName = { overview, employees, salary: salaryPage, bank: bankPage, personal: personalPage, users: usersPage };
  view.innerHTML = ledgerViews.includes(current) ? ledger(current) : pagesByName[current]();
}
function input(name, label, value = '', type = 'text', attributes = 'required') {
  return `<label>${label}<input name="${name}" type="${type}" value="${escape(value)}" ${attributes}></label>`;
}
function select(name, label, values, selected) {
  return `<label>${label}<select name="${name}" required><option value="" disabled${selected == null ? ' selected' : ''}>Choose one</option>${values.map(value => {
    const [id, text] = Array.isArray(value) ? value : [value, value];
    return `<option value="${escape(id)}"${id === selected ? ' selected' : ''}>${escape(text)}</option>`;
  }).join('')}</select></label>`;
}
function openEditor(title, markup, handler, submitLabel = 'Save') {
  message('');
  document.querySelector('#dialog-title').textContent = title;
  fields.innerHTML = markup;
  formError.hidden = true;
  submit.textContent = submitLabel;
  submit.classList.toggle('danger', submitLabel === 'Delete record');
  save = handler;
  dialog.showModal();
}
function readImage(file) {
  const limit = state.fileLimit ?? 5_000_000;
  if (file.size > limit) throw new Error(`Each image must be ${limit / 1_000_000} MB or smaller.`);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Unable to read image.'));
    reader.readAsDataURL(file);
  });
}
function employeeEditor(record) {
  const e = record ?? {};
  const markup = `<div class="field-grid">
    ${input('firstName','First name',e.firstName,'text','required maxlength="80"')}
    ${input('lastName','Last name',e.lastName,'text','required maxlength="80"')}
    ${input('salary','Monthly salary (PKR)',e.salary,'number','required min="0" step="1"')}
    ${input('joinDate','Join date',e.joinDate ?? isoToday(),'date')}
    ${input('leaveQuota','Leave quota (days)',e.leaveQuota,'number','required min="0" max="365" step="1"')}
    ${select('status','Status',['Active','Inactive'],e.status ?? 'Active')}
    </div><fieldset><legend>Employee loan</legend>
    ${input('loanAmount','Loan amount (PKR)',e.loanAmount ?? 0,'number','required min="0" max="1000000000000" step="1"')}
    <p class="muted loan-help">Enter the total issued, including any amount already repaid. Current balance ${pkr(e.loanRemaining ?? 0)}.</p>
    </fieldset><fieldset><legend>Employee images</legend><p class="muted">JPEG, PNG, or WebP · Up to ${(state.fileLimit ?? 5_000_000) / 1_000_000} MB each</p>
    ${state.demo ? '<p class="muted">CNIC uploads are disabled in this demo.</p>' : ''}
    ${documentTypes.map(([key,label]) => `<div class="upload"><label>${label}<input type="file" name="${key}" accept="image/jpeg,image/png,image/webp"${state.demo && key !== 'photo' ? ' disabled' : ''}></label>
      ${e[key] ? `<label class="checkbox"><input type="checkbox" name="remove-${key}">Remove current image</label>` : ''}</div>`).join('')}</fieldset>`;
  openEditor(record ? 'Edit employee' : 'Add employee', markup, async data => {
    const payload = Object.fromEntries(['firstName','lastName','joinDate','status'].map(key => [key,data.get(key)]));
    payload.salary = Number(data.get('salary'));
    payload.leaveQuota = Number(data.get('leaveQuota'));
    payload.loanAmount = Number(data.get('loanAmount'));
    for (const [key] of documentTypes) {
      const file = data.get(key);
      if (file?.size && data.has('remove-' + key)) throw new Error('Choose either replacement or removal for each image.');
      if (file?.size) payload[key] = await readImage(file);
      else if (data.has('remove-' + key)) payload[key] = null;
    }
    await api(record ? 'employees/' + record.id : 'employees', record ? 'PUT' : 'POST', payload);
    return 'Employee saved.';
  });
}
function ledgerEditor(type, row) {
  const expense = type === 'expenses';
  const label = expense ? 'expense' : 'income';
  const markup = `<div class="field-grid">
    ${input('date','Date',row?.date ?? isoToday(),'date')}
    ${input('amount','Amount (PKR)',row?.amount,'number','required min="1" step="1"')}
    ${expense
      ? select('category','Expense type',state.categories,row?.category) + select('payer','Paid by',state.payers.map(payer => [payer, accountName(payer)]),row?.payer)
      : select('project','Project or stakeholder',state.projects.map(p=>[p.id,p.name]),row?.project) + select('recipient','Received by',state.payers.map(recipient => [recipient, accountName(recipient)]),row?.recipient ?? 'Qualitx')}
    </div><label>Description (optional)<textarea name="description" rows="3" maxlength="1000">${escape(row?.description)}</textarea></label>`;
  openEditor((row ? 'Edit ' : 'Add ') + label, markup, async data => {
    const payload = Object.fromEntries(data);
    payload.amount = Number(payload.amount);
    if (!expense) payload.project = Number(payload.project);
    await api(row ? type + '/' + row.id : type, row ? 'PUT' : 'POST', payload);
    selectedMonth = month.value = payload.date.slice(0, 7);
    return expense ? 'Expense saved.' : 'Income saved.';
  });
}
function deleteEditor(type, id) {
  const employee = type === 'employees';
  const copy = employee ? 'Delete this employee and their stored images?' : 'Delete this entry from the ledger?';
  openEditor('Delete record', `<p>${copy}</p>`, async () => {
    await api(type + '/' + id, 'DELETE', {});
    return 'Record deleted.';
  }, 'Delete record');
}

view.addEventListener('click', event => {
  const target = event.target.closest('button[data-action]');
  if (!target || !state) return;
  const [type, action, id] = target.dataset.action.split(':');
  if (type === 'personal') return personalEditor(action,id);
  if (type === 'pdf') return documentEditor(state.employees.find(e => e.id === Number(id)),action);
  if (type === 'users') {
    userEditor(action, id);
  } else if (type === 'bank') {
    bankEditor(action, id);
  } else if (type === 'budget') {
    openEditor('Edit monthly budgets', input('salary','Salary budget (PKR)',state.budget.salary,'number','required min="0" step="1"') +
      input('office','Office expenses budget (PKR)',state.budget.office,'number','required min="0" step="1"'), async data => {
      await api('budget','PUT',{salary:Number(data.get('salary')),office:Number(data.get('office'))});
      return 'Monthly budgets saved.';
    });
  } else if (type === 'project') {
    openEditor('Add project or stakeholder', input('name','Project or stakeholder name','','text','required maxlength="100"'), async data => {
      await api('projects','POST',{name:data.get('name')});
      return 'Project or stakeholder added.';
    });
  } else if (type === 'employees' && action === 'shared-link') {
    api('employee-invitations/shared').then(({ url }) => {
      sharedEmployeeLink = url;
      render();
      const link = view.querySelector('.employee-link input');
      link?.focus();
      link?.select();
    }).catch(error => message(error.message, true));
  } else if (type === 'employees' && action === 'invite') {
    openEditor('Create employee link', '<p class="muted">These settings will be applied to the employee record after submission.</p>' +
      input('salary','Monthly salary (PKR)','','number','required min="0" step="1"') +
      input('joinDate','Join date',isoToday(),'date','required') +
      input('leaveQuota','Leave quota (days)','','number','required min="0" max="365" step="1"'), async data => {
      const { url } = await api('employee-invitations', 'POST', {
        salary: Number(data.get('salary')),
        joinDate: data.get('joinDate'),
        leaveQuota: Number(data.get('leaveQuota')),
      });
      employeeInvitation = url;
      return 'Employee link created.';
    });
  } else if (action === 'delete') {
    deleteEditor(type, id);
  } else {
    const record = state[type].find(row => row.id === Number(id));
    if (type === 'employees') employeeEditor(record);
    else ledgerEditor(type, record);
  }
});
editor.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy) return;
  busy = submit.disabled = true;
  formError.hidden = true;
  const data = new FormData(editor);
  try {
    const confirmation = await save(data);
    dialog.close();
    await refresh();
    message(confirmation);
  } catch (error) {
    if (dialog.open) {
      formError.textContent = error.message;
      formError.hidden = false;
    }
  } finally {
    busy = submit.disabled = false;
  }
});
for (const id of ['cancel','cancel-top']) document.querySelector('#' + id).onclick = () => { if (!busy) dialog.close(); };
dialog.addEventListener('close', () => { fields.replaceChildren(); save = null; });
dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
const workspaceMenu = document.querySelector('#workspace-menu');
const workspaceNav = document.querySelector('#workspace-nav');
function setWorkspaceMenu(expanded) {
  workspaceMenu.setAttribute('aria-expanded', String(expanded));
  workspaceNav.classList.toggle('menu-open', expanded);
}
workspaceMenu.addEventListener('click', () => setWorkspaceMenu(workspaceMenu.getAttribute('aria-expanded') !== 'true'));
workspaceNav.addEventListener('click', event => {
  if (event.target.closest('a')) setWorkspaceMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && workspaceMenu.getAttribute('aria-expanded') === 'true') {
    setWorkspaceMenu(false);
    workspaceMenu.focus();
  }
});
window.addEventListener('hashchange', () => { message(''); render(); });
month.addEventListener('change', () => {
  if (!month.validity.valid || !month.value) {
    month.value = selectedMonth;
    return;
  }
  selectedMonth = month.value;
  message('');
  refresh().catch(() => {});
});
refresh().catch(() => {});

const signOut = document.querySelector('#sign-out');
signOut.addEventListener('click', async () => {
  signOut.disabled = true;
  try {
    await api('logout', 'POST', {});
    location.replace('/login');
  } catch (error) {
    message(error.message, true);
    signOut.disabled = false;
  }
});
window.addEventListener('pageshow', event => {
  if (event.persisted) refresh().catch(() => {});
});
