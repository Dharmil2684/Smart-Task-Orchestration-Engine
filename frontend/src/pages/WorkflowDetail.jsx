// File: frontend/src/pages/WorkflowDetail.jsx
import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import ReactFlow, {
    Controls,
    Background,
    useNodesState,
    useEdgesState,
    Handle,
    Position
} from 'reactflow';
import 'reactflow/dist/style.css';
import api from '../services/api';
import socket from '../services/socket';
import { ArrowLeft, Play, RefreshCw, AlertCircle } from 'lucide-react';
import dagre from 'dagre';

// --- Custom Node Implementation ---
const StatusNode = ({ data }) => {
    const statusColors = {
        PENDING: 'bg-slate-100 border-slate-300',
        READY: 'bg-yellow-50 border-yellow-300 text-yellow-700',
        RUNNING: 'bg-blue-100 border-blue-400 text-blue-700 animate-pulse',
        COMPLETED: 'bg-green-100 border-green-500 text-green-800',
        FAILED: 'bg-red-100 border-red-500 text-red-800',
        RETRYING: 'bg-orange-100 border-orange-400 text-orange-800',
    };

    return (
        <div className={`w-48 p-3 rounded-md border-2 shadow-sm text-center ${statusColors[data.state] || statusColors.PENDING}`}>
            <Handle type="target" position={Position.Top} className="!bg-slate-400" />
            <div className="font-bold text-sm mb-1">{data.label}</div>
            <div className="text-xs uppercase font-semibold opacity-75">{data.state}</div>
            {data.attempts > 0 && <div className="text-xs mt-1">Att: {data.attempts}</div>}
            <Handle type="source" position={Position.Bottom} className="!bg-slate-400" />
        </div>
    );
};

// --- DAG Layouting Helper ---
const getLayoutedElements = (nodes, edges) => {
    const dagreGraph = new dagre.graphlib.Graph();
    dagreGraph.setDefaultEdgeLabel(() => ({}));

    dagreGraph.setGraph({ rankdir: 'TB' });

    nodes.forEach((node) => {
        dagreGraph.setNode(node.id, { width: 192, height: 80 });
    });

    edges.forEach((edge) => {
        dagreGraph.setEdge(edge.source, edge.target);
    });

    dagre.layout(dagreGraph);

    nodes.forEach((node) => {
        const nodeWithPosition = dagreGraph.node(node.id);
        node.position = {
            x: nodeWithPosition.x - 192 / 2,
            y: nodeWithPosition.y - 80 / 2,
        };
    });

    return { nodes, edges };
};

export default function WorkflowDetail() {
    const { id } = useParams();
    const [workflow, setWorkflow] = useState(null);
    const [executions, setExecutions] = useState([]);
    const [logs, setLogs] = useState([]);

    const [nodes, setNodes, onNodesChange] = useNodesState([]);
    const [edges, setEdges, onEdgesChange] = useEdgesState([]);

    const nodeTypes = useMemo(() => ({ statusNode: StatusNode }), []);

    const fetchDetail = async () => {
        try {
            const { data } = await api.get(`/workflows/${id}`);
            setWorkflow(data.workflow);
            setExecutions(data.executions);
            updateGraph(data.workflow, data.executions);
        } catch (err) {
            console.error(err);
        }
    };

    const updateGraph = (wf, execs) => {
        const execMap = new Map(execs.map(e => [e.taskId, e]));

        const rawNodes = wf.tasks.map(task => {
            const exec = execMap.get(task.id);
            return {
                id: task.id,
                type: 'statusNode',
                data: {
                    label: task.name,
                    state: exec ? exec.state : 'PENDING',
                    attempts: exec ? exec.attempts : 0
                },
                position: { x: 0, y: 0 }
            };
        });

        const rawEdges = [];
        wf.tasks.forEach(task => {
            task.dependencies.forEach(dep => {
                rawEdges.push({
                    id: `${dep}-${task.id}`,
                    source: dep,
                    target: task.id,
                    type: 'smoothstep',
                    animated: true,
                });
            });
        });

        const layouted = getLayoutedElements(rawNodes, rawEdges);
        setNodes(layouted.nodes);
        setEdges(layouted.edges);

        // Collect Logs
        let allLogs = [];
        execs.forEach(e => {
            if (e.logs) {
                e.logs.forEach(l => allLogs.push(`[${e.taskId}] ${l}`));
            }
        });
        setLogs(allLogs.sort().reverse()); // Newest first
    };

    useEffect(() => {
        // Socket connection managed globally in App.jsx
        fetchDetail();

        const handleTaskUpdate = (data) => {
            if (data.workflowId === id) fetchDetail();
        };

        const handleWorkflowUpdate = (data) => {
            if (data.workflowId === id) fetchDetail();
        };

        socket.on('task_update', handleTaskUpdate);
        socket.on('workflow_update', handleWorkflowUpdate);
        socket.on('workflow_started', handleWorkflowUpdate);
        socket.on('workflow_completed', handleWorkflowUpdate);
        socket.on('workflow_failed', handleWorkflowUpdate);

        return () => {
            socket.off('task_update', handleTaskUpdate);
            socket.off('workflow_update', handleWorkflowUpdate);
            socket.off('workflow_started', handleWorkflowUpdate);
            socket.off('workflow_completed', handleWorkflowUpdate);
            socket.off('workflow_failed', handleWorkflowUpdate);
        };
    }, [id]);

    const startWorkflow = async () => {
        await api.post(`/workflows/${id}/execute`);
    };

    const retryWorkflow = async () => {
        await api.post(`/workflows/${id}/retry`);
    };

    if (!workflow) return <div className="p-10">Loading...</div>;

    return (
        <div className="h-screen flex flex-col bg-slate-50">
            {/* Header */}
            <header className="bg-white border-b px-6 py-4 flex justify-between items-center shadow-sm">
                <div className="flex items-center gap-4">
                    <Link to="/" className="text-slate-400 hover:text-slate-600"><ArrowLeft size={20} /></Link>
                    <div>
                        <h1 className="text-xl font-bold text-slate-800">{workflow.name}</h1>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium
                           ${workflow.status === 'RUNNING' ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-600'}`}>
                            {workflow.status}
                        </span>
                    </div>
                </div>
                <div className="flex gap-2">
                    <button
                        onClick={startWorkflow}
                        className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 disabled:opacity-50"
                        disabled={workflow.status === 'RUNNING'}
                    >
                        <Play size={16} /> Start
                    </button>
                    <button
                        onClick={retryWorkflow}
                        className="flex items-center gap-2 px-4 py-2 bg-orange-500 text-white rounded hover:bg-orange-600 disabled:opacity-50"
                        disabled={workflow.status === 'RUNNING'}
                    >
                        <RefreshCw size={16} /> Retry Failed
                    </button>
                </div>
            </header>

            {/* Main Content */}
            <div className="flex-1 flex overflow-hidden">
                {/* Graph */}
                <div className="flex-1 bg-slate-50 relative">
                    <ReactFlow
                        nodes={nodes}
                        edges={edges}
                        onNodesChange={onNodesChange}
                        onEdgesChange={onEdgesChange}
                        nodeTypes={nodeTypes}
                        fitView
                    >
                        <Background color="#cbd5e1" gap={16} />
                        <Controls />
                        <div className="absolute top-4 left-4 bg-white p-3 rounded shadow-md border z-10 text-xs">
                            <h3 className="font-bold mb-2 text-slate-700">Legend</h3>
                            <div className="flex flex-col gap-1.5">
                                <div className="flex items-center gap-2">
                                    <div className="w-3 h-3 rounded-full bg-slate-100 border border-slate-300"></div>
                                    <span>Pending</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <div className="w-3 h-3 rounded-full bg-yellow-50 border border-yellow-300"></div>
                                    <span>Ready</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <div className="w-3 h-3 rounded-full bg-blue-100 border border-blue-400"></div>
                                    <span>Running</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <div className="w-3 h-3 rounded-full bg-green-100 border border-green-500"></div>
                                    <span>Completed</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <div className="w-3 h-3 rounded-full bg-red-100 border border-red-500"></div>
                                    <span>Failed</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <div className="w-3 h-3 rounded-full bg-orange-100 border border-orange-400"></div>
                                    <span>Retrying</span>
                                </div>
                            </div>
                        </div>
                    </ReactFlow>
                </div>

                {/* Sidebar Logs */}
                <div className="w-96 bg-white border-l flex flex-col shadow-xl">
                    <div className="p-4 border-b font-semibold text-slate-700">Execution Logs</div>
                    <div className="flex-1 overflow-y-auto p-4 text-xs font-mono space-y-1 bg-slate-900 text-slate-300">
                        {logs.length === 0 ? (
                            <div className="text-slate-500 italic">No logs yet...</div>
                        ) : (
                            logs.map((log, i) => (
                                <div key={i} className="border-b border-slate-800 pb-1 mb-1 last:border-0">{log}</div>
                            ))
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
