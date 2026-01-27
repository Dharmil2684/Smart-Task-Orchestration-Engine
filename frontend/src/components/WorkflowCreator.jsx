import { useState } from 'react';
import { X, Plus, Trash2, Save } from 'lucide-react';
import api from '../services/api';

export default function WorkflowCreator({ onClose, onSuccess }) {
    const [name, setName] = useState('');
    const [tasks, setTasks] = useState([
        { id: 'A', name: 'Start Task', dependencies: '', maxRetries: 3, timeout: 5000 }
    ]);
    const [error, setError] = useState(null);
    const [submitting, setSubmitting] = useState(false);

    const getNextId = () => {
        const ids = tasks.map(t => t.id).filter(Boolean);
        const maxChar = ids.length
            ? Math.max(...ids.map(id => id.charCodeAt(0)))
            : 64;
        return String.fromCharCode(maxChar + 1);
    };

    const addTask = () => {
        const nextId = getNextId();
        setTasks([
            ...tasks,
            { id: nextId, name: `Task ${nextId}`, dependencies: '', maxRetries: 3, timeout: 5000 }
        ]);
    };

    const removeTask = (index) => {
        setTasks(tasks.filter((_, i) => i !== index));
    };

    const updateTask = (index, field, value) => {
        const newTasks = [...tasks];
        newTasks[index][field] = value;
        setTasks(newTasks);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError(null);
        setSubmitting(true);

        try {
            if (!name.trim()) throw new Error('Workflow name is required');
            if (tasks.length === 0) throw new Error('At least one task is required');

            const formattedTasks = tasks.map(t => {
                if (!t.id.trim()) {
                    throw new Error('Task ID cannot be empty');
                }

                const deps = t.dependencies
                    ? t.dependencies.split(',').map(d => d.trim()).filter(Boolean)
                    : [];

                if (deps.includes(t.id)) {
                    throw new Error(`Task '${t.id}' cannot depend on itself`);
                }

                return {
                    ...t,
                    dependencies: deps
                };
            });

            const ids = new Set(formattedTasks.map(t => t.id));
            if (ids.size !== formattedTasks.length) {
                throw new Error('Task IDs must be unique');
            }

            for (const t of formattedTasks) {
                for (const d of t.dependencies) {
                    if (!ids.has(d)) {
                        throw new Error(`Task '${t.id}' depends on non-existent task '${d}'`);
                    }
                }
            }

            await api.post('/workflows', { name, tasks: formattedTasks });

            onSuccess();
            onClose();
        } catch (err) {
            setError(err.response?.data?.error || err.message);
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
            <div className="bg-white rounded-lg shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col">

                {/* Header */}
                <div className="flex justify-between items-center p-6 border-b">
                    <h2 className="text-xl font-bold">Create Custom Workflow</h2>
                    <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
                        <X size={24} />
                    </button>
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto p-6">
                    {error && (
                        <div className="bg-red-50 text-red-600 p-3 rounded mb-4 text-sm border">
                            {error}
                        </div>
                    )}

                    <div className="mb-6">
                        <label className="text-sm font-medium mb-1 block">Workflow Name</label>
                        <input
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            className="w-full p-2 border rounded"
                        />
                    </div>

                    <div className="space-y-4">
                        <div className="flex justify-between items-center">
                            <h3 className="text-sm font-bold uppercase">Tasks ({tasks.length})</h3>
                            <button onClick={addTask} className="text-blue-600 flex items-center gap-1">
                                <Plus size={16} /> Add Task
                            </button>
                        </div>

                        {tasks.map((task, index) => (
                            <div key={index} className="flex gap-3 items-start p-4 bg-slate-50 rounded border">
                                <input
                                    value={task.id}
                                    onChange={(e) => updateTask(index, 'id', e.target.value.toUpperCase())}
                                    className="w-16 p-2 border rounded font-mono"
                                />
                                <input
                                    value={task.name}
                                    onChange={(e) => updateTask(index, 'name', e.target.value)}
                                    className="flex-1 p-2 border rounded"
                                />
                                <input
                                    value={task.dependencies}
                                    onChange={(e) => updateTask(index, 'dependencies', e.target.value)}
                                    className="flex-1 p-2 border rounded font-mono"
                                    placeholder="A, B"
                                />
                                <input
                                    type="number"
                                    value={task.maxRetries}
                                    onChange={(e) => updateTask(index, 'maxRetries', Number(e.target.value))}
                                    className="w-20 p-2 border rounded"
                                />
                                <button onClick={() => removeTask(index)} className="text-red-500 pt-2">
                                    <Trash2 size={18} />
                                </button>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Footer */}
                <div className="p-6 border-t flex justify-end gap-3">
                    <button onClick={onClose}>Cancel</button>
                    <button
                        onClick={handleSubmit}
                        disabled={submitting}
                        className="bg-blue-600 text-white px-6 py-2 rounded flex items-center gap-2"
                    >
                        <Save size={18} />
                        {submitting ? 'Creating...' : 'Create Workflow'}
                    </button>
                </div>
            </div>
        </div>
    );
}
