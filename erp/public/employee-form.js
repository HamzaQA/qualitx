const token = location.hash.slice(1);
const form = document.querySelector('#intake-form');
const status = document.querySelector('#intake-status');
const errorMessage = document.querySelector('#login-error');
const button = form.querySelector('button');
let fileLimit;

async function post(path, body) {
  const response = await fetch('/api/employee-intake' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Employee-Invitation': token },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Unable to submit your details.');
  return data;
}

function readImage(file) {
  if (file.size > fileLimit) throw new Error(`Each image must be ${fileLimit / 1_000_000} MB or smaller.`);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Unable to read the image. Try selecting it again.'));
    reader.readAsDataURL(file);
  });
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (button.disabled) return;
  button.disabled = true;
  errorMessage.hidden = true;
  const data = new FormData(form);
  try {
    const body = { firstName: data.get('firstName'), lastName: data.get('lastName') };
    if (data.has('joinDate')) body.joinDate = data.get('joinDate');
    for (const kind of ['photo', 'cnicFront', 'cnicBack']) {
      const file = data.get(kind);
      if (file?.size) body[kind] = await readImage(file);
    }
    await post('', body);
    form.reset();
    form.hidden = true;
    history.replaceState(null, '', location.pathname);
    status.textContent = 'Your employee details were submitted.';
  } catch (error) {
    errorMessage.textContent = error.message;
    errorMessage.hidden = false;
  } finally {
    button.disabled = false;
  }
});

if (/^[a-f0-9]{64}$/.test(token)) {
  try {
    const settings = await post('/check', {});
    fileLimit = settings.fileLimit;
    const joinDate = document.querySelector('#join-date-field');
    const dateInput = joinDate.querySelector('input');
    joinDate.hidden = !settings.shared;
    dateInput.disabled = !settings.shared;
    dateInput.required = settings.shared;
    const identityImages = document.querySelector('#identity-images');
    identityImages.hidden = settings.demo;
    for (const input of identityImages.querySelectorAll('input')) input.disabled = settings.demo;
    document.querySelector('#image-hint').textContent = `JPEG, PNG, or WebP. Up to ${fileLimit / 1_000_000} MB each.`;
    status.textContent = settings.demo ? 'Demo form. Use sample details.' : 'Enter your name as it should appear in your employee record.';
    form.hidden = false;
  } catch (error) {
    status.textContent = error.message;
  }
} else {
  status.textContent = 'Open the full employee form link provided by your administrator.';
}
