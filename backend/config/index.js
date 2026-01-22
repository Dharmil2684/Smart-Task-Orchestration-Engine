// File: backend/config/index.js
const config = {
    MAX_CONCURRENT_TASKS: 5,
    RETRY_BASE_DELAY_MS: 1000,
    DEFAULT_EXECUTION_TIMEOUT_MS: 300000 // 5 minutes
};

module.exports = config;
