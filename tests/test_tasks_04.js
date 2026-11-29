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
        'game-final-score', 'reward-section', 'reward-title', 'reward-desc', 'reward-link'
    ];
    ids.forEach(id => elements.set(id, createMockElement(id === 'gameCanvas' ? 'canvas' : 'div')));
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

function formatYMD(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function addDays(base, days) {
    return new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
}

// 1-9: Deadline classification tests (using fixed reference date + local today)
{
    const { context } = createEnv();
    const ref = new Date(2026, 10, 28, 23, 55, 0); // 2026-11-28 23:55 local

    assert.strictEqual(context.getDeadlineStatus({ dueDate: '2026-11-27', completed: false }, ref).label, 'Terlambat');
    assert.strictEqual(context.getDeadlineStatus({ dueDate: '2026-11-28', completed: false }, ref).label, 'Hari ini');
    assert.strictEqual(context.getDeadlineStatus({ dueDate: '2026-11-29', completed: false }, ref).label, 'Besok');
    assert.strictEqual(context.getDeadlineStatus({ dueDate: '2026-11-30', completed: false }, ref).label, 'Segera');
    assert.strictEqual(context.getDeadlineStatus({ dueDate: '2026-12-05', completed: false }, ref).label, 'Segera'); // 7 days
    assert.strictEqual(context.getDeadlineStatus({ dueDate: '2026-12-06', completed: false }, ref).label, 'Mendatang'); // > 7 days
    assert.strictEqual(context.getDeadlineStatus({ dueDate: '', completed: false }, ref).label, 'Tanpa tenggat');

    // Completed task with past deadline must NOT be marked Terlambat
    const completedPast = context.getDeadlineStatus({ dueDate: '2026-11-20', completed: true }, ref);
    assert.notStrictEqual(completedPast.label, 'Terlambat');
    assert.strictEqual(completedPast.label, 'Selesai');

    // DST-safe day difference across March DST boundary
    const dstBefore = new Date(2026, 2, 7, 1, 0, 0);
    assert.strictEqual(context.getDateDifference('2026-03-09', dstBefore), 2);
}

// 10-35: Sorting, filtering, editing, drag-and-drop, and regression tests
{
    const env = createEnv();
    const { context, elements, filterBtns, store } = env;
    const taskInput = elements.get('task-input');
    const prioritySelect = elements.get('priority-select');
    const dueDateInput = elements.get('due-date-input');
    const sortSelect = elements.get('sort-select');
    const searchInput = elements.get('search-input');
    const todoList = elements.get('todo-list');

    const today = new Date();
    const yesterdayStr = formatYMD(addDays(today, -1));
    const todayStr = formatYMD(today);
    const tomorrowStr = formatYMD(addDays(today, 1));
    const in5DaysStr = formatYMD(addDays(today, 5));
    const in10DaysStr = formatYMD(addDays(today, 10));

    // Add tasks (unshift order -> latest added is index 0)
    const fixtures = [
        { text: 'Laporan Akhir', priority: 'low', dueDate: in10DaysStr },
        { text: 'Belanja Log', priority: 'high', dueDate: '' },
        { text: 'Navigasi Peta', priority: 'medium', dueDate: todayStr },
        { text: 'Laporan Harian', priority: 'high', dueDate: yesterdayStr },
        { text: 'Latihan Pedang', priority: 'medium', dueDate: tomorrowStr },
        { text: 'Periksa Kapal', priority: 'low', dueDate: todayStr }
    ];

    fixtures.forEach(f => {
        taskInput.value = f.text;
        prioritySelect.value = f.priority;
        dueDateInput.value = f.dueDate;
        context.addTask();
    });

    const manualStored = context.getTasks();
    assert.strictEqual(manualStored.length, 6);
    const manualOrderTexts = Array.from(manualStored.map(t => t.text));

    // Manual sort renders stored order and allows drag
    assert.deepStrictEqual(
        Array.from(todoList.children.map(el => el.querySelector('.task-text').textContent)),
        manualOrderTexts
    );
    assert.strictEqual(todoList.children[0].draggable, true);

    // Check deadline badges in DOM
    const overdueCard = todoList.children.find(el => el.querySelector('.task-text').textContent === 'Laporan Harian');
    assert.strictEqual(overdueCard.querySelector('.deadline-badge').textContent, 'Terlambat');
    const noDateCard = todoList.children.find(el => el.querySelector('.task-text').textContent === 'Belanja Log');
    assert.strictEqual(noDateCard.querySelector('.deadline-badge').textContent, 'Tanpa tenggat');

    // 11, 15, 16, 17: Deadline sorting (overdue -> today (stable) -> tomorrow -> +10d -> no date at bottom)
    sortSelect.value = 'deadline';
    sortSelect.dispatchEvent('change');
    const deadlineSortedTexts = Array.from(todoList.children.map(el => el.querySelector('.task-text').textContent));
    assert.deepStrictEqual(deadlineSortedTexts, [
        'Laporan Harian', // yesterday (overdue)
        'Periksa Kapal',  // today (appeared before Navigasi Peta in manualOrderTexts)
        'Navigasi Peta',  // today
        'Latihan Pedang', // tomorrow
        'Laporan Akhir',  // +10d
        'Belanja Log'     // no date at bottom
    ]);

    // 27, 28: Drag-and-drop disabled in auto sort, and localStorage untouched
    assert.ok(todoList.children.every(el => el.draggable === false));
    const dragEvt = todoList.children[0].dispatchEvent('dragstart');
    assert.strictEqual(dragEvt.defaultPrevented, true);
    context.saveNewOrder(); // safeguard must no-op
    assert.deepStrictEqual(Array.from(context.getTasks().map(t => t.text)), manualOrderTexts);

    // 12, 14: Priority descending (High -> Medium -> Low, stable within same priority)
    sortSelect.value = 'priority-desc';
    sortSelect.dispatchEvent('change');
    assert.deepStrictEqual(
        Array.from(todoList.children.map(el => el.querySelector('.task-text').textContent)),
        [
            'Laporan Harian', // high
            'Belanja Log',    // high
            'Latihan Pedang', // medium
            'Navigasi Peta',  // medium
            'Periksa Kapal',  // low
            'Laporan Akhir'   // low
        ]
    );

    // 13: Priority ascending (Low -> Medium -> High, stable within same priority)
    sortSelect.value = 'priority-asc';
    sortSelect.dispatchEvent('change');
    assert.deepStrictEqual(
        Array.from(todoList.children.map(el => el.querySelector('.task-text').textContent)),
        [
            'Periksa Kapal',  // low
            'Laporan Akhir',  // low
            'Latihan Pedang', // medium
            'Navigasi Peta',  // medium
            'Laporan Harian', // high
            'Belanja Log'     // high
        ]
    );

    // 18-21: Sorting + Filter + Search combined
    const laporanHarianId = manualStored.find(t => t.text === 'Laporan Harian').id;
    context.toggleTask(laporanHarianId); // mark completed

    // Completed task deadline badge is no longer Terlambat
    const completedCard = todoList.children.find(el => el.dataset.id === laporanHarianId);
    assert.strictEqual(completedCard.querySelector('.deadline-badge').textContent, 'Selesai');

    // Filter Pending + Search 'Laporan' + Sort priority-desc -> only 'Laporan Akhir'
    filterBtns[1].dispatchEvent('click'); // Belum
    searchInput.value = 'laporan';
    searchInput.dispatchEvent('input');
    sortSelect.value = 'priority-desc';
    sortSelect.dispatchEvent('change');
    assert.deepStrictEqual(
        Array.from(todoList.children.map(el => el.querySelector('.task-text').textContent)),
        ['Laporan Akhir']
    );

    // Filter Selesai + Search '' + Sort priority-desc -> only 'Laporan Harian'
    searchInput.value = '';
    searchInput.dispatchEvent('input');
    filterBtns[2].dispatchEvent('click'); // Selesai
    assert.deepStrictEqual(
        Array.from(todoList.children.map(el => el.querySelector('.task-text').textContent)),
        ['Laporan Harian']
    );

    // 22-24: Inline editing while sorting is active, draft preserved when sort changes, save updates sorted position
    filterBtns[0].dispatchEvent('click'); // Semua
    sortSelect.value = 'priority-desc';
    sortSelect.dispatchEvent('change');

    // Edit 'Periksa Kapal' (currently low priority at index 4)
    const periksaCard = todoList.children.find(el => el.dataset.id === manualStored.find(t => t.text === 'Periksa Kapal').id);
    periksaCard.querySelector('.edit-btn').dispatchEvent('click');
    const editingCard = todoList.children.find(el => el.classList.contains('editing'));
    editingCard.querySelector('.task-edit-input').value = 'Periksa Kapal Urgent';
    editingCard.querySelector('.task-edit-input').dispatchEvent('input');
    editingCard.querySelector('.task-edit-select').value = 'high';
    editingCard.querySelector('.task-edit-select').dispatchEvent('change');
    editingCard.querySelector('.task-edit-date').value = in5DaysStr;
    editingCard.querySelector('.task-edit-date').dispatchEvent('input');

    // Switch sorting while editing -> draft must survive!
    sortSelect.value = 'deadline';
    sortSelect.dispatchEvent('change');
    const movedEditingCard = todoList.children.find(el => el.classList.contains('editing'));
    assert.ok(movedEditingCard, 'Editing card must remain open across sort changes');
    assert.strictEqual(movedEditingCard.querySelector('.task-edit-input').value, 'Periksa Kapal Urgent');
    assert.strictEqual(movedEditingCard.querySelector('.task-edit-select').value, 'high');
    assert.strictEqual(movedEditingCard.querySelector('.task-edit-date').value, in5DaysStr);

    // Failed write must not close editor or move permanently
    env.setFailWrites(true);
    movedEditingCard.querySelector('.task-edit-form').dispatchEvent('submit');
    assert.ok(todoList.children.find(el => el.classList.contains('editing')));
    env.setFailWrites(false);

    // Save edit -> deadline badge updates to 'Segera' (+5d) and position updates in deadline sort
    todoList.children.find(el => el.classList.contains('editing')).querySelector('.task-edit-form').dispatchEvent('submit');
    const updatedCard = todoList.children.find(el => el.querySelector('.task-text').textContent === 'Periksa Kapal Urgent');
    assert.strictEqual(updatedCard.querySelector('.deadline-badge').textContent, 'Segera');

    // 25-26, 29: Return to manual sort restores manual order (with updated text) and re-enables drag
    sortSelect.value = 'manual';
    sortSelect.dispatchEvent('change');
    assert.ok(todoList.children.every(el => el.draggable === true));
    assert.strictEqual(todoList.children[0].querySelector('.task-text').textContent, 'Periksa Kapal Urgent');

    // Reload persistence check
    const reloaded = createEnv({ initialStorage: Object.fromEntries(store) });
    assert.strictEqual(reloaded.context.getTasks().length, 6);
    assert.strictEqual(reloaded.elements.get('progress-text').textContent, '17% Selesai');
}

console.log('ALL_TASK_04_TESTS_PASSED');
