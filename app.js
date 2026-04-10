const STORAGE_KEY = 'responsive_todos_v1';
const PLAN_STORAGE_KEY = 'responsive_todos_plan_v1';
const EVENTS_STORAGE_KEY = 'responsive_todos_events_v1';
const STRIPE_PAYMENT_LINK = 'https://buy.stripe.com/test_6oE3coc4L9Mc4vKaEE';
const LICENSE_VERIFY_ENDPOINT = '/api/activate-license';

const form = document.querySelector('#todo-form');
const input = document.querySelector('#todo-input');
const reminderInput = document.querySelector('#todo-reminder');
const list = document.querySelector('#todo-list');
const count = document.querySelector('#task-count');
const itemTemplate = document.querySelector('#todo-item-template');
const planName = document.querySelector('#plan-name');
const planCopy = document.querySelector('#plan-copy');
const planMessage = document.querySelector('#plan-message');
const upgradeButton = document.querySelector('#upgrade-button');
const taskProgress = document.querySelector('#task-progress');
const emptyState = document.querySelector('#empty-state');
const paywall = document.querySelector('#paywall');
const paywallClose = document.querySelector('#paywall-close');
const checkoutLink = document.querySelector('#checkout-link');
const licenseEmailInput = document.querySelector('#license-email');
const licenseKeyInput = document.querySelector('#license-key');
const verifyLicenseButton = document.querySelector('#verify-license');
const exportJsonButton = document.querySelector('#export-json');
const importJsonButton = document.querySelector('#import-json');
const importFileInput = document.querySelector('#import-file');

let tasks = loadTasks();
let plan = loadPlan();
const scheduledReminders = new Set();

checkoutLink.href = STRIPE_PAYMENT_LINK;
render();
requestNotificationAccess();

form.addEventListener('submit', (event) => {
  event.preventDefault();

  const text = input.value.trim();
  if (!text) {
    return;
  }

  if (plan === 'free' && reminderInput.value) {
    planMessage.textContent = 'Smart reminders are a Pro feature. Upgrade to never miss a deadline and help keep this app independent.';
    trackEvent('reminder_locked_clicked');
    openPaywall();
    return;
  }

  tasks.unshift({
    id: crypto.randomUUID(),
    text,
    done: false,
    remindAt: plan === 'pro' && reminderInput.value ? reminderInput.value : null,
    reminded: false,
  });

  planMessage.textContent = '';
  persistAndRender();
  form.reset();
  input.focus();
});

upgradeButton.addEventListener('click', () => {
  if (plan === 'pro') {
    planMessage.textContent = 'You are already on Pro. Thanks for supporting the app!';
    return;
  }

  trackEvent('upgrade_clicked');
  openPaywall();
});

paywallClose.addEventListener('click', closePaywall);

paywall.addEventListener('click', (event) => {
  if (event.target === paywall) {
    closePaywall();
  }
});

checkoutLink.addEventListener('click', () => {
  trackEvent('checkout_opened');
  planMessage.textContent = 'Checkout opened in a new tab. After purchase, verify your license key to activate this device.';
});

verifyLicenseButton.addEventListener('click', async () => {
  const email = licenseEmailInput.value.trim();
  const licenseKey = licenseKeyInput.value.trim();

  if (!email || !licenseKey) {
    planMessage.textContent = 'Enter your billing email and license key to verify Pro.';
    return;
  }

  trackEvent('license_verify_clicked');

  try {
    const response = await fetch(LICENSE_VERIFY_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, licenseKey, deviceId: getOrCreateDeviceId() }),
    });

    if (!response.ok) {
      throw new Error('verification failed');
    }

    const data = await response.json();
    if (!data?.ok) {
      throw new Error('invalid key');
    }

    activatePro();
    closePaywall();
    licenseEmailInput.value = '';
    licenseKeyInput.value = '';
    trackEvent('license_verify_success');
  } catch {
    planMessage.textContent = 'License verification failed. Please check details or contact support.';
    trackEvent('license_verify_failed');
  }
});

exportJsonButton.addEventListener('click', () => {
  if (plan !== 'pro') {
    planMessage.textContent = 'Data portability tools are part of Pro. Unlock to export your workspace.';
    openPaywall();
    trackEvent('export_locked_clicked');
    return;
  }

  const blob = new Blob([JSON.stringify(tasks, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `tasks-export-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
  trackEvent('export_success');
});

importJsonButton.addEventListener('click', () => {
  if (plan !== 'pro') {
    planMessage.textContent = 'Import is a Pro feature. Upgrade to move your data between devices.';
    openPaywall();
    trackEvent('import_locked_clicked');
    return;
  }

  importFileInput.click();
});

importFileInput.addEventListener('change', async (event) => {
  const [file] = event.target.files || [];
  if (!file) {
    return;
  }

  try {
    const content = await file.text();
    const parsed = JSON.parse(content);
    if (!Array.isArray(parsed)) {
      throw new Error('invalid format');
    }

    tasks = parsed
      .filter((task) => typeof task?.id === 'string' && typeof task?.text === 'string' && typeof task?.done === 'boolean')
      .map((task) => ({
        ...task,
        remindAt: typeof task.remindAt === 'string' ? task.remindAt : null,
        reminded: Boolean(task.reminded),
      }));

    planMessage.textContent = 'Import complete.';
    trackEvent('import_success');
    persistAndRender();
  } catch {
    planMessage.textContent = 'Could not import file. Please use a valid JSON export.';
  } finally {
    importFileInput.value = '';
  }
});

list.addEventListener('click', (event) => {
  const item = event.target.closest('.todo-item');
  if (!item) {
    return;
  }

  const taskId = item.dataset.id;

  if (event.target.matches('.todo-item__delete')) {
    tasks = tasks.filter((task) => task.id !== taskId);
    scheduledReminders.delete(taskId);
    persistAndRender();
  }
});

list.addEventListener('change', (event) => {
  if (!event.target.matches('input[type="checkbox"]')) {
    return;
  }

  const item = event.target.closest('.todo-item');
  if (!item) {
    return;
  }

  const taskId = item.dataset.id;
  tasks = tasks.map((task) =>
    task.id === taskId
      ? {
          ...task,
          done: event.target.checked,
        }
      : task,
  );

  persistAndRender();
});

function loadTasks() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed
      .filter(
        (task) =>
          typeof task?.id === 'string' &&
          typeof task?.text === 'string' &&
          typeof task?.done === 'boolean',
      )
      .map((task) => ({
        ...task,
        remindAt: typeof task.remindAt === 'string' ? task.remindAt : null,
        reminded: Boolean(task.reminded),
      }));
  } catch {
    return [];
  }
}

function loadPlan() {
  const stored = localStorage.getItem(PLAN_STORAGE_KEY);
  return stored === 'pro' ? 'pro' : 'free';
}

function trackEvent(name) {
  const events = JSON.parse(localStorage.getItem(EVENTS_STORAGE_KEY) || '[]');
  events.push({ name, at: new Date().toISOString() });
  localStorage.setItem(EVENTS_STORAGE_KEY, JSON.stringify(events));
}

function requestNotificationAccess() {
  if (!('Notification' in window)) {
    return;
  }

  if (Notification.permission === 'default') {
    Notification.requestPermission();
  }
}


function getOrCreateDeviceId() {
  const key = 'responsive_todos_device_id_v1';
  const existing = localStorage.getItem(key);
  if (existing) {
    return existing;
  }

  const created = crypto.randomUUID();
  localStorage.setItem(key, created);
  return created;
}

function activatePro() {
  if (plan === 'pro') {
    return;
  }

  plan = 'pro';
  localStorage.setItem(PLAN_STORAGE_KEY, plan);
  planMessage.textContent = 'Pro activated on this device. Smart reminders and data tools are now enabled.';
  trackEvent('upgrade_success');
  render();
}

function openPaywall() {
  paywall.hidden = false;
  paywall.setAttribute('aria-hidden', 'false');
  trackEvent('paywall_viewed');
}

function closePaywall() {
  paywall.hidden = true;
  paywall.setAttribute('aria-hidden', 'true');
}

function persistAndRender() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  render();
}

function scheduleReminder(task) {
  if (plan !== 'pro' || !task.remindAt || task.reminded || scheduledReminders.has(task.id)) {
    return;
  }

  const remindAt = new Date(task.remindAt).getTime();
  const delay = remindAt - Date.now();

  if (Number.isNaN(remindAt) || delay <= 0) {
    return;
  }

  scheduledReminders.add(task.id);

  setTimeout(() => {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification('Task reminder', { body: task.text });
    }

    tasks = tasks.map((entry) =>
      entry.id === task.id
        ? {
            ...entry,
            reminded: true,
          }
        : entry,
    );

    persistAndRender();
  }, delay);
}

function renderPlan() {
  reminderInput.disabled = plan === 'free';

  if (plan === 'pro') {
    planName.textContent = 'Pro';
    planCopy.textContent = 'Unlimited tasks and smart reminders are enabled.';
    upgradeButton.textContent = 'Pro Enabled';
    upgradeButton.disabled = true;
    reminderInput.title = 'Schedule reminder';
    return;
  }

  planName.textContent = 'Free';
  planCopy.textContent = 'Free includes unlimited tasks. Upgrade for smart reminders and premium features.';
  upgradeButton.textContent = 'View Pro Plan';
  upgradeButton.disabled = false;
  reminderInput.value = '';
  reminderInput.title = 'Upgrade to Pro to enable reminders';
}

function formatReminder(remindAt) {
  if (!remindAt) {
    return '';
  }

  const date = new Date(remindAt);
  if (Number.isNaN(date.getTime())) {
    return '';
  }

  return `Reminder: ${date.toLocaleString()}`;
}

function render() {
  list.innerHTML = '';

  tasks.forEach((task) => {
    const fragment = itemTemplate.content.cloneNode(true);
    const item = fragment.querySelector('.todo-item');
    const checkbox = fragment.querySelector('input[type="checkbox"]');
    const text = fragment.querySelector('.todo-item__text');
    const meta = fragment.querySelector('.todo-item__meta');

    item.dataset.id = task.id;
    checkbox.checked = task.done;
    text.textContent = task.text;
    meta.textContent = formatReminder(task.remindAt);

    item.classList.toggle('todo-item--done', task.done);
    list.append(fragment);

    scheduleReminder(task);
  });

  const remaining = tasks.filter((task) => !task.done).length;
  const completed = tasks.length - remaining;
  const progressPercent = tasks.length ? Math.round((completed / tasks.length) * 100) : 0;

  count.textContent = `${remaining} ${remaining === 1 ? 'task' : 'tasks'} remaining`;
  taskProgress.textContent = `${progressPercent}% done`;
  emptyState.hidden = tasks.length > 0;
  renderPlan();
}
