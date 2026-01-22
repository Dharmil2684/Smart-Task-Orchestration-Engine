// File: backend/models/TaskExecution.js
const mongoose = require('mongoose');

const TaskExecutionSchema = new mongoose.Schema({
    workflowId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workflow', required: true },
    taskId: { type: String, required: true }, // Corresponds to TaskDefinition.id
    state: {
        type: String,
        enum: ['PENDING', 'READY', 'RUNNING', 'COMPLETED', 'FAILED', 'RETRYING'],
        default: 'PENDING',
    },
    attempts: { type: Number, default: 0 },
    startTime: { type: Date },
    endTime: { type: Date },
    logs: [{ type: String }], // Simple log lines
    retryAt: { type: Date }, // For backoff (replacing nextRetryAt)
    lastError: { type: String },
});

// Compound index for quick lookup
TaskExecutionSchema.index({ workflowId: 1, taskId: 1 }, { unique: true });

module.exports = mongoose.model('TaskExecution', TaskExecutionSchema);
