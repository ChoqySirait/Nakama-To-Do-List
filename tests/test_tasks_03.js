const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const scriptCode = fs.readFileSync(path.join(__dirname, '..', 'script.js'), 'utf8');

function createMockElement(tagName = 'div') {
    const listeners = {};
    const children = [];
    const classes = new Set();
    let focusedEl = null;

    const el = {
        tagName: tagName.toUpperCase(),
        children,
        style: {},
        dataset: {},
        attributes: {},
        value: '',
        type: '',
        draggable: false,
        noValidate: false,
        maxLength: 524288,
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
        focus() { el._focused = true; },
        setSelectionRange() {},
        addEventListener(type, fn) {
            if (!listeners[type]) listeners[type] = [];
            listeners[type].push(fn);
        },
        getListeners(type) {
            return listeners[type] || [];
        },
        dispatchEvent(type, eventObj = {}) {
            const evt = { preventDefault() {}, target: el, ...eventObj };
            (listeners[type] || []).forEach(fn => fn.call(el, evt));
        },
        _walk(pred, acc = []) {
            for (const c of children) {
                if (pred(c)) acc.push(c);
                if (c && typeof c._walk === 'function') c._walk(pred, acc);
            }
            return acc;
        },
        querySelectorAll(selector) {
            if (selector === '.task-item') {
                return children.filter(c => c.classList && c.classList.contains('task-item'));
            }
            if (selector === '.task-item:not(.dragging)') {
                return children.filter(c => c.classList && c.classList.contains('task-item') && !c.classList.contains('dragging'));
            }
            if (selector.startsWith('.')) {
                const cls = selector.slice(1);
                return this._walk(c => c.classList && c.classList.contains(cls));
            }
            return [];
        },
        querySelector(selector) {
            if (selector.startsWith('.')) {
                const cls = selector.slice(1);
                return this._walk(c => c.classList && c.classList.contains(cls))[0] || null;
            }
            return null;
        },
        insertBefore(node, ref) {
            const idx = children.indexOf(node);
            if (idx !== -1) children.splice(idx, 1);
            if (!ref) children.push(node);
            else {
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
    let failWrites = Boolean(options.failWrites);
    const elements = new Map();
    const ids = [
        'task-input', 'priority-select', 'due-date-input', 'add-task-btn',
        'todo-list', 'search-input', 'empty-state', 'progress-fill',
        'progress-text', 'pending-count', 'clear-completed-btn', 'toast-container',
        'treasure-modal', 'close-modal-btn', 'treasure-icon-btn', 'treasure-intro',
        'treasure-game-container', 'play-game-btn', 'restart-game-btn', 'gameCanvas',
        'game-timer-val', 'game-score-val', 'game-over-box', 'game-rank-title',
        'game-final-score', 'reward-section', 'reward-title', 'reward-desc', 'reward-link'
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
            return store.has(k) ? store.get(k) : null;
        },
        setItem(k, v) {
            if (failWrites && k === 'tasks_nakama_v2') {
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
        crypto: globalThis.crypto,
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

    return {
        context,
        elements,
        store,
        filterBtns,
        setFailWrites(val) { failWrites = val; }
    };
}

// Functional, Integrity, Validation & Interaction tests for TASK 03
{
    const env = createEnv();
    const { context, elements, filterBtns, store } = env;
    const taskInput = elements.get('task-input');
    const prioritySelect = elements.get('priority-select');
    const dueDateInput = elements.get('due-date-input');
    const todoList = elements.get('todo-list');
    const searchInput = elements.get('search-input');

    // 1. Create tasks
    taskInput.value = 'Misi Pertama';
    prioritySelect.value = 'low';
    dueDateInput.value = '2026-12-01';
    context.addTask();

    taskInput.value = 'Misi Kedua';
    prioritySelect.value = 'medium';
    dueDateInput.value = '2026-12-05';
    context.addTask();

    let tasks = context.getTasks();
    assert.strictEqual(tasks.length, 2);
    const firstId = tasks[0].id; // Misi Kedua
    const secondId = tasks[1].id; // Misi Pertama

    // 2-5, 11-14, 23-25: Open editor, check initial values, focus, draggable disabled, edit all 3 fields, save
    const firstCard = todoList.children[0];
    const editBtn = firstCard.querySelector('.edit-btn');
    assert.ok(editBtn, 'Edit button must exist on task card');
    editBtn.dispatchEvent('click');

    const editingCard = todoList.children[0];
    assert.strictEqual(editingCard.draggable, false, 'Draggable must be disabled during edit');
    assert.ok(editingCard.classList.contains('editing'));

    const editInput = editingCard.querySelector('.task-edit-input');
    const editSelect = editingCard.querySelector('.task-edit-select');
    const editDate = editingCard.querySelector('.task-edit-date');
    const editForm = editingCard.querySelector('.task-edit-form');
    const cancelBtn = editingCard.querySelector('.task-edit-cancel');

    assert.strictEqual(editInput._focused, true, 'Input must auto-focus on edit open');
    assert.strictEqual(editInput.value, 'Misi Kedua');
    assert.strictEqual(editSelect.value, 'medium');
    assert.strictEqual(editDate.value, '2026-12-05');

    // Trying to open second task's editor while first is open must be blocked and preserve draft
    editInput.value = 'Draft Belum Disimpan';
    editInput.dispatchEvent('input');
    const secondCard = todoList.children[1];
    secondCard.querySelector('.edit-btn').dispatchEvent('click');
    assert.strictEqual(todoList.children[1].classList.contains('editing'), false, 'Only one task can be edited at a time');
    assert.strictEqual(todoList.children[0].querySelector('.task-edit-input').value, 'Draft Belum Disimpan');

    // Edit text, priority, and date, then submit
    editInput.value = '  Misi Kedua Diperbarui  ';
    editInput.dispatchEvent('input');
    editSelect.value = 'high';
    editSelect.dispatchEvent('change');
    editDate.value = '2026-12-20';
    editDate.dispatchEvent('input');
    editForm.dispatchEvent('submit');

    tasks = context.getTasks();
    assert.strictEqual(tasks.length, 2, 'No duplicate tasks created');
    assert.strictEqual(tasks[0].id, firstId, 'ID must not change');
    assert.strictEqual(tasks[0].text, 'Misi Kedua Diperbarui');
    assert.strictEqual(tasks[0].priority, 'high');
    assert.strictEqual(tasks[0].dueDate, '2026-12-20');
    assert.strictEqual(tasks[0].completed, false);
    assert.strictEqual(tasks[1].id, secondId);
    assert.strictEqual(tasks[1].text, 'Misi Pertama', 'Other tasks must remain untouched');
    assert.strictEqual(todoList.children[0].draggable, true, 'Draggable restored after save');

    // 6, 27, 28: Cancel via button and Escape preserves original data
    todoList.children[0].querySelector('.edit-btn').dispatchEvent('click');
    const ei2 = todoList.children[0].querySelector('.task-edit-input');
    ei2.value = 'Perubahan Dibatalkan';
    ei2.dispatchEvent('input');
    todoList.children[0].querySelector('.task-edit-cancel').dispatchEvent('click');
    assert.strictEqual(context.getTasks()[0].text, 'Misi Kedua Diperbarui');

    todoList.children[0].querySelector('.edit-btn').dispatchEvent('click');
    const ei3 = todoList.children[0].querySelector('.task-edit-input');
    ei3.value = 'Batal via Escape';
    ei3.dispatchEvent('input');
    todoList.children[0].querySelector('.task-edit-form').dispatchEvent('keydown', { key: 'Escape' });
    assert.strictEqual(context.getTasks()[0].text, 'Misi Kedua Diperbarui');

    // 7, 10: Edit completed task preserves completed status
    context.toggleTask(secondId);
    filterBtns[2].dispatchEvent('click'); // Selesai
    assert.strictEqual(todoList.children.length, 1);
    todoList.children[0].querySelector('.edit-btn').dispatchEvent('click');
    const eiComp = todoList.children[0].querySelector('.task-edit-input');
    eiComp.value = 'Misi Pertama Selesai';
    eiComp.dispatchEvent('input');
    todoList.children[0].querySelector('.task-edit-form').dispatchEvent('submit');

    const afterCompEdit = context.getTasks().find(t => t.id === secondId);
    assert.strictEqual(afterCompEdit.text, 'Misi Pertama Selesai');
    assert.strictEqual(afterCompEdit.completed, true, 'Completed status must be preserved');

    // 17-21: Validation tests (empty, whitespace, >200 chars, invalid priority, invalid date, empty date allowed)
    filterBtns[0].dispatchEvent('click'); // Semua
    todoList.children[0].querySelector('.edit-btn').dispatchEvent('click');

    // Empty
    let form = todoList.children[0].querySelector('.task-edit-form');
    let inp = todoList.children[0].querySelector('.task-edit-input');
    inp.value = '   ';
    inp.dispatchEvent('input');
    form.dispatchEvent('submit');
    assert.ok(todoList.children[0].classList.contains('editing'), 'Editor stays open on whitespace');
    assert.ok(todoList.children[0].querySelector('.task-edit-error'));

    // >200 chars
    inp = todoList.children[0].querySelector('.task-edit-input');
    inp.value = 'x'.repeat(201);
    inp.dispatchEvent('input');
    todoList.children[0].querySelector('.task-edit-form').dispatchEvent('submit');
    assert.ok(todoList.children[0].classList.contains('editing'));
    assert.strictEqual(todoList.children[0].querySelector('.task-edit-input').value.length, 201, 'Draft preserved on validation failure');

    // Invalid priority
    inp = todoList.children[0].querySelector('.task-edit-input');
    inp.value = 'Valid Text';
    inp.dispatchEvent('input');
    const sel = todoList.children[0].querySelector('.task-edit-select');
    sel.value = 'yonko_invalid';
    sel.dispatchEvent('change');
    todoList.children[0].querySelector('.task-edit-form').dispatchEvent('submit');
    assert.ok(todoList.children[0].classList.contains('editing'), 'Editor stays open on invalid priority');

    // Invalid calendar date (e.g. Feb 30)
    sel.value = 'medium';
    sel.dispatchEvent('change');
    const dt = todoList.children[0].querySelector('.task-edit-date');
    dt.value = '2026-02-30';
    dt.dispatchEvent('input');
    todoList.children[0].querySelector('.task-edit-form').dispatchEvent('submit');
    assert.ok(todoList.children[0].classList.contains('editing'), 'Editor stays open on invalid date');

    // Empty date allowed
    dt.value = '';
    dt.dispatchEvent('input');
    todoList.children[0].querySelector('.task-edit-form').dispatchEvent('submit');
    assert.strictEqual(todoList.children[0].classList.contains('editing'), false);
    assert.strictEqual(context.getTasks()[0].dueDate, '');

    // 22: Draft preserved when filter or search hides the edited task
    todoList.children[0].querySelector('.edit-btn').dispatchEvent('click');
    todoList.children[0].querySelector('.task-edit-input').value = 'Draft Tetap Ada Saat Filter';
    todoList.children[0].querySelector('.task-edit-input').dispatchEvent('input');

    // Switch to 'completed' filter (hides pending task)
    filterBtns[2].dispatchEvent('click');
    // Search something else
    searchInput.value = 'tidak-ada';
    searchInput.dispatchEvent('input');
    // Return to 'all' and clear search
    searchInput.value = '';
    searchInput.dispatchEvent('input');
    filterBtns[0].dispatchEvent('click');

    assert.ok(todoList.children[0].classList.contains('editing'), 'Edit mode restored when task becomes visible again');
    assert.strictEqual(todoList.children[0].querySelector('.task-edit-input').value, 'Draft Tetap Ada Saat Filter');

    // 16: Storage failure keeps editor open & draft intact
    env.setFailWrites(true);
    todoList.children[0].querySelector('.task-edit-form').dispatchEvent('submit');
    assert.ok(todoList.children[0].classList.contains('editing'), 'Editor stays open on save failure');
    assert.strictEqual(todoList.children[0].querySelector('.task-edit-input').value, 'Draft Tetap Ada Saat Filter');
    assert.ok(todoList.children[0].querySelector('.task-edit-error'));

    // Re-enable writes, save, and simulate reload
    env.setFailWrites(false);
    todoList.children[0].querySelector('.task-edit-form').dispatchEvent('submit');
    const reloaded = createEnv({ initialStorage: Object.fromEntries(store) });
    assert.strictEqual(reloaded.context.getTasks()[0].text, 'Draft Tetap Ada Saat Filter');
}

console.log('ALL_TASK_03_TESTS_PASSED');
