const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const scriptCode = fs.readFileSync(path.join(__dirname, '..', 'script.js'), 'utf8');

function createMockElement(tagName = 'div') {
    const listeners = {};
    const children = [];
    const classes = new Set();
    const el = {
        tagName: tagName.toUpperCase(),
        children,
        style: {},
        dataset: {},
        attributes: {},
        value: '',
        draggable: false,
        _textContent: '',
        _innerHTML: '',
        classList: {
            add: (...c) => c.forEach(x => classes.add(x)),
            remove: (...c) => c.forEach(x => classes.delete(x)),
            contains: (c) => classes.has(c)
        },
        set className(val) {
            classes.clear();
            String(val).split(/\s+/).filter(Boolean).forEach(c => classes.add(c));
        },
        get className() {
            return [...classes].join(' ');
        },
        set textContent(val) {
            this._textContent = String(val);
        },
        get textContent() {
            if (this._textContent) return this._textContent;
            return children.map(c => typeof c === 'string' ? c : c.textContent).join('');
        },
        set innerHTML(val) {
            this._innerHTML = String(val);
            if (val === '') children.length = 0;
        },
        get innerHTML() {
            return this._innerHTML;
        },
        setAttribute(k, v) { this.attributes[k] = String(v); },
        getAttribute(k) { return this.attributes[k]; },
        appendChild(child) { children.push(child); return child; },
        append(...items) {
            items.forEach(item => {
                if (typeof item === 'string') {
                    children.push({ tagName: '#text', textContent: item, children: [] });
                } else {
                    children.push(item);
                }
            });
        },
        replaceChildren(...items) {
            children.length = 0;
            this.append(...items);
        },
        remove() {},
        addEventListener(type, fn) {
            if (!listeners[type]) listeners[type] = [];
            listeners[type].push(fn);
        },
        getListeners(type) {
            return listeners[type] || [];
        },
        dispatchEvent(type, eventObj = {}) {
            (listeners[type] || []).forEach(fn => fn.call(el, eventObj));
        },
        querySelectorAll(selector) {
            if (selector === '.task-item') {
                return children.filter(c => c.classList && c.classList.contains('task-item'));
            }
            if (selector === '.task-item:not(.dragging)') {
                return children.filter(c => c.classList && c.classList.contains('task-item') && !c.classList.contains('dragging'));
            }
            return [];
        },
        querySelector(selector) {
            if (selector === '.dragging') {
                return children.find(c => c.classList && c.classList.contains('dragging')) || null;
            }
            return null;
        },
        insertBefore(node, ref) {
            const idx = children.indexOf(node);
            if (idx !== -1) children.splice(idx, 1);
            if (!ref) {
                children.push(node);
            } else {
                const refIdx = children.indexOf(ref);
                if (refIdx === -1) children.push(node);
                else children.splice(refIdx, 0, node);
            }
        },
        getContext() {
            return {
                clearRect() {}, fillRect() {}, beginPath() {}, lineTo() {}, fill() {},
                arc() {}, fillText() {}, save() {}, translate() {}, ellipse() {},
                rotate() {}, restore() {}
            };
        },
        getBoundingClientRect() { return { top: 0, left: 0 }; }
    };
    return el;
}

function createEnv(options = {}) {
    const store = new Map(Object.entries(options.initialStorage || {}));
    const elements = new Map();
    const ids = [
        'task-input', 'priority-select', 'due-date-input', 'add-task-btn',
        'todo-list', 'search-input', 'empty-state', 'progress-fill',
        'progress-text', 'pending-count', 'clear-completed-btn', 'toast-container',
        'treasure-modal', 'close-modal-btn', 'treasure-icon-btn', 'treasure-intro',
        'treasure-game-container', 'play-game-btn', 'restart-game-btn', 'gameCanvas',
        'game-timer-val', 'game-score-val', 'game-over-box', 'game-rank-title',
        'game-final-score', 'reward-section', 'reward-title', 'reward-desc', 'reward-link',
        'confirm-modal', 'confirm-close-btn', 'confirm-modal-title', 'confirm-modal-message',
        'confirm-task-preview', 'confirm-cancel-btn', 'confirm-accept-btn'
    ];
    ids.forEach(id => elements.set(id, createMockElement(id === 'gameCanvas' ? 'canvas' : 'div')));
    elements.get('priority-select').value = 'medium';

    const filterBtns = ['all', 'pending', 'completed'].map(f => {
        const b = createMockElement('button');
        b.dataset.filter = f;
        if (f === 'all') b.classList.add('active');
        return b;
    });

    const docListeners = {};
    const document = {
        getElementById: (id) => elements.get(id) || createMockElement(),
        querySelectorAll: (sel) => sel === '.filter-btn' ? filterBtns : [],
        createElement: (tag) => createMockElement(tag),
        addEventListener: (type, fn) => {
            if (!docListeners[type]) docListeners[type] = [];
            docListeners[type].push(fn);
        }
    };

    const localStorage = {
        getItem(k) {
            if (options.throwOnGet) throw new DOMException('Denied', 'SecurityError');
            return store.has(k) ? store.get(k) : null;
        },
        setItem(k, v) {
            if (options.throwQuotaOnSet && k === 'tasks_nakama_v2') {
                const err = new Error('Quota exceeded');
                err.name = 'QuotaExceededError';
                throw err;
            }
            store.set(k, String(v));
        }
    };

    const context = {
        document,
        window: { addEventListener() {} },
        localStorage,
        crypto: options.noCrypto ? undefined : globalThis.crypto,
        setTimeout: () => 1,
        setInterval: () => 1,
        clearInterval: () => {},
        requestAnimationFrame: () => 1,
        cancelAnimationFrame: () => {},
        console
    };

    vm.createContext(context);
    vm.runInContext(scriptCode, context);
    (docListeners['DOMContentLoaded'] || []).forEach(fn => fn());

    return { context, elements, store, filterBtns };
}

// 1. Test adding tasks, trimming, validation, priority, and reload
{
    const { context, elements, store } = createEnv();
    const taskInput = elements.get('task-input');
    const prioritySelect = elements.get('priority-select');
    const dueDateInput = elements.get('due-date-input');

    // Empty task rejected
    taskInput.value = '   ';
    context.addTask();
    assert.strictEqual(context.getTasks().length, 0);

    // >200 chars rejected
    taskInput.value = 'a'.repeat(201);
    context.addTask();
    assert.strictEqual(context.getTasks().length, 0);

    // Invalid priority falls back to medium
    taskInput.value = '  Cari Road Poneglyph  ';
    prioritySelect.value = 'invalid_priority';
    dueDateInput.value = '2026-12-01';
    context.addTask();

    let tasks = context.getTasks();
    assert.strictEqual(tasks.length, 1);
    assert.strictEqual(tasks[0].text, 'Cari Road Poneglyph');
    assert.strictEqual(tasks[0].priority, 'medium');
    assert.strictEqual(tasks[0].dueDate, '2026-12-01');
    assert.strictEqual(taskInput.value, '');

    // Add more tasks
    taskInput.value = 'Perbaiki Thousand Sunny';
    prioritySelect.value = 'high';
    context.addTask();

    taskInput.value = 'Beli daging untuk Luffy';
    prioritySelect.value = 'low';
    context.addTask();

    tasks = context.getTasks();
    assert.strictEqual(tasks.length, 3);

    // Simulate reload with same storage
    const reloaded = createEnv({ initialStorage: Object.fromEntries(store) });
    assert.strictEqual(reloaded.context.getTasks().length, 3);
    assert.strictEqual(reloaded.elements.get('todo-list').children.length, 3);
}

// 2. Test fallback ID generation without crypto.randomUUID
{
    const { context, elements } = createEnv({ noCrypto: true });
    elements.get('task-input').value = 'Misi tanpa crypto';
    context.addTask();
    const tasks = context.getTasks();
    assert.strictEqual(tasks.length, 1);
    assert.ok(tasks[0].id.startsWith('task-'));
}

// 3. Test toggle, delete, clearCompleted, search & filter
{
    const { context, elements, filterBtns } = createEnv();
    const taskInput = elements.get('task-input');
    taskInput.value = 'Misi 1'; context.addTask();
    taskInput.value = 'Misi 2'; context.addTask();
    taskInput.value = 'Misi 3'; context.addTask();

    let tasks = context.getTasks();
    const id2 = tasks[1].id;
    context.toggleTask(id2);
    tasks = context.getTasks();
    assert.strictEqual(tasks.find(t => t.id === id2).completed, true);
    assert.strictEqual(tasks.filter(t => !t.completed).length, 2);

    // Filter completed
    filterBtns[2].dispatchEvent('click');
    assert.strictEqual(elements.get('todo-list').children.length, 1);

    // Clear completed preserves pending (confirm dialog in TASK 06)
    elements.get('clear-completed-btn').dispatchEvent('click');
    elements.get('confirm-accept-btn').dispatchEvent('click');
    tasks = context.getTasks();
    assert.strictEqual(tasks.length, 2);
    assert.ok(tasks.every(t => !t.completed));

    // Delete one task
    context.deleteTask(tasks[0].id);
    assert.strictEqual(context.getTasks().length, 1);
}

// 4. Test Drag-and-Drop listener deduplication & preserving hidden tasks when filtered
{
    const { context, elements, filterBtns } = createEnv();
    const todoList = elements.get('todo-list');

    // Call initDragAndDrop multiple times
    context.initDragAndDrop();
    context.initDragAndDrop();
    assert.strictEqual(todoList.getListeners('dragover').length, 1);

    // Add 4 tasks: A, B, C, D (unshift order -> D, C, B, A)
    const taskInput = elements.get('task-input');
    ['Task A', 'Task B', 'Task C', 'Task D'].forEach(name => {
        taskInput.value = name;
        context.addTask();
    });

    let tasks = context.getTasks();
    // Mark Task D (index 0) and Task B (index 2) as completed
    context.toggleTask(tasks[0].id);
    context.toggleTask(tasks[2].id);

    // Filter to 'pending' (only Task C and Task A are visible)
    filterBtns[1].dispatchEvent('click');
    assert.strictEqual(todoList.children.length, 2);
    const firstVisible = todoList.children[0];
    const secondVisible = todoList.children[1];
    assert.strictEqual(firstVisible.dataset.id, tasks[1].id); // Task C
    assert.strictEqual(secondVisible.dataset.id, tasks[3].id); // Task A

    // Simulate dragging Task A before Task C
    todoList.insertBefore(secondVisible, firstVisible);
    context.saveNewOrder();

    const afterOrder = context.getTasks();
    assert.strictEqual(afterOrder.length, 4, 'Hidden completed tasks must be preserved');
    assert.deepStrictEqual(
        Array.from(afterOrder.map(t => t.text)),
        ['Task D', 'Task A', 'Task B', 'Task C']
    );
}

// 5. Test corrupted JSON backup & partial valid item preservation
{
    const env1 = createEnv({ initialStorage: { tasks_nakama_v2: '{bad json' } });
    assert.deepStrictEqual(Array.from(env1.context.getTasks()), []);
    assert.strictEqual(env1.store.get('tasks_nakama_v2_recovery'), '{bad json');

    const mixed = JSON.stringify([
        { id: '1', text: 'Valid 1', priority: 'high', dueDate: '', completed: false },
        { id: '', text: 'Invalid no id' },
        null,
        { id: '2', text: 'Valid 2', priority: 'unknown', completed: 1 }
    ]);
    const env2 = createEnv({ initialStorage: { tasks_nakama_v2: mixed } });
    const recovered = env2.context.getTasks();
    assert.strictEqual(recovered.length, 2);
    assert.strictEqual(recovered[0].text, 'Valid 1');
    assert.strictEqual(recovered[1].priority, 'medium');
    assert.strictEqual(recovered[1].completed, true);
    assert.strictEqual(env2.store.get('tasks_nakama_v2_recovery'), mixed);
}

// 6. Test QuotaExceededError does not clear taskInput
{
    const { context, elements } = createEnv({ throwQuotaOnSet: true });
    const taskInput = elements.get('task-input');
    taskInput.value = 'Jangan sampai hilang';
    context.addTask();
    assert.strictEqual(taskInput.value, 'Jangan sampai hilang');
    assert.ok(elements.get('toast-container').children.length >= 1);
}

// 7. Test SecurityError on getItem
{
    const { context, elements } = createEnv({ throwOnGet: true });
    assert.deepStrictEqual(Array.from(context.getTasks()), []);
    assert.ok(elements.get('toast-container').children.length >= 1);
}

// 8. Test showToast XSS safety
{
    const { context, elements } = createEnv();
    const payload = '<img src=x onerror=alert(1)><script>alert(2)</script>';
    context.showToast(payload);
    const toast = elements.get('toast-container').children.at(-1);
    assert.strictEqual(toast.innerHTML, '');
    const span = toast.children.find(c => c.tagName === 'SPAN');
    assert.strictEqual(span.textContent, payload);
}

console.log('ALL_TASK_01_TESTS_PASSED');
