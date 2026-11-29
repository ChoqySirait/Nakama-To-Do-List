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
    let currentNow = options.initialNow || new Date(2026, 10, 28, 23, 59, 0);
    const store = new Map(Object.entries(options.initialStorage || {}));
    let setCalls = 0;

    const RealDate = Date;
    function FakeDate(...args) {
        if (args.length === 0) return new RealDate(currentNow.getTime());
        return new RealDate(...args);
    }
    FakeDate.UTC = RealDate.UTC;
    FakeDate.parse = RealDate.parse;
    FakeDate.now = () => currentNow.getTime();
    FakeDate.prototype = RealDate.prototype;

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
        'confirm-task-preview', 'confirm-cancel-btn', 'confirm-accept-btn'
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
    const winListeners = {};
    const document = {
        hidden: false,
        getElementById: (id) => elements.get(id) || createMockElement(),
        querySelectorAll: (sel) => sel === '.filter-btn' ? filterBtns : [],
        createElement: (tag) => createMockElement(tag),
        addEventListener: (type, fn) => {
            if (!docListeners[type]) docListeners[type] = [];
            docListeners[type].push(fn);
        },
        dispatchEvent: (type) => {
            (docListeners[type] || []).forEach(fn => fn());
        }
    };

    const windowObj = {
        addEventListener: (type, fn) => {
            if (!winListeners[type]) winListeners[type] = [];
            winListeners[type].push(fn);
        },
        dispatchEvent: (type) => {
            (winListeners[type] || []).forEach(fn => fn());
        }
    };

    let nextTimerId = 1;
    const activeTimers = new Map();
    const setTimeoutFn = (fn, delay) => {
        const id = nextTimerId++;
        activeTimers.set(id, { fn, delay });
        return id;
    };
    const clearTimeoutFn = (id) => {
        activeTimers.delete(id);
    };

    const localStorage = {
        getItem(k) {
            return store.has(k) ? store.get(k) : null;
        },
        setItem(k, v) {
            if (k === 'tasks_nakama_v2') setCalls++;
            store.set(k, String(v));
        }
    };

    const context = {
        Date: FakeDate,
        document,
        window: windowObj,
        localStorage,
        crypto: globalThis.crypto,
        setTimeout: setTimeoutFn,
        clearTimeout: clearTimeoutFn,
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
        windowObj,
        docListeners,
        winListeners,
        activeTimers,
        getSetCalls: () => setCalls,
        resetSetCalls: () => { setCalls = 0; },
        setNow: (d) => { currentNow = d; }
    };
}

// Unit A Tests: Automatic deadline refresh
{
    const initialTasks = [
        { id: 't1', text: 'Due Today', priority: 'high', dueDate: '2026-11-28', completed: false },
        { id: 't2', text: 'Due Tomorrow', priority: 'medium', dueDate: '2026-11-29', completed: false },
        { id: 't3', text: 'Completed Today', priority: 'low', dueDate: '2026-11-28', completed: true }
    ];

    const env = createEnv({
        initialNow: new Date(2026, 10, 28, 23, 59, 0),
        initialStorage: { tasks_nakama_v2: JSON.stringify(initialTasks) }
    });

    const todoList = env.elements.get('todo-list');
    assert.strictEqual(todoList.children[0].querySelector('.deadline-badge').textContent, 'Hari ini');
    assert.strictEqual(todoList.children[1].querySelector('.deadline-badge').textContent, 'Besok');
    assert.strictEqual(env.activeTimers.size, 1, 'Only one active midnight refresh timer');

    // Calling initDeadlineAutoRefresh again must NOT duplicate listeners or timers
    env.context.initDeadlineAutoRefresh();
    assert.strictEqual(env.docListeners['visibilitychange'].length, 1);
    assert.strictEqual(env.winListeners['focus'].length, 1);
    assert.strictEqual(env.activeTimers.size, 1);

    // Advance date past midnight -> fire timer
    env.resetSetCalls();
    env.setNow(new Date(2026, 10, 29, 0, 0, 1));
    const [[timerId, timerEntry]] = [...env.activeTimers.entries()];
    env.activeTimers.delete(timerId);
    timerEntry.fn();

    assert.strictEqual(env.activeTimers.size, 1, 'Rescheduled single timer after midnight');
    assert.strictEqual(todoList.children[0].querySelector('.deadline-badge').textContent, 'Terlambat');
    assert.strictEqual(todoList.children[1].querySelector('.deadline-badge').textContent, 'Hari ini');
    assert.strictEqual(todoList.children[2].querySelector('.deadline-badge').textContent, 'Selesai');
    assert.strictEqual(env.getSetCalls(), 0, 'Date change refresh must NOT write to localStorage');

    // Advance another day while tab hidden -> visibilitychange updates when visible
    env.setNow(new Date(2026, 10, 30, 9, 0, 0));
    env.document.hidden = true;
    env.document.dispatchEvent('visibilitychange');
    assert.strictEqual(todoList.children[1].querySelector('.deadline-badge').textContent, 'Hari ini', 'Hidden tab does not refresh');

    env.document.hidden = false;
    env.document.dispatchEvent('visibilitychange');
    assert.strictEqual(todoList.children[1].querySelector('.deadline-badge').textContent, 'Terlambat', 'Visible tab refreshes on date change');

    // Focus event also refreshes when date changed
    env.setNow(new Date(2026, 11, 1, 8, 0, 0));
    env.windowObj.dispatchEvent('focus');
    assert.strictEqual(env.context.getLocalDateKey(), '2026-12-01');
    assert.strictEqual(env.getSetCalls(), 0, 'Visibility/focus refresh must NOT write to localStorage');
}

// Unit B Tests: Mission Overview statistics & dashboard integration
{
    // 8. Empty tasks -> all 0
    const env = createEnv({
        initialNow: new Date(2026, 10, 28, 10, 0, 0)
    });
    assert.strictEqual(env.elements.get('stat-total').textContent, '0');
    assert.strictEqual(env.elements.get('stat-pending').textContent, '0');
    assert.strictEqual(env.elements.get('stat-completed').textContent, '0');
    assert.strictEqual(env.elements.get('stat-overdue').textContent, '0');
    assert.strictEqual(env.elements.get('stat-today').textContent, '0');

    // Direct getTaskStatistics edge cases (invalid items, completed overdue, completed today, no dueDate)
    const ref = new Date(2026, 10, 28, 12, 0, 0);
    const directStats = env.context.getTaskStatistics([
        null,
        'bad',
        { id: '1', text: 'Overdue pending', priority: 'high', dueDate: '2026-11-27', completed: false },
        { id: '2', text: 'Today pending', priority: 'medium', dueDate: '2026-11-28', completed: false },
        { id: '3', text: 'No date pending', priority: 'low', dueDate: '', completed: false },
        { id: '4', text: 'Overdue completed', priority: 'high', dueDate: '2026-11-20', completed: true },
        { id: '5', text: 'Today completed', priority: 'medium', dueDate: '2026-11-28', completed: true }
    ], ref);
    assert.strictEqual(directStats.total, 5);
    assert.strictEqual(directStats.pending, 3);
    assert.strictEqual(directStats.completed, 2);
    assert.strictEqual(directStats.overdue, 1, 'Completed past-due must not count as overdue');
    assert.strictEqual(directStats.dueToday, 1, 'Completed due-today must not count as dueToday');

    // 9-20: Add, edit, toggle, un-toggle, delete, clearCompleted
    const taskInput = env.elements.get('task-input');
    const prioritySelect = env.elements.get('priority-select');
    const dueDateInput = env.elements.get('due-date-input');

    taskInput.value = 'Misi Satu'; prioritySelect.value = 'high'; dueDateInput.value = '2026-11-28';
    env.context.addTask();
    assert.strictEqual(env.elements.get('stat-total').textContent, '1');
    assert.strictEqual(env.elements.get('stat-pending').textContent, '1');
    assert.strictEqual(env.elements.get('stat-today').textContent, '1');

    taskInput.value = 'Misi Dua'; prioritySelect.value = 'medium'; dueDateInput.value = '2026-11-27';
    env.context.addTask();
    taskInput.value = 'Misi Tiga'; prioritySelect.value = 'low'; dueDateInput.value = '';
    env.context.addTask();

    assert.strictEqual(env.elements.get('stat-total').textContent, '3');
    assert.strictEqual(env.elements.get('stat-pending').textContent, '3');
    assert.strictEqual(env.elements.get('stat-completed').textContent, '0');
    assert.strictEqual(env.elements.get('stat-overdue').textContent, '1');
    assert.strictEqual(env.elements.get('stat-today').textContent, '1');

    // 21-27: Filter, search, and sort must NOT alter Mission Overview stats
    const searchInput = env.elements.get('search-input');
    const sortSelect = env.elements.get('sort-select');
    searchInput.value = 'Satu';
    searchInput.dispatchEvent('input');
    sortSelect.value = 'deadline';
    sortSelect.dispatchEvent('change');
    assert.strictEqual(env.elements.get('stat-total').textContent, '3');
    assert.strictEqual(env.elements.get('stat-overdue').textContent, '1');
    assert.strictEqual(env.elements.get('stat-today').textContent, '1');

    // Clear search & edit Misi Dua dueDate from yesterday to today
    searchInput.value = '';
    searchInput.dispatchEvent('input');
    const tasks = env.context.getTasks();
    const misiDuaId = tasks.find(t => t.text === 'Misi Dua').id;
    const misiDuaCard = env.elements.get('todo-list').children.find(c => c.dataset.id === misiDuaId);
    misiDuaCard.querySelector('.edit-btn').dispatchEvent('click');
    const editForm = env.elements.get('todo-list').children.find(c => c.classList.contains('editing')).querySelector('.task-edit-form');
    editForm.querySelector('.task-edit-date').value = '2026-11-28';
    editForm.querySelector('.task-edit-date').dispatchEvent('input');
    editForm.dispatchEvent('submit');

    assert.strictEqual(env.elements.get('stat-overdue').textContent, '0');
    assert.strictEqual(env.elements.get('stat-today').textContent, '2');

    // Complete Misi Dua -> completed=1, pending=2, today=1
    env.context.toggleTask(misiDuaId);
    assert.strictEqual(env.elements.get('stat-completed').textContent, '1');
    assert.strictEqual(env.elements.get('stat-pending').textContent, '2');
    assert.strictEqual(env.elements.get('stat-today').textContent, '1');

    // Un-complete Misi Dua -> completed=0, pending=3, today=2
    env.context.toggleTask(misiDuaId);
    assert.strictEqual(env.elements.get('stat-completed').textContent, '0');
    assert.strictEqual(env.elements.get('stat-pending').textContent, '3');
    assert.strictEqual(env.elements.get('stat-today').textContent, '2');

    // Complete Misi Dua again, clear completed (with TASK 06 confirm) -> total=2, completed=0, pending=2, today=1
    env.context.toggleTask(misiDuaId);
    env.elements.get('clear-completed-btn').dispatchEvent('click');
    env.elements.get('confirm-accept-btn').dispatchEvent('click');
    assert.strictEqual(env.elements.get('stat-total').textContent, '2');
    assert.strictEqual(env.elements.get('stat-completed').textContent, '0');
    assert.strictEqual(env.elements.get('stat-today').textContent, '1');

    // Delete Misi Tiga -> total=1, pending=1, today=1
    const misiTigaId = env.context.getTasks().find(t => t.text === 'Misi Tiga').id;
    env.context.deleteTask(misiTigaId);
    assert.strictEqual(env.elements.get('stat-total').textContent, '1');
    assert.strictEqual(env.elements.get('stat-today').textContent, '1');

    // Date changes to next day -> Misi Satu becomes overdue=1, today=0
    env.setNow(new Date(2026, 10, 29, 0, 1, 0));
    env.windowObj.dispatchEvent('focus');
    assert.strictEqual(env.elements.get('stat-overdue').textContent, '1');
    assert.strictEqual(env.elements.get('stat-today').textContent, '0');

    // 28. Reload preserves stats accurately
    const reloaded = createEnv({
        initialNow: new Date(2026, 10, 29, 0, 5, 0),
        initialStorage: Object.fromEntries(env.store)
    });
    assert.strictEqual(reloaded.elements.get('stat-total').textContent, '1');
    assert.strictEqual(reloaded.elements.get('stat-overdue').textContent, '1');
    assert.strictEqual(reloaded.elements.get('stat-today').textContent, '0');
}

console.log('ALL_TASK_05_TESTS_PASSED');
