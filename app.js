const STORAGE_KEY = 'responsive_todos_v1';

const form = document.querySelector('#todo-form');
const input = document.querySelector('#todo-input');
const list = document.querySelector('#todo-list');
const count = document.querySelector('#task-count');
const itemTemplate = document.querySelector('#todo-item-template');

let tasks = loadTasks();
render();

form.addEventListener('submit', (event) => {
  event.preventDefault();

  const text = input.value.trim();
  if (!text) {
    return;
  }

  tasks.unshift({
    id: crypto.randomUUID(),
    text,
    done: false,
  });

  persistAndRender();
  form.reset();
  input.focus();
});

list.addEventListener('click', (event) => {
  const item = event.target.closest('.todo-item');
  if (!item) {
    return;
  }

  const taskId = item.dataset.id;

  if (event.target.matches('.todo-item__delete')) {
    tasks = tasks.filter((task) => task.id !== taskId);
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

    return parsed.filter(
      (task) =>
        typeof task?.id === 'string' &&
        typeof task?.text === 'string' &&
        typeof task?.done === 'boolean',
    );
  } catch {
    return [];
  }
}

function persistAndRender() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  render();
}

function render() {
  list.innerHTML = '';

  tasks.forEach((task) => {
    const fragment = itemTemplate.content.cloneNode(true);
    const item = fragment.querySelector('.todo-item');
    const checkbox = fragment.querySelector('input[type="checkbox"]');
    const text = fragment.querySelector('.todo-item__text');

    item.dataset.id = task.id;
    checkbox.checked = task.done;
    text.textContent = task.text;

    item.classList.toggle('todo-item--done', task.done);
    list.append(fragment);
  });

  const remaining = tasks.filter((task) => !task.done).length;
  count.textContent = `${remaining} ${remaining === 1 ? 'task' : 'tasks'} remaining`;
}
