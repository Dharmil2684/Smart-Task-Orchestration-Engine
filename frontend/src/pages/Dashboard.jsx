// File: frontend/src/pages/Dashboard.jsx
import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import socket from '../services/socket';
import { Play, Plus, Trash2 } from 'lucide-react';
import WorkflowCreator from '../components/WorkflowCreator';

export default function Dashboard() {
    const [workflows, setWorkflows] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showCreator, setShowCreator] = useState(false);

    const fetchWorkflows = useCallback(async () => {
        try {
            const { data } = await api.get('/workflows');
            setWorkflows(data);
        } catch (err) {
            console.error(err);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        // Socket connection managed globally in App.jsx

        fetchWorkflows();

        const handleUpdate = () => fetchWorkflows();

        socket.on('workflow_update', handleUpdate);
        socket.on('workflow_started', handleUpdate);
        socket.on('workflow_completed', handleUpdate);
        socket.on('workflow_failed', handleUpdate);
        socket.on('workflow_deleted', handleUpdate);

        return () => {
            socket.off('workflow_update', handleUpdate);
            socket.off('workflow_started', handleUpdate);
            socket.off('workflow_completed', handleUpdate);
            socket.off('workflow_failed', handleUpdate);
            socket.off('workflow_deleted', handleUpdate);
        };
    }, [fetchWorkflows]);

    const createExampleWorkflow = async () => {
        const diamond = {
            name: `Diamond DAG ${new Date().toLocaleTimeString()}`,
            tasks: [
                { id: 'A', name: 'Start A', dependencies: [] },
                { id: 'B', name: 'Process B', dependencies: ['A'] },
                { id: 'C', name: 'Process C', dependencies: ['A'] },
                { id: 'D', name: 'Finish D', dependencies: ['B', 'C'] }
            ]
        };
        await api.post('/workflows', diamond);
        fetchWorkflows();
    };

    const deleteWorkflow = async (e, id) => {
        e.preventDefault();
        e.stopPropagation(); // Stop link navigation

        if (!window.confirm("Are you sure you want to delete this workflow? This allows you to clear old data.")) return;

        try {
            await api.delete(`/workflows/${id}`);
            // Optimistic update
            setWorkflows(prev => prev.filter(w => w._id !== id));
        } catch (err) { 
            alert(err.response?.data?.error || "Error deleting workflow");
        }
    };

    if (loading) return <div className="p-10 text-center">Loading...</div>;

    return (
        <div className="min-h-screen bg-slate-50 p-8">
            <div className="max-w-5xl mx-auto">
                <div className="flex justify-between items-center mb-8">
                    <h1 className="text-3xl font-bold text-slate-800">Workflows</h1>
                    <div className="flex gap-3">
                        <button
                            onClick={() => setShowCreator(true)}
                            className="bg-slate-800 hover:bg-slate-900 text-white px-4 py-2 rounded shadow flex items-center gap-2 transition"
                        >
                            <Plus size={18} /> Custom Workflow
                        </button>
                        <button
                            onClick={createExampleWorkflow}
                            className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded shadow flex items-center gap-2 transition"
                        >
                            <Play size={18} /> Example DAG
                        </button>
                    </div>
                </div>

                <div className="grid gap-4">
                    {workflows.map(wf => (
                        <Link key={wf._id} to={`/workflows/${wf._id}`} className="block group">
                            <div className="bg-white p-5 rounded shadow-sm border border-slate-200 hover:shadow-md transition relative">
                                <div className="flex justify-between items-center">
                                    <div>
                                        <h3 className="font-semibold text-lg text-slate-700 group-hover:text-blue-600 transition">
                                            {wf.name}
                                        </h3>
                                        <div className="text-xs text-slate-400 mt-1">
                                            {new Date(wf.createdAt).toLocaleString()}
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-4">
                                        <span className={`px-3 py-1 rounded-full text-xs font-medium 
                                            ${wf.status === 'COMPLETED' ? 'bg-green-100 text-green-700' :
                                                wf.status === 'FAILED' ? 'bg-red-100 text-red-700' :
                                                    wf.status === 'RUNNING' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-600'}`}>
                                            {wf.status}
                                        </span>
                                        <button
                                            onClick={(e) => deleteWorkflow(e, wf._id)}
                                            className="text-slate-400 hover:text-red-600 bg-slate-50 hover:bg-red-50 p-2 rounded-full transition"
                                            title="Delete Workflow"
                                        >
                                            <Trash2 size={16} />
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </Link>
                    ))}
                    {workflows.length === 0 && (
                        <div className="text-center text-slate-500 py-10 bg-white rounded border border-slate-200 border-dashed">
                            No workflows found. Create one to get started!
                        </div>
                    )}
                </div>
            </div>

            {/* Custom Workflow Creator Modal */}
            {showCreator && (
                <WorkflowCreator
                    onClose={() => setShowCreator(false)}
                    onSuccess={fetchWorkflows}
                />
            )}
        </div>
    );
}
