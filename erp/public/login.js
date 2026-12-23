const form = document.querySelector('#login-form');
const submit = form.querySelector('button');
const errorMessage = document.querySelector('#login-error');

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (submit.disabled) return;
  const credentials = Object.fromEntries(new FormData(form));
  submit.disabled = true;
  errorMessage.hidden = true;
  try {
    const response = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Unable to sign in.');
    location.replace('/' + location.hash);
  } catch (error) {
    errorMessage.textContent = error.message;
    errorMessage.hidden = false;
    submit.disabled = false;
  }
});
