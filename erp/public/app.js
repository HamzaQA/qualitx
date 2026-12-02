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
const tableNames = ['overview', 'employees', 'expenses', 'income'];
const documentTypes = [['photo', 'Employee photo'], ['cnicFront', 'CNIC front'], ['cnicBack', 'CNIC back']];
let state;
let save;
let loading = 0;
let busy = false;

month.value = isoToday().slice(0, 7);
const currentView = () => tableNames.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'overview';
const entryDate = () => isoToday().startsWith(month.value) ? isoToday() : month.value + '-01';
const monthLabel = () => new Intl.DateTimeFormat('en-PK', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(month.value + '-01T00:00:00Z'));

async function api(path, method = 'GET', body) {
  const response = await fetch('/api/' + path, {
    method,
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  const data = await response.json();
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
  try {
    const result = await api('state?month=' + encodeURIComponent(month.value));
    if (request !== loading) return;
    state = result;
    document.querySelector('#mode').hidden = !state.demo;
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
  return `<article class="card metric"><h2>${title}</h2><strong>${pkr(used)}</strong><p>${detail}</p>
    ${limit ? `<progress max="${limit}" value="${Math.min(used, limit)}" aria-label="${title} used"></progress><div class="budget-line"><span>${pkr(limit)} budget</span><b class="${remaining < 0 ? 'over' : ''}">${pkr(Math.abs(remaining))} ${remaining < 0 ? 'over' : 'remaining'}</b></div>` : '<div class="budget-line">Monthly budget pending</div>'}</article>`;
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
function overview() {
  const active = state.employees.filter(e => e.status === 'Active' && e.joinDate.slice(0, 7) <= month.value);
  const salaries = active.reduce((total, employee) => total + employee.salary, 0);
  const expenses = sum(state.expenses);
  const income = sum(state.income);
  const payerTotals = totals(state.expenses, 'payer');
  return header('Overview', `Monthly finances for ${escape(monthLabel())} · All amounts in PKR`, button('budget', 'Edit monthly budgets', true)) +
    `<div class="metric-grid">
      ${budgetCard('Salary estimate', salaries, state.budget.salary, `${active.length} active ${active.length === 1 ? 'employee' : 'employees'} joined by month end`)}
      ${budgetCard('Office expenses', expenses, state.budget.office, `${state.expenses.length} recorded ${state.expenses.length === 1 ? 'expense' : 'expenses'}`)}
      <article class="card metric"><h2>Monthly income</h2><strong>${pkr(income)}</strong><p>Estimated balance after expenses and salaries</p><div class="budget-line"><b class="${income - expenses - salaries < 0 ? 'over' : ''}">${pkr(income - expenses - salaries)}</b></div></article>
    </div><div class="breakdown-grid">
      ${breakdown('Expenses by payer', state.payers.map(payer => [payer, payerTotals.get(payer) ?? 0]))}
      ${breakdown('Income by project or stakeholder', [...totals(state.income, 'name')])}
    </div><p class="footnote">Salary estimates use current employee status and full monthly salaries. They do not represent historical payroll payments.</p>`;
}
function table(columns, rows, empty) {
  return rows.length
    ? `<div class="card table-wrap" tabindex="0" role="region" aria-label="Records"><table><thead><tr>${columns.map(c => `<th scope="col">${c}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`
    : `<div class="card empty"><p>${empty}</p></div>`;
}
const actionsFor = (type, id) => `<div class="row-actions">${button(`${type}:edit:${id}`, 'Edit', true)}${button(`${type}:delete:${id}`, 'Delete', true)}</div>`;
function employees() {
  return header('Employees', `${state.employees.length} employee records · Active and inactive`, button('employees:new', 'Add employee')) +
    table(['Employee', 'Status', 'Monthly salary', 'Join date', 'Leave quota', 'Documents', 'Actions'],
      state.employees.map(e => `<tr><td><div class="person">${e.photo
        ? `<img src="/api/employees/${e.id}/photo" alt="" width="38" height="38" loading="lazy">`
        : `<span class="initials" aria-hidden="true">${escape(e.firstName[0] + e.lastName[0])}</span>`}<strong>${escape(e.firstName + ' ' + e.lastName)}</strong></div></td>
        <td><span class="status ${e.status.toLowerCase()}">${e.status}</span></td><td>${pkr(e.salary)}</td><td>${e.joinDate}</td><td>${e.leaveQuota} days</td>
        <td class="files">${documentTypes.slice(1).filter(([key]) => e[key]).map(([key, label]) => `<a href="/api/employees/${e.id}/${key}" target="_blank" rel="noopener">${label}</a>`).join('') || 'None'}</td>
        <td>${actionsFor('employees', e.id)}</td></tr>`), 'No employee records yet.');
}
function ledger(type) {
  const expense = type === 'expenses';
  const rows = state[type];
  const title = expense ? 'Expenses' : 'Income';
  const actions = expense ? button('expenses:new', 'Add expense')
    : button('project', 'Add project or stakeholder', true) + button('income:new', 'Add income');
  const summary = expense
    ? breakdown('By payer', state.payers.map(payer => [payer, totals(rows, 'payer').get(payer) ?? 0]))
    : breakdown('By project or stakeholder', [...totals(rows, 'name')]);
  return header(title, `${escape(monthLabel())} · ${pkr(sum(rows))} total`, actions) +
    `<div class="ledger">${table(expense
      ? ['Date', 'Expense type', 'Paid by', 'Description', 'Amount', 'Actions']
      : ['Date', 'Project or stakeholder', 'Description', 'Amount', 'Actions'],
      rows.map(row => `<tr><td>${row.date}</td><td><strong>${escape(expense ? row.category : row.name)}</strong></td>
        ${expense ? `<td>${escape(row.payer)}</td>` : ''}<td>${escape(row.description || '—')}</td><td>${pkr(row.amount)}</td><td>${actionsFor(type, row.id)}</td></tr>`),
      `No ${title.toLowerCase()} recorded for this month.`)}${summary}</div>`;
}
function render() {
  const current = currentView();
  for (const link of document.querySelectorAll('nav a')) {
    if (link.hash === '#' + current) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (!state) return;
  view.innerHTML = current === 'overview' ? overview() : current === 'employees' ? employees() : ledger(current);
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
  if (file.size > 5_000_000) throw new Error('Each image must be 5 MB or smaller.');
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
    </div><fieldset><legend>Employee images</legend><p class="muted">JPEG, PNG, or WebP · Up to 5 MB each</p>
    ${state.demo ? '<p class="muted">CNIC uploads are disabled in this demo.</p>' : ''}
    ${documentTypes.map(([key,label]) => `<div class="upload"><label>${label}<input type="file" name="${key}" accept="image/jpeg,image/png,image/webp"${state.demo && key !== 'photo' ? ' disabled' : ''}></label>
      ${e[key] ? `<label class="checkbox"><input type="checkbox" name="remove-${key}">Remove current image</label>` : ''}</div>`).join('')}</fieldset>`;
  openEditor(record ? 'Edit employee' : 'Add employee', markup, async data => {
    const payload = Object.fromEntries(['firstName','lastName','joinDate','status'].map(key => [key,data.get(key)]));
    payload.salary = Number(data.get('salary'));
    payload.leaveQuota = Number(data.get('leaveQuota'));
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
    ${input('date','Date',row?.date ?? entryDate(),'date')}
    ${input('amount','Amount (PKR)',row?.amount,'number','required min="1" step="1"')}
    ${expense
      ? select('category','Expense type',state.categories,row?.category) + select('payer','Paid by',state.payers,row?.payer)
      : select('project','Project or stakeholder',state.projects.map(p=>[p.id,p.name]),row?.project)}
    </div><label>Description (optional)<textarea name="description" rows="3" maxlength="1000">${escape(row?.description)}</textarea></label>`;
  openEditor((row ? 'Edit ' : 'Add ') + label, markup, async data => {
    const payload = Object.fromEntries(data);
    payload.amount = Number(payload.amount);
    if (!expense) payload.project = Number(payload.project);
    await api(row ? type + '/' + row.id : type, row ? 'PUT' : 'POST', payload);
    month.value = payload.date.slice(0, 7);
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
  if (type === 'budget') {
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
dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
window.addEventListener('hashchange', () => { message(''); render(); });
month.addEventListener('change', () => { if (month.validity.valid && month.value) { message(''); refresh().catch(() => {}); } });
refresh().catch(() => {});
