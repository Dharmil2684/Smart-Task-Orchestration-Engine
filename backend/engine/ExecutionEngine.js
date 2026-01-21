const Workflow = require('../models/Workflow');
const TaskExecution = require('../models/TaskExecution');

class ExecutionEngine {
    constructor(io) {
        this.io = io;
        this.maxConcurrentTasks = 5;
        this.activeTaskCount = 0;
        this.queue = []; // Array of { workflowId, taskExecId }
        this.running = new Set(); // Set of taskExecIds currently running

        // Bind methods
        this.processQueue = this.processQueue.bind(this);
        this.executeTask = this.executeTask.bind(this);
    }

    /**
     * Starts a new workflow execution.
     */
    async startWorkflow(workflowId) {
        try {
            const workflow = await Workflow.findById(workflowId);
            if (!workflow) throw new Error('Workflow not found');

            // Reset TaskExecutions or create new ones? 
            // Assumption: simple model, clear previous executions for this workflow
            await TaskExecution.deleteMany({ workflowId });

            const initialExecutions = workflow.tasks.map(task => ({
                workflowId: workflow._id,
                taskId: task.id,
                state: 'PENDING',
                attempts: 0,
                logs: [`[${new Date().toISOString()}] Created`]
            }));

            await TaskExecution.insertMany(initialExecutions);

            workflow.status = 'RUNNING';
            workflow.updatedAt = new Date();
            await workflow.save();

            this.io.emit('workflow_update', { workflowId: workflow._id, status: 'RUNNING' });

            await this.evaluateWorkflow(workflowId);
        } catch (err) {
            console.error(`Error starting workflow ${workflowId}:`, err);
        }
    }

    /**
     * Retries failed tasks in a workflow.
     */
    async retryWorkflow(workflowId) {
        try {
            const workflow = await Workflow.findById(workflowId);
            if (!workflow) return;

            const failedTasks = await TaskExecution.find({ workflowId, state: 'FAILED' });

            const updates = failedTasks.map(t => {
                // Reset state
                return TaskExecution.findByIdAndUpdate(t._id, {
                    $set: { state: 'PENDING', nextRetryAt: null }, // Reset to PENDING so evaluate checks deps again (or READY if we assume deps are fine, but safer to PENDING)
                    $push: { logs: `[${new Date().toISOString()}] Manual Retry triggered` }
                });
            });

            await Promise.all(updates);

            // Reset workflow status if it was FAILED
            if (workflow.status === 'FAILED') {
                workflow.status = 'RUNNING';
                workflow.updatedAt = new Date();
                await workflow.save();
                this.io.emit('workflow_update', { workflowId: workflow._id, status: 'RUNNING' });
            }

            await this.evaluateWorkflow(workflowId);
        } catch (err) {
            console.error(`Error retrying workflow ${workflowId}:`, err);
        }
    }

    /**
     * Main logic to find runnable tasks.
     */
    async evaluateWorkflow(workflowId) {
        // 1. Get definition and current states
        const workflow = await Workflow.findById(workflowId);
        if (!workflow) return;

        const executions = await TaskExecution.find({ workflowId });
        const execMap = new Map(executions.map(e => [e.taskId, e]));
        const taskDefs = new Map(workflow.tasks.map(t => [t.id, t]));

        let workflowChanged = false;

        // 2. Check PENDING tasks
        for (const [taskId, exec] of execMap) {
            if (exec.state === 'PENDING') {
                const def = taskDefs.get(taskId);
                if (!def) continue;

                // Check dependencies
                const deps = def.dependencies || [];
                const allDepsSuccess = deps.every(depId => {
                    const depExec = execMap.get(depId);
                    return depExec && depExec.state === 'COMPLETED';
                });

                if (allDepsSuccess) {
                    await this.transitionTask(exec, 'READY');
                    workflowChanged = true;
                }
            }
        }

        // 3. Queue READY tasks
        // We fetch updated executions to get FRESH 'READY' ones
        if (workflowChanged) {
            // Re-fetch or just use local updated state if we are careful. 
            // For simplicity, we just look at our in-memory `execMap` but it might be stale if transitionTask saved to DB.
            // `transitionTask` updates DB and emits. 
            // Let's rely on `transitionTask` calling `processQueue` if needed, 
            // BUT `evaluateWorkflow` is responsible for finding them.
            // Actually, `transitionTask` to READY should push to queue?
            // Let's do it here explicitly for any READY task not in queue/running.

            // Find all READY tasks in DB (source of truth)
            const readyTasks = await TaskExecution.find({ workflowId, state: 'READY' });
            for (const t of readyTasks) {
                this.addToQueue(t);
            }
        }

        // 4. Check Workflow Completion
        // Refetch all to be sure
        const currentExecs = await TaskExecution.find({ workflowId });
        const allCompleted = currentExecs.every(e => e.state === 'COMPLETED');
        const hasFailed = currentExecs.some(e => e.state === 'FAILED');

        // Only update if final state changed
        if (allCompleted && workflow.status !== 'COMPLETED') {
            workflow.status = 'COMPLETED';
            workflow.updatedAt = new Date();
            await workflow.save();
            this.io.emit('workflow_update', { workflowId, status: 'COMPLETED' });
        } else if (hasFailed && workflow.status !== 'FAILED') {
            // We only mark FAILED if *all* other tasks are settled? 
            // Or immediate fail? Prompt says "Support partial retry".
            // If we mark FAILED, we can still have tasks running.
            // Let's mark FAILED but let others finish.
            workflow.status = 'FAILED';
            workflow.updatedAt = new Date();
            await workflow.save();
            this.io.emit('workflow_update', { workflowId, status: 'FAILED' });
        }

        this.processQueue();
    }

    addToQueue(taskExec) {
        // Check if already in queue or running
        const alreadyQueued = this.queue.find(i => i._id.toString() === taskExec._id.toString());
        const alreadyRunning = this.running.has(taskExec._id.toString());

        if (!alreadyQueued && !alreadyRunning) {
            this.queue.push(taskExec);
            console.log(`Queued task ${taskExec.taskId}`);
        }
    }

    processQueue() {
        if (this.queue.length === 0) return;

        while (this.activeTaskCount < this.maxConcurrentTasks && this.queue.length > 0) {
            const taskExec = this.queue.shift();
            this.executeTask(taskExec);
        }
    }

    async executeTask(taskExec) {
        this.activeTaskCount++;
        this.running.add(taskExec._id.toString());

        await this.transitionTask(taskExec, 'RUNNING');

        // Simulate Execution Time (1s to 5s)
        const duration = Math.floor(Math.random() * 4000) + 1000;

        // Simulate Outcome (80% success)
        const success = Math.random() > 0.2;

        setTimeout(async () => {
            this.activeTaskCount--;
            this.running.delete(taskExec._id.toString());

            try {
                if (success) {
                    await this.transitionTask(taskExec, 'COMPLETED');
                    // Trigger downstream
                    await this.evaluateWorkflow(taskExec.workflowId);
                } else {
                    // FAILED
                    await this.handleTaskFailure(taskExec);
                }
            } catch (e) {
                console.error("Error in task completion", e);
            }

            this.processQueue(); // Pickup next
        }, duration);
    }

    async handleTaskFailure(taskExec) {
        // Reload to get definition for maxRetries
        const workflow = await Workflow.findById(taskExec.workflowId);
        const taskDef = workflow.tasks.find(t => t.id === taskExec.taskId);
        const max = taskDef.maxRetries || 3;

        if (taskExec.attempts < max) {
            // RETRY
            const attempt = taskExec.attempts + 1;
            const backoff = 1000 * Math.pow(2, attempt); // 2s, 4s, 8s...

            await this.transitionTask(taskExec, 'RETRYING', { nextRetryAt: new Date(Date.now() + backoff) });

            // Schedule the retry
            setTimeout(async () => {
                // Transition back to READY
                // Re-fetch to ensure we are still in RETRYING state
                const current = await TaskExecution.findById(taskExec._id);
                if (current && current.state === 'RETRYING') {
                    await this.transitionTask(current, 'READY', { nextRetryAt: null });
                    this.addToQueue(current);
                    this.processQueue();
                }
            }, backoff);

        } else {
            // FINAL FAIL
            await this.transitionTask(taskExec, 'FAILED');
            await this.evaluateWorkflow(taskExec.workflowId);
        }
    }

    async transitionTask(taskExec, newState, extraFields = {}) {
        const oldState = taskExec.state;
        taskExec.state = newState;
        if (newState === 'RUNNING') {
            taskExec.startTime = new Date();
            taskExec.attempts += 1;
        }
        if (newState === 'COMPLETED' || newState === 'FAILED') {
            taskExec.endTime = new Date();
        }

        Object.assign(taskExec, extraFields);

        const logMsg = `[${new Date().toISOString()}] State change: ${oldState} -> ${newState}`;
        taskExec.logs.push(logMsg);

        await taskExec.save();

        console.log(`Task ${taskExec.taskId} (${taskExec.workflowId}) -> ${newState}`);

        this.io.emit('task_update', {
            workflowId: taskExec.workflowId,
            taskId: taskExec.taskId,
            state: newState,
            logs: taskExec.logs
        });
    }
}

module.exports = ExecutionEngine;
