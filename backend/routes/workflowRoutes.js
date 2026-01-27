// File: backend/routes/workflowRoutes.js
const express = require('express');
const router = express.Router();
const Workflow = require('../models/Workflow');
const TaskExecution = require('../models/TaskExecution');
const { validateDAG } = require('../utils/dagValidator');

module.exports = (engine) => {

    /* ---------------- CREATE WORKFLOW ---------------- */

    router.post('/', async (req, res) => {
        try {
            const { name, tasks } = req.body;

            if (!name || !Array.isArray(tasks) || tasks.length === 0) {
                return res.status(400).json({ error: 'Invalid workflow payload' });
            }

            const validation = validateDAG(tasks);
            if (!validation.valid) {
                return res.status(400).json({ error: validation.error });
            }

            const workflow = new Workflow({ name, tasks });
            await workflow.save();

            res.status(201).json(workflow);
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    /* ---------------- LIST WORKFLOWS ---------------- */

    router.get('/', async (req, res) => {
        try {
            const workflows = await Workflow.find().sort({ createdAt: -1 });
            res.json(workflows);
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    /* ---------------- WORKFLOW DETAILS ---------------- */

    router.get('/:id', async (req, res) => {
        try {
            const workflow = await Workflow.findById(req.params.id);
            if (!workflow) {
                return res.status(404).json({ error: 'Workflow not found' });
            }

            const executions = await TaskExecution.find({ workflowId: workflow._id });
            res.json({ workflow, executions });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    /* ---------------- EXECUTION HISTORY ---------------- */

    router.get('/:id/executions', async (req, res) => {
        try {
            const executions = await TaskExecution
                .find({ workflowId: req.params.id })
                .sort({ startTime: -1 });

            res.json(executions);
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    /* ---------------- EXECUTE WORKFLOW ---------------- */

    router.post('/:id/execute', async (req, res) => {
        try {
            const workflow = await Workflow.findById(req.params.id);
            if (!workflow) {
                return res.status(404).json({ error: 'Workflow not found' });
            }

            if (workflow.status === 'RUNNING') {
                return res.status(409).json({ error: 'Workflow already running' });
            }

            engine.startWorkflow(workflow._id); // async trigger
            res.json({ message: 'Workflow execution started' });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    /* ---------------- RETRY FAILED TASKS ---------------- */

    router.post('/:id/retry', async (req, res) => {
        try {
            const workflow = await Workflow.findById(req.params.id);
            if (!workflow) {
                return res.status(404).json({ error: 'Workflow not found' });
            }

            const failedCount = await TaskExecution.countDocuments({
                workflowId: workflow._id,
                state: 'FAILED'
            });

            if (failedCount === 0) {
                return res.status(400).json({ error: 'No failed tasks to retry' });
            }

            engine.retryWorkflow(workflow._id); // async trigger
            res.json({ message: 'Retry initiated for failed tasks' });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    /* ---------------- DELETE WORKFLOW ---------------- */

    router.delete('/:id', async (req, res) => {
        try {
            const workflow = await Workflow.findById(req.params.id);
            if (!workflow) return res.status(404).json({ error: 'Workflow not found' });

            // Cascade delete executions
            await TaskExecution.deleteMany({ workflowId: workflow._id });

            // Delete workflow
            await Workflow.findByIdAndDelete(req.params.id);

            // Emit event for real-time dashboard update (cleanup)
            engine.io.emit('workflow_deleted', { workflowId: req.params.id });

            res.json({ message: 'Workflow deleted successfully' });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    return router;
};
