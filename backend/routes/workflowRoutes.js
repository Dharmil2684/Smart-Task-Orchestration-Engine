const express = require('express');
const router = express.Router();
const Workflow = require('../models/Workflow');
const TaskExecution = require('../models/TaskExecution');
const { validateDAG } = require('../utils/dagValidator');

module.exports = (engine) => {

    // Create Workflow
    router.post('/', async (req, res) => {
        try {
            const { name, tasks } = req.body;

            // Validate DAG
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

    // List Workflows
    router.get('/', async (req, res) => {
        try {
            const workflows = await Workflow.find().sort({ createdAt: -1 });
            res.json(workflows);
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // Get Workflow Details (Definitions + Executions)
    router.get('/:id', async (req, res) => {
        try {
            const workflow = await Workflow.findById(req.params.id);
            if (!workflow) return res.status(404).json({ error: 'Workflow not found' });

            const executions = await TaskExecution.find({ workflowId: workflow._id });

            res.json({ workflow, executions });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // Start Workflow
    router.post('/:id/start', async (req, res) => {
        try {
            // Check if exists
            const workflow = await Workflow.findById(req.params.id);
            if (!workflow) return res.status(404).json({ error: 'Workflow not found' });

            engine.startWorkflow(workflow._id); // Async
            res.json({ message: 'Workflow execution started' });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // Retry Workflow (Partial)
    router.post('/:id/retry', async (req, res) => {
        try {
            const workflow = await Workflow.findById(req.params.id);
            if (!workflow) return res.status(404).json({ error: 'Workflow not found' });

            engine.retryWorkflow(workflow._id); // Async
            res.json({ message: 'Retry initiated for failed tasks' });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    return router;
};
