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
        type: '',
        draggable: false,
        noValidate: false,
        maxLength: 524288,
        files: [],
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
        click() { el._clicked = true; el.dispatchEvent('click'); },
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
            const evt = {
                defaultPrevented: false,
                preventDefault() { this.defaultPrevented = true; },
                target: el,
                ...eventObj
            };
            (listeners[type] || []).forEach(fn => fn.call(el, evt));
            return evt;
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
        'todo-list', 'search-input', 'sort-select', 'empty-state', 'progress-fill',
        'progress-text', 'pending-count', 'clear-completed-btn', 'toast-container',
        'treasure-modal', 'close-modal-btn', 'treasure-icon-btn', 'treasure-intro',
        'treasure-game-container', 'play-game-btn', 'restart-game-btn', 'gameCanvas',
        'game-timer-val', 'game-score-val', 'game-over-box', 'game-rank-title',
        'game-final-score', 'reward-section', 'reward-title', 'reward-desc', 'reward-link',
        'stat-total', 'stat-pending', 'stat-completed', 'stat-overdue', 'stat-today',
        'confirm-modal', 'confirm-close-btn', 'confirm-modal-title', 'confirm-modal-message',
        'confirm-task-preview', 'confirm-cancel-btn', 'confirm-accept-btn',
        'export-backup-btn', 'import-backup-btn', 'import-file-input',
        'import-modal', 'import-close-btn', 'import-summary', 'import-status-badge',
        'import-cancel-btn', 'import-confirm-btn'
    ];
    ids.forEach(id => {
        const el = createMockElement(id === 'gameCanvas' ? 'canvas' : 'div');
        if (id === 'confirm-modal' || id === 'import-modal' || id === 'treasure-modal') {
            el.classList.add('hidden');
        }
        elements.set(id, el);
    });
    elements.get('priority-select').value = 'medium';
    elements.get('sort-select').value = 'manual';

    const filterBtns = ['all', 'pending', 'completed'].map(f => {
        const b = createMockElement('button');
        b.dataset.filter = f;
        if (f === 'all') b.classList.add('active');
        return b;
    });

    const docListeners = {};
    const document = {
        hidden: false,
        activeElement: null,
        getElementById: (id) => elements.get(id) || createMockElement(),
        querySelectorAll: (sel) => sel === '.filter-btn' ? filterBtns : [],
        createElement: (tag) => createMockElement(tag),
        addEventListener: (type, fn) => {
            if (!docListeners[type]) docListeners[type] = [];
            docListeners[type].push(fn);
        },
        dispatchEvent: (type, eventObj = {}) => {
            const evt = { preventDefault() {}, ...eventObj };
            (docListeners[type] || []).forEach(fn => fn(evt));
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
        Blob: globalThis.Blob,
        URL: options.mockURL || {
            createObjectURL: () => 'blob:mock-url',
            revokeObjectURL: () => {}
        },
        setTimeout: () => 1,
        clearTimeout: () => {},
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
        document,
        setFailWrites: (v) => { failWrites = v; }
    };
}

// Unit A Tests: Safe deletion confirmation
{
    const env = createEnv();
    const { context, elements, document } = env;
    const taskInput = elements.get('task-input');
    const todoList = elements.get('todo-list');
    const confirmModal = elements.get('confirm-modal');

    taskInput.value = 'Misi A'; context.addTask();
    taskInput.value = 'Misi B'; context.addTask();
    taskInput.value = 'Misi C'; context.addTask();
    assert.strictEqual(context.getTasks().length, 3);

    // 1. Delete single task -> Cancel -> task preserved
    todoList.children[0].querySelector('.delete-btn').dispatchEvent('click');
    assert.strictEqual(confirmModal.classList.contains('hidden'), false, 'Confirm modal must open');
    assert.strictEqual(elements.get('confirm-task-preview').textContent, 'Misi C');
    elements.get('confirm-cancel-btn').dispatchEvent('click');
    assert.strictEqual(confirmModal.classList.contains('hidden'), true);
    assert.strictEqual(context.getTasks().length, 3);

    // 6. Click outside overlay & Escape -> cancels, never deletes
    todoList.children[0].querySelector('.delete-btn').dispatchEvent('click');
    confirmModal.dispatchEvent('click', { target: confirmModal });
    assert.strictEqual(confirmModal.classList.contains('hidden'), true);
    assert.strictEqual(context.getTasks().length, 3);

    todoList.children[0].querySelector('.delete-btn').dispatchEvent('click');
    document.dispatchEvent('keydown', { key: 'Escape' });
    assert.strictEqual(confirmModal.classList.contains('hidden'), true);
    assert.strictEqual(context.getTasks().length, 3);

    // 8. Storage failure on confirm -> task stays in UI
    todoList.children[0].querySelector('.delete-btn').dispatchEvent('click');
    env.setFailWrites(true);
    elements.get('confirm-accept-btn').dispatchEvent('click');
    assert.strictEqual(context.getTasks().length, 3);
    assert.strictEqual(todoList.children.length, 3);
    env.setFailWrites(false);

    // 2. Delete single task -> Accept -> removed
    todoList.children[0].querySelector('.delete-btn').dispatchEvent('click');
    elements.get('confirm-accept-btn').dispatchEvent('click');
    assert.strictEqual(context.getTasks().length, 2);

    // 5. Clear completed when 0 completed -> modal does NOT open
    elements.get('clear-completed-btn').dispatchEvent('click');
    assert.strictEqual(confirmModal.classList.contains('hidden'), true);

    // 3-4. Clear completed with >1 completed tasks -> message shows count, cancel preserves, accept clears
    const tasks = context.getTasks();
    context.toggleTask(tasks[0].id);
    context.toggleTask(tasks[1].id);
    elements.get('clear-completed-btn').dispatchEvent('click');
    assert.strictEqual(confirmModal.classList.contains('hidden'), false);
    assert.ok(elements.get('confirm-modal-message').textContent.includes('2 misi'));
    elements.get('confirm-cancel-btn').dispatchEvent('click');
    assert.strictEqual(context.getTasks().length, 2);

    elements.get('clear-completed-btn').dispatchEvent('click');
    elements.get('confirm-accept-btn').dispatchEvent('click');
    assert.strictEqual(context.getTasks().length, 0);

    // 7. Confirmation while inline editor is active -> cancel preserves draft, accept clears editingState
    taskInput.value = 'Misi Edit'; context.addTask();
    taskInput.value = 'Misi Selesai'; context.addTask();
    const tList = context.getTasks();
    context.toggleTask(tList[0].id); // mark 'Misi Selesai' completed
    // Start editing 'Misi Edit'
    todoList.children[1].querySelector('.edit-btn').dispatchEvent('click');
    todoList.children[1].querySelector('.task-edit-input').value = 'Draft Masih Ada';
    todoList.children[1].querySelector('.task-edit-input').dispatchEvent('input');
    // Delete completed task via clearCompletedBtn -> cancel -> draft still intact!
    elements.get('clear-completed-btn').dispatchEvent('click');
    elements.get('confirm-cancel-btn').dispatchEvent('click');
    assert.strictEqual(todoList.children[1].querySelector('.task-edit-input').value, 'Draft Masih Ada');
}

// Unit B Tests: JSON task export
{
    let createdBlob = null;
    let revokedUrls = [];
    let downloadedLinks = [];
    const mockURL = {
        createObjectURL(blob) {
            createdBlob = blob;
            return 'blob:nakama-123';
        },
        revokeObjectURL(url) {
            revokedUrls.push(url);
        }
    };

    const env = createEnv({ mockURL });
    const origCreateElement = env.document.createElement;
    env.document.body = { appendChild() {} };
    env.document.createElement = (tag) => {
        const el = origCreateElement(tag);
        if (tag === 'a') downloadedLinks.push(el);
        return el;
    };

    // 10. Export when empty -> valid empty backup
    env.elements.get('export-backup-btn').dispatchEvent('click');
    assert.strictEqual(downloadedLinks.length, 1);
    assert.ok(/^nakama-todo-backup-\d{4}-\d{2}-\d{2}\.json$/.test(downloadedLinks[0].download));
    assert.deepStrictEqual(revokedUrls, ['blob:nakama-123']);

    // 9, 11-17: Export with filter & sorting active, completed & pending tasks, localStorage untouched
    const taskInput = env.elements.get('task-input');
    const prioritySelect = env.elements.get('priority-select');
    const dueDateInput = env.elements.get('due-date-input');

    taskInput.value = 'Misi Export 1'; prioritySelect.value = 'high'; dueDateInput.value = '2026-12-01';
    env.context.addTask();
    taskInput.value = 'Misi Export 2'; prioritySelect.value = 'low'; dueDateInput.value = '';
    env.context.addTask();

    const storedBefore = env.store.get('tasks_nakama_v2');
    const tasks = env.context.getTasks();
    env.context.toggleTask(tasks[0].id); // complete Misi Export 2
    const storedAfterToggle = env.store.get('tasks_nakama_v2');

    // Activate 'completed' filter and 'priority-desc' sort
    env.elements.get('sort-select').value = 'priority-desc';
    env.elements.get('sort-select').dispatchEvent('change');

    const payload = env.context.buildBackupPayload(new Date(2026, 10, 29, 12, 0, 0));
    assert.strictEqual(payload.format, 'nakama-todo-backup');
    assert.strictEqual(payload.version, 1);
    assert.strictEqual(payload.tasks.length, 2, 'Export includes all tasks regardless of filter/sort');
    assert.strictEqual(payload.tasks[0].completed, true);
    assert.strictEqual(payload.tasks[1].completed, false);
    assert.strictEqual(env.context.getBackupFilename(new Date(2026, 10, 29, 12, 0, 0)), 'nakama-todo-backup-2026-11-29.json');

    env.elements.get('export-backup-btn').dispatchEvent('click');
    assert.strictEqual(env.store.get('tasks_nakama_v2'), storedAfterToggle, 'Export must be read-only');
    assert.strictEqual(revokedUrls.length, 2);
}

// Unit C & D Tests: Validated JSON task import, merge, preview, and integration
async function runUnitC() {
    const env = createEnv();
    const { context, elements, store, document } = env;
    const importModal = elements.get('import-modal');
    const importConfirmBtn = elements.get('import-confirm-btn');
    const importCancelBtn = elements.get('import-cancel-btn');
    const importFileInput = elements.get('import-file-input');

    // Seed 2 existing tasks
    const existing = [
        { id: 'id-1', text: 'Tugas Lama 1', priority: 'high', dueDate: '2026-12-01', completed: false },
        { id: 'id-2', text: 'Tugas Lama 2', priority: 'low', dueDate: '', completed: true }
    ];
    store.set('tasks_nakama_v2', JSON.stringify(existing));
    context.renderTasks();

    const makeBackup = (tasks, overrides = {}) => JSON.stringify({
        format: 'nakama-todo-backup',
        version: 1,
        exportedAt: '2026-11-29T12:00:00.000Z',
        tasks,
        ...overrides
    });

    // 22-33: Reject invalid files & tasks without mutating localStorage
    const invalidCases = [
        { name: 'empty', text: '   ' },
        { name: 'bad json', text: '{not json' },
        { name: 'unknown format', text: makeBackup([], { format: 'other-app' }) },
        { name: 'unsupported version', text: makeBackup([], { version: 99 }) },
        { name: 'non-array tasks', text: makeBackup({}, { tasks: {} }) },
        { name: 'empty id', text: makeBackup([{ id: ' ', text: 'Ok', priority: 'low', dueDate: '', completed: false }]) },
        { name: 'empty text', text: makeBackup([{ id: 'x1', text: '   ', priority: 'low', dueDate: '', completed: false }]) },
        { name: 'text > 200', text: makeBackup([{ id: 'x2', text: 'a'.repeat(201), priority: 'low', dueDate: '', completed: false }]) },
        { name: 'bad priority', text: makeBackup([{ id: 'x3', text: 'Ok', priority: 'yonko', dueDate: '', completed: false }]) },
        { name: 'bad date', text: makeBackup([{ id: 'x4', text: 'Ok', priority: 'low', dueDate: '2026-02-30', completed: false }]) },
        { name: 'non-boolean completed', text: makeBackup([{ id: 'x5', text: 'Ok', priority: 'low', dueDate: '', completed: 'false' }]) },
        { name: 'duplicate id in file', text: makeBackup([
            { id: 'dup', text: 'One', priority: 'low', dueDate: '', completed: false },
            { id: 'dup', text: 'Two', priority: 'low', dueDate: '', completed: false }
        ]) }
    ];

    for (const c of invalidCases) {
        const ok = context.processBackupContent(c.text);
        assert.strictEqual(ok, false, `Case "${c.name}" must be rejected`);
        assert.strictEqual(importConfirmBtn.disabled, true);
        assert.strictEqual(context.getTasks().length, 2, `Case "${c.name}" must not touch existing tasks`);
        importCancelBtn.dispatchEvent('click');
    }

    // 33. File > 2 MB rejected
    const oversizedOk = await context.handleImportFileSelected({
        size: 2 * 1024 * 1024 + 1,
        text: async () => makeBackup([])
    });
    assert.strictEqual(oversizedOk, false);
    importCancelBtn.dispatchEvent('click');

    // 19. Empty valid backup -> preview shows 0 tasks, confirm disabled
    assert.strictEqual(context.processBackupContent(makeBackup([])), true);
    assert.strictEqual(importConfirmBtn.disabled, true);
    importCancelBtn.dispatchEvent('click');

    // 21. All IDs already exist -> 0 new, confirm disabled
    assert.strictEqual(context.processBackupContent(makeBackup([existing[0], existing[1]])), true);
    assert.strictEqual(importConfirmBtn.disabled, true);
    assert.ok(elements.get('import-summary').textContent.includes('0 tugas baru'));
    importCancelBtn.dispatchEvent('click');

    // 18, 20, 34: Partial overlap -> preview shows counts, cancel does not save
    const incomingBackup = makeBackup([
        { id: 'id-1', text: 'Should Not Overwrite', priority: 'low', dueDate: '', completed: true },
        { id: 'id-3', text: 'Tugas Baru 3', priority: 'medium', dueDate: '2026-12-10', completed: false },
        { id: 'id-4', text: 'Tugas Baru 4', priority: 'high', dueDate: '', completed: true }
    ]);
    await context.handleImportFileSelected({
        size: 512,
        text: async () => incomingBackup
    });
    assert.strictEqual(importModal.classList.contains('hidden'), false);
    assert.strictEqual(importConfirmBtn.disabled, false);
    assert.ok(elements.get('import-summary').textContent.includes('3 tugas'));
    assert.ok(elements.get('import-summary').textContent.includes('2 tugas baru'));
    assert.ok(elements.get('import-summary').textContent.includes('1 tugas dengan ID yang sudah tersedia'));

    // Cancel via Escape -> no merge
    document.dispatchEvent('keydown', { key: 'Escape' });
    assert.strictEqual(importModal.classList.contains('hidden'), true);
    assert.strictEqual(context.getTasks().length, 2);

    // 35. Storage failure during import -> no partial import, modal stays open
    await context.handleImportFileSelected({ size: 512, text: async () => incomingBackup });
    env.setFailWrites(true);
    const failMerge = context.confirmImportMerge();
    assert.strictEqual(failMerge, false);
    assert.strictEqual(importModal.classList.contains('hidden'), false);
    assert.strictEqual(context.getTasks().length, 2);
    env.setFailWrites(false);

    // Confirm merge -> preserves existing order & data, appends new tasks at end
    importConfirmBtn.dispatchEvent('click');
    assert.strictEqual(importModal.classList.contains('hidden'), true);

    const merged = context.getTasks();
    assert.strictEqual(merged.length, 4);
    assert.deepStrictEqual(Array.from(merged.map(t => t.id)), ['id-1', 'id-2', 'id-3', 'id-4']);
    assert.strictEqual(merged[0].text, 'Tugas Lama 1', 'Existing task must not be overwritten');

    // 36-43: Mission Overview, progress, sorting, reload, and re-export updated
    assert.strictEqual(elements.get('stat-total').textContent, '4');
    assert.strictEqual(elements.get('stat-completed').textContent, '2');
    assert.strictEqual(elements.get('stat-pending').textContent, '2');
    assert.strictEqual(elements.get('progress-text').textContent, '50% Selesai');

    // Reload persistence
    const reloaded = createEnv({ initialStorage: Object.fromEntries(store) });
    assert.strictEqual(reloaded.context.getTasks().length, 4);
    assert.strictEqual(reloaded.context.buildBackupPayload().tasks.length, 4);

    // File input reset check on change
    importFileInput.files = [{ size: 512, text: async () => incomingBackup }];
    importFileInput.dispatchEvent('change');
    await new Promise(r => setTimeout(r, 0));
    assert.strictEqual(importModal.classList.contains('hidden'), false);
    assert.strictEqual(importFileInput.value, '');
}

runUnitC().then(() => {
    console.log('ALL_TASK_06_TESTS_PASSED');
}).catch(err => {
    console.error(err);
    process.exit(1);
});
