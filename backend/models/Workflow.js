const mongoose = require('mongoose');

const TaskDefinitionSchema = new mongoose.Schema({
  id: { type: String, required: true }, // unique string ID within workflow
  name: { type: String, required: true },
  dependencies: [{ type: String }], // array of task IDs
  maxRetries: { type: Number, default: 3 },
  timeout: { type: Number, default: 300000 }, // in ms
});

const WorkflowSchema = new mongoose.Schema({
  name: { type: String, required: true },
  tasks: [TaskDefinitionSchema],
  status: {
    type: String,
    enum: ['PENDING', 'RUNNING', 'COMPLETED', 'FAILED'],
    default: 'PENDING',
  },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('Workflow', WorkflowSchema);
