# Smart Task Orchestration Engine

A robust, event-driven task orchestration engine capable of managing complex Directed Acyclic Graph (DAG) workflows with real-time monitoring and strict concurrency control. Built with the MERN stack (MongoDB, Express, React, Node.js) and Socket.io.

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Status](https://img.shields.io/badge/status-Active-green.svg)

## 🚀 Key Features

*   **DAG Workflow Management**: Define complex dependencies between tasks. The engine fails fast on cycles and ensures topological execution.
*   **Real-Time Monitoring**: Watch workflows progress live with WebSocket-based state updates (Socket.io).
*   **Visual Dashboard**: Interactive UI built with React Flow to visualize task nodes, states, and dependencies.
*   **Robust Execution Engine**:
    *   **Concurrency Control**: Limits active tasks to prevent system overload (`MAX_CONCURRENT_TASKS`).
    *   **Retry Logic**: Smart backoff mechanisms for completely failed tasks.
    *   **Failure Policies**: Choose between `FAIL_FAST` (stop workflow immediately) or `CONTINUE_ON_FAILURE`.
    *   **Idempotency**: Prevents duplicate task executions and race conditions.
*   **Custom Workflow Creator**: Dynamic UI to build and design your own workflows on the fly.
*   **History & Logging**: Full execution history monitoring with detailed logs for every step.

## 🛠️ Tech Stack

*   **Backend**: Node.js, Express.js
*   **Database**: MongoDB (Mongoose)
*   **Real-Time**: Socket.io
*   **Frontend**: React, Vite, Tailwind CSS, React Flow
*   **Architecture**: Event-Driven, REST API

## 📂 Project Structure

```
API-monitoring/
├── backend/                # Node.js Server & Engine
│   ├── config/             # System configuration
│   ├── engine/             # Core Execution Engine (State Machine)
│   ├── models/             # MongoDB Schemas
│   ├── routes/             # API Routes
│   ├── utils/              # Validators (DAG Cycle Detection)
│   └── server.js           # Entry point
│
└── frontend/               # React Client
    ├── src/
    │   ├── components/     # Reusable UI components (WorkflowCreator)
    │   ├── pages/          # Dashboard & Details views
    │   ├── services/       # API & Socket clients
    │   └── App.jsx         # Main Router
    └── vite.config.js      # Vite Configuration
```

## ⚙️ Configuration

Control engine behavior via `backend/config/index.js`:

```javascript
const config = {
    MAX_CONCURRENT_TASKS: 5,        // Max tasks running in parallel
    RETRY_BASE_DELAY_MS: 500,       // Delay before retrying a failed task
    DEFAULT_EXECUTION_TIMEOUT_MS: 10000 // Task timeout limit
};
```

## 🚀 Getting Started

### Prerequisites
*   Node.js (v16+)
*   MongoDB (Running locally or Atlas URI)

### 1. Backend Setup

```bash
cd backend
npm install

# Create .env file
echo "MONGO_URI=mongodb://localhost:27017/task-engine" > .env
echo "PORT=5000" >> .env

# Start Server
npm run dev
```

### 2. Frontend Setup

```bash
cd frontend
npm install

# Start Client
npm run dev
```

The UI should now be accessible at `http://localhost:5173`.

## 📖 Usage Guide

1.  **Create a Workflow**:
    *   Click **"Custom Workflow"** on the Dashboard.
    *   Define tasks, assign IDs, and declare dependencies (e.g., Task `B` depends on `A`).
    *   Or use **"Example DAG"** for a quick demo.

2.  **Execute**:
    *   Open the workflow details.
    *   Click **"Start"**.
    *   Watch the nodes change color as they transition from `PENDING` -> `RUNNING` -> `COMPLETED`.

3.  **Handle Failures**:
    *   If a task fails, the engine respects the `maxRetries` policy.
    *   Use the **"Retry Failed"** button to restart only the failed tasks without re-running successful ones.

## 🔌 API Reference

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/workflows` | List all workflows |
| `POST` | `/workflows` | Create a new workflow DAG |
| `GET` | `/workflows/:id` | Get details and status |
| `DELETE`| `/workflows/:id` | Delete a workflow and its history |
| `POST` | `/workflows/:id/execute` | Start or Resume execution |
| `POST` | `/workflows/:id/retry` | Retry failed tasks |

## 🛡️ License

This project is licensed under the MIT License.