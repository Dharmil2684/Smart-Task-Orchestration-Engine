// File: frontend/src/pages/Dashboard.jsx
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import socket from '../services/socket';
import { Play, RotateCw } from 'lucide-react';

export default function Dashboard() {
    const [workflows, setWorkflows] = useState([]);
    const [loading, setLoading] = useState(true);

    const fetchWorkflows = async () => {
        try {
            const { data } = await api.get('/workflows');
            setWorkflows(data);
        } catch (err) {
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchWorkflows();

        const handleUpdate = () => fetchWorkflows();

        socket.on('workflow_update', handleUpdate);
        socket.on('workflow_started', handleUpdate);
        socket.on('workflow_completed', handleUpdate);
        socket.on('workflow_failed', handleUpdate);

        return () => {
            socket.off('workflow_update', handleUpdate);
            socket.off('workflow_started', handleUpdate);
            socket.off('workflow_completed', handleUpdate);
            socket.off('workflow_failed', handleUpdate);
        };
    }, []);

    const createExampleWorkflow = async () => {
        // Create the "Diamond DAG" from the example
        const diamond = {
            name: `Diamond DAG ${new Date().toLocaleTimeString()}`,
            tasks: [
                { id: "A", name: "Start A", dependencies: [], maxRetries: 3, timeout: 5000 },
                { id: "B", name: "Process B", dependencies: ["A"], maxRetries: 3, timeout: 5000 },
                { id: "C", name: "Process C", dependencies: ["A"], maxRetries: 3, timeout: 5000 },
                { id: "D", name: "Finish D", dependencies: ["B", "C"], maxRetries: 3, timeout: 5000 }
            ]
        };
        await api.post('/workflows', diamond);
        fetchWorkflows();
    };

    if (loading) return <div className="p-10 text-center">Loading...</div>;

    return (
        <div className="min-h-screen bg-slate-50 p-8">
            <div className="max-w-5xl mx-auto">
                <div className="flex justify-between items-center mb-8">
                    <h1 className="text-3xl font-bold text-slate-800">Workflows</h1>
                    <button
                        onClick={createExampleWorkflow}
                        className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded shadow flex items-center gap-2"
                    >
                        Create Example DAG
                    </button>
                </div>

                <div className="grid gap-4">
                    {workflows.map(wf => (
                        <Link to={`/workflows/${wf._id}`} key={wf._id} className="block group">
                            <div className="bg-white p-6 rounded-lg shadow-sm border border-slate-200 hover:shadow-md transition">
                                <div className="flex justify-between items-start">
                                    <div>
                                        <h3 className="text-xl font-semibold text-slate-700 group-hover:text-blue-600">
                                            {wf.name}
                                        </h3>
                                        <p className="text-sm text-slate-500 mt-1">ID: {wf._id}</p>
                                    </div>
                                    <div className={`px-3 py-1 rounded-full text-sm font-medium 
                                ${wf.status === 'COMPLETED' ? 'bg-green-100 text-green-700' :
                                            wf.status === 'FAILED' ? 'bg-red-100 text-red-700' :
                                                wf.status === 'RUNNING' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-600'}`}>
                                        {wf.status}
                                    </div>
                                </div>
                                <div className="mt-4 text-sm text-slate-400">
                                    Created: {new Date(wf.createdAt).toLocaleString()}
                                </div>
                            </div>
                        </Link>
                    ))}
                    {workflows.length === 0 && (
                        <div className="text-center text-slate-500 py-10">No workflows found. Create one!</div>
                    )}
                </div>
            </div>
        </div>
    );
}
