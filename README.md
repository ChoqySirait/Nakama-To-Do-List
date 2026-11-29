# Nakama To-Do List

A browser-based task management web application built with HTML5, CSS3, and Vanilla JavaScript, styled around a **One Piece / Grand Line** theme with an Indonesian-language user interface.

## Project Overview

Nakama To-Do List helps users organize daily tasks, track approaching deadlines, and prioritize work without requiring a backend server or external build tooling. It combines a focused productivity workflow—task creation, inline editing, deadline tracking, smart sorting, and JSON backups—with an atmospheric dark-navy and gold Grand Line aesthetic and a completion mini game.

## Features

- **Task Management**: Create tasks (up to 200 characters), toggle completion status, clear completed tasks, and delete individual tasks.
- **Inline Task Editing**: Edit task text, priority, and due date directly inside the task card with keyboard support (`Enter` to save, `Escape` to cancel) and single-active-editor draft protection.
- **Task Priority**: Assign `low`, `medium`, or `high` priority levels displayed with distinct bounty badges.
- **Deadline Indicators**: Local calendar-date status badges (`Terlambat`, `Hari ini`, `Besok`, `Segera`, `Mendatang`, `Tanpa tenggat`, and `Selesai` for completed past-due tasks).
- **Smart Sorting**: Sort visible tasks by `Urutan manual` (default), `Tenggat terdekat`, `Prioritas tertinggi`, or `Prioritas terendah` without mutating stored manual order.
- **Search and Filtering**: Real-time text search combined with status filters (`Semua`, `Belum`, `Selesai`).
- **Drag-and-Drop**: Reorder tasks manually via HTML5 drag-and-drop while preserving hidden tasks when filters or search queries are active (automatically paused during inline editing or automatic sorting).
- **Mission Overview**: Live summary cards showing **Total Misi**, **Belum Selesai**, **Selesai**, **Terlambat**, and **Hari Ini** computed across all stored tasks.
- **Automatic Deadline Refresh**: Schedules a single local-midnight `setTimeout` and checks date changes on `visibilitychange` and `focus` events to keep deadline badges and dashboard stats current.
- **Confirmation Dialogs**: Accessible modal confirmation before deleting individual tasks or clearing completed tasks.
- **JSON Export and Import**: Download a formatted JSON backup (`nakama-todo-backup-YYYY-MM-DD.json`) and import/merge backups with strict schema validation and a pre-import summary preview.
- **Local Storage Recovery**: Validates stored tasks on load and backs up corrupted or non-array data to a separate recovery key before recovering.
- **Treasure Mini Game**: Unlocks a canvas mini game and randomized One Piece reward links when all tasks are completed.

## Technology Stack

- **Core**: HTML5, CSS3, Vanilla JavaScript (ES6+)
- **Persistence**: Browser `localStorage`
- **External Assets (CDN)**: Font Awesome 6.5.2, Google Fonts (`Bungee Inline`, `Plus Jakarta Sans`), `canvas-confetti` 1.6.0
- **Testing Runtime**: Node.js (built-in `assert`, `fs`, `vm`, `path` — zero npm dependencies)

## Project Structure

```text
Nakama-To-Do-List/
├── index.html          # Application markup, modals, and dashboard layout
├── style.css           # Design system variables, component styles, and responsive rules
├── script.js           # Application logic, storage, sorting, editing, backup, and mini game
├── one-piece-bg.jpg    # Background artwork
├── package.json        # Zero-dependency npm test scripts
├── README.md           # Project documentation
└── tests/
    ├── test_tasks.js       # Core storage, DOM safety, drag-and-drop, and validation tests
    ├── test_tasks_03.js    # Inline task editing and draft preservation tests
    ├── test_tasks_04.js    # Deadline classification and smart sorting tests
    ├── test_tasks_05.js    # Automatic deadline refresh and Mission Overview stats tests
    └── test_tasks_06.js    # Deletion confirmation, JSON export, and JSON import/merge tests
```

## Getting Started

This project has **no build step** and **no runtime dependencies**.

1. Clone or download the repository.
2. Open the project folder and launch `index.html` using any of the following methods:
   - **VS Code Live Server**: Right-click `index.html` and select **Open with Live Server**.
   - **Python local server**:
     ```bash
     python -m http.server 8080
     ```
     Then open `http://localhost:8080` in your browser.
   - **Direct file**: Open `index.html` directly in a modern browser.

## Data Storage

All tasks are stored locally in the browser's `localStorage`:

- **Primary storage key**: `tasks_nakama_v2`
- **Recovery key**: `tasks_nakama_v2_recovery`
- **Task schema**:
  ```json
  {
    "id": "string",
    "text": "string (1–200 chars)",
    "priority": "low | medium | high",
    "dueDate": "YYYY-MM-DD | \"\"",
    "completed": false
  }
  ```

On load, `getTasks()` validates JSON structure and normalizes valid items. If corrupted JSON or invalid entries are detected, the raw payload is backed up to `tasks_nakama_v2_recovery` before recovery, and a one-time toast notification is shown. Read/write errors (such as `QuotaExceededError` or `SecurityError`) are caught and reported to the user without silently discarding form input. Data is stored per browser and does not sync across devices.

## Backup and Recovery

- **Exporting**: Click **Ekspor Cadangan** to download all stored tasks (regardless of active filter or sort) as `nakama-todo-backup-YYYY-MM-DD.json` using the local date. Exporting is read-only.
  ```json
  {
    "format": "nakama-todo-backup",
    "version": 1,
    "exportedAt": "2026-11-29T12:00:00.000Z",
    "tasks": []
  }
  ```
- **Importing**: Click **Impor Cadangan** and select a `.json` file (maximum 2 MB). The file is strictly validated (`format`, `version`, unique non-empty IDs, valid text/priority/date, boolean `completed`).
- **Merge Strategy**: Before writing to `localStorage`, a preview modal displays total tasks, new tasks to add, and existing IDs to skip. Confirming appends only tasks whose `id` does not already exist in `tasks_nakama_v2`, preserving all existing tasks and their order. Store backups in a safe location outside the browser to protect against cleared browser data.

## Testing

Automated regression tests run in **Node.js** using `vm` with mocked DOM, `localStorage`, `Date`, and browser APIs:

- Run the full suite:
  ```bash
  npm test
  ```
- Run individual test suites:
  ```bash
  npm run test:core       # TASK 01: storage, DOM safety, drag-and-drop, validation
  npm run test:editing    # TASK 03: inline editing and draft preservation
  npm run test:sorting    # TASK 04: deadline indicators and smart sorting
  npm run test:dashboard  # TASK 05: midnight refresh and Mission Overview stats
  npm run test:backup     # TASK 06: deletion confirmation and JSON export/import
  ```
- Check JavaScript syntax:
  ```bash
  node --check script.js
  ```

> **Note**: The Node.js suites verify application logic against mocks and do not replace manual browser testing for visual CSS layout, real HTML5 pointer drag-and-drop, OS file picker dialogs, or canvas rendering.

## Current Limitations

- **Client-side only**: No backend server, user accounts, or cloud synchronization.
- **Browser storage limits**: Subject to browser `localStorage` quotas and clearing of site data.
- **Mock-based automated tests**: Automated tests run in Node.js `vm` rather than a headless browser.
- **Monolithic script**: Production JavaScript currently resides in a single `script.js` file.

## Future Development

- Gradual modularization of `script.js` into focused domain scripts once warranted.
- Browser-based end-to-end integration tests (e.g., Playwright) to complement Node.js unit/simulation tests.
- Additional accessibility refinements (such as focus trapping inside modals and screen-reader announcements for drag-and-drop).
- Optional task organization enhancements (e.g., categories/tags or archive view).
