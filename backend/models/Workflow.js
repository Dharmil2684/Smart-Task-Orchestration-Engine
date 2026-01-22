// File: backend/models/Workflow.js
const mongoose = require('mongoose');
const { DEFAULT_EXECUTION_TIMEOUT_MS } = require('../config');

const TaskDefinitionSchema = new mongoose.Schema({
    id: { type: String, required: true }, // unique string ID within workflow
    name: { type: String, required: true },
    dependencies: [{ type: String }], // array of task IDs
    maxRetries: { type: Number, default: 3 },
    timeout: { type: Number, default: DEFAULT_EXECUTION_TIMEOUT_MS }, // in ms
});

const WorkflowSchema = new mongoose.Schema({
    name: { type: String, required: true },
    tasks: [TaskDefinitionSchema],
    status: {
        type: String,
        enum: ['PENDING', 'RUNNING', 'COMPLETED', 'FAILED'],
        default: 'PENDING',
    },
    failurePolicy: {
        type: String,
        enum: ['FAIL_FAST', 'CONTINUE_ON_FAILURE'],
        default: 'FAIL_FAST'
    },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now },
    startedAt: { type: Date },
    completedAt: { type: Date },
});

module.exports = mongoose.model('Workflow', WorkflowSchema);
