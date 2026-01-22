// File: backend/engine/ExecutionEngine.js
const Workflow = require('../models/Workflow');
const TaskExecution = require('../models/TaskExecution');
const { MAX_CONCURRENT_TASKS, RETRY_BASE_DELAY_MS } = require('../config');

const ALLOWED_TRANSITIONS = {
    PENDING: ['READY'],
    READY: ['RUNNING'],
    RUNNING: ['COMPLETED', 'FAILED'],
    FAILED: ['RETRYING'],
    RETRYING: ['READY'],
    COMPLETED: []
};

class ExecutionEngine {
    constructor(io) {
        this.io = io;
        this.maxConcurrentTasks = MAX_CONCURRENT_TASKS;
        this.activeTaskCount = 0;
        this.queue = [];
        this.running = new Set();
        this.processing = false; // re-entrancy guard
    }

    /* ---------------- WORKFLOW START ---------------- */

    async startWorkflow(workflowId) {
        const workflow = await Workflow.findById(workflowId);
        if (!workflow) throw new Error('Workflow not found');

        await TaskExecution.deleteMany({ workflowId });

        const executions = workflow.tasks.map(t => ({
            workflowId,
            taskId: t.id,
            state: 'PENDING',
            attempts: 0,
            logs: [`[${new Date().toISOString()}] Created`]
        }));

        await TaskExecution.insertMany(executions);

        workflow.status = 'RUNNING';
        workflow.startedAt = new Date();
        workflow.updatedAt = new Date();
        await workflow.save();

        this.io.emit('workflow_started', { workflowId });
        this.io.emit('workflow_update', { workflowId, status: 'RUNNING' });

        await this.evaluateWorkflow(workflowId);
    }

    /* ---------------- MANUAL RETRY ---------------- */

    async retryWorkflow(workflowId) {
        const workflow = await Workflow.findById(workflowId);
        if (!workflow) return;

        const failedTasks = await TaskExecution.find({ workflowId, state: 'FAILED' });

        for (const task of failedTasks) {
            await TaskExecution.findByIdAndUpdate(task._id, {
                $set: { state: 'READY', retryAt: null },
                $push: { logs: `[${new Date().toISOString()}] Manual retry triggered` }
            });
            this.addToQueue(task._id.toString());
        }

        workflow.status = 'RUNNING';
        workflow.updatedAt = new Date();
        await workflow.save();

        this.io.emit('workflow_update', { workflowId, status: 'RUNNING' });
        await this.processQueue();
    }

    /* ---------------- CORE DAG EVALUATION ---------------- */

    async evaluateWorkflow(workflowId) {
        const workflow = await Workflow.findById(workflowId);
        if (!workflow || workflow.status === 'FAILED') return;

        try {
            const executions = await TaskExecution.find({ workflowId });
            const execMap = new Map(executions.map(e => [e.taskId, e]));
            const taskDefs = new Map(workflow.tasks.map(t => [t.id, t]));

            for (const [taskId, exec] of execMap) {
                if (exec.state !== 'PENDING') continue;

                const def = taskDefs.get(taskId);
                const deps = def.dependencies || [];

                const ready = deps.every(d => {
                    const depExec = execMap.get(d);
                    if (!depExec) throw new Error(`Missing dependency ${d}`);
                    return depExec.state === 'COMPLETED';
                });

                if (ready) {
                    await this.transitionTask(exec, 'READY');
                    this.addToQueue(exec._id.toString());
                }
            }

            await this.finalizeWorkflow(workflowId);

        } catch (err) {
            workflow.status = 'FAILED';
            workflow.updatedAt = new Date();
            await workflow.save();
            this.io.emit('workflow_failed', { workflowId, reason: err.message });
        }

        await this.processQueue();
    }

    /* ---------------- WORKFLOW FINALIZATION ---------------- */

    async finalizeWorkflow(workflowId) {
        const workflow = await Workflow.findById(workflowId);
        const execs = await TaskExecution.find({ workflowId });

        const allCompleted = execs.every(e => e.state === 'COMPLETED');
        const hasFailed = execs.some(e => e.state === 'FAILED');

        if (allCompleted) {
            workflow.status = 'COMPLETED';
            workflow.completedAt = new Date();
            workflow.updatedAt = new Date();
            await workflow.save();
            this.io.emit('workflow_completed', { workflowId });
            return;
        }

        if (hasFailed && workflow.failurePolicy !== 'CONTINUE_ON_FAILURE') {
            workflow.status = 'FAILED';
            workflow.completedAt = new Date();
            workflow.updatedAt = new Date();
            await workflow.save();
            this.io.emit('workflow_failed', { workflowId });
        }
    }

    /* ---------------- QUEUE MANAGEMENT ---------------- */

    addToQueue(taskExecId) {
        if (!this.queue.includes(taskExecId) && !this.running.has(taskExecId)) {
            this.queue.push(taskExecId);
        }
    }

    async processQueue() {
        if (this.processing) return;
        this.processing = true;

        try {
            while (
                this.activeTaskCount < this.maxConcurrentTasks &&
                this.queue.length > 0
            ) {
                const taskExecId = this.queue.shift();
                const taskExec = await TaskExecution.findById(taskExecId);
                if (taskExec?.state === 'READY') {
                    await this.executeTask(taskExec);
                }
            }
        } finally {
            this.processing = false;
        }
    }

    /* ---------------- TASK EXECUTION ---------------- */

    async executeTask(taskExec) {
        const workflow = await Workflow.findById(taskExec.workflowId);
        if (workflow.status === 'FAILED') return;

        this.activeTaskCount++;
        this.running.add(taskExec._id.toString());

        const transitioned = await this.transitionTask(taskExec, 'RUNNING');
        if (!transitioned) return;

        const duration = Math.floor(Math.random() * 4000) + 1000;
        const success = Math.random() > 0.2;

        setTimeout(async () => {
            this.activeTaskCount--;
            this.running.delete(taskExec._id.toString());

            if (success) {
                await this.transitionTask(taskExec, 'COMPLETED');
                await this.evaluateWorkflow(taskExec.workflowId);
            } else {
                await this.handleTaskFailure(taskExec);
            }

            await this.processQueue();
        }, duration);
    }

    /* ---------------- FAILURE & RETRY ---------------- */

    async handleTaskFailure(taskExec, error = 'Simulated failure') {
        const workflow = await Workflow.findById(taskExec.workflowId);
        const taskDef = workflow.tasks.find(t => t.id === taskExec.taskId);
        const max = taskDef.maxRetries || 3;

        if (taskExec.attempts < max) {
            const attempt = taskExec.attempts + 1;
            const backoff = RETRY_BASE_DELAY_MS * Math.pow(2, attempt);

            await this.transitionTask(taskExec, 'RETRYING', {
                attempts: attempt,
                lastError: error,
                retryAt: new Date(Date.now() + backoff)
            });

            setTimeout(async () => {
                const fresh = await TaskExecution.findById(taskExec._id);
                if (fresh?.state === 'RETRYING') {
                    await this.transitionTask(fresh, 'READY', { retryAt: null });
                    this.addToQueue(fresh._id.toString());
                    await this.processQueue();
                }
            }, backoff);
        } else {
            await this.transitionTask(taskExec, 'FAILED', {
                attempts: taskExec.attempts + 1,
                lastError: error
            });
            await this.evaluateWorkflow(taskExec.workflowId);
        }
    }

    /* ---------------- STATE MACHINE ---------------- */

    async transitionTask(taskExec, newState, extra = {}) {
        const oldState = taskExec.state;

        if (!ALLOWED_TRANSITIONS[oldState]?.includes(newState)) {
            return false;
        }

        const update = {
            $set: { state: newState, ...extra },
            $push: {
                logs: `[${new Date().toISOString()}] ${oldState} → ${newState}`
            }
        };

        if (newState === 'RUNNING') update.$set.startTime = new Date();
        if (['COMPLETED', 'FAILED'].includes(newState)) update.$set.endTime = new Date();

        const updated = await TaskExecution.findOneAndUpdate(
            { _id: taskExec._id, state: oldState },
            update,
            { new: true }
        );

        if (!updated) return false;

        Object.assign(taskExec, updated.toObject());

        this.io.emit('task_update', {
            workflowId: taskExec.workflowId,
            taskId: taskExec.taskId,
            state: newState
        });

        return true;
    }
}

module.exports = ExecutionEngine;
