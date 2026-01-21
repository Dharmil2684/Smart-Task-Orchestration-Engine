/**
 * Validates if the given tasks form a valid Directed Acyclic Graph (DAG).
 * @param {Array} tasks - Array of task definitions { id, dependencies: [] }
 * @returns {Object} result - { valid: boolean, error: string | null }
 */
function validateDAG(tasks) {
    const taskIds = new Set(tasks.map((t) => t.id));
    const adjList = new Map();

    // Initialize adjacency list and check for unknown dependencies
    for (const task of tasks) {
        if (!adjList.has(task.id)) {
            adjList.set(task.id, []);
        }
        for (const depId of task.dependencies) {
            if (!taskIds.has(depId)) {
                return { valid: false, error: `Task '${task.id}' depends on unknown task '${depId}'.` };
            }
            // Edge: depId -> task.id (dependency must finish before task can start)
            // Cycle detection checks if there is a path from A to A.
            // We will model graph as Dependency -> Dependent.
            // If A depends on B, edge is B -> A.
            if (!adjList.has(depId)) {
                adjList.set(depId, []);
            }
            adjList.get(depId).push(task.id);
        }
    }

    // Cycle detection (DFS)
    const visited = new Set();
    const recursionStack = new Set();

    function hasCycle(nodeId) {
        visited.add(nodeId);
        recursionStack.add(nodeId);

        const neighbors = adjList.get(nodeId) || [];
        for (const neighbor of neighbors) {
            if (!visited.has(neighbor)) {
                if (hasCycle(neighbor)) return true;
            } else if (recursionStack.has(neighbor)) {
                return true; // Cycle detected
            }
        }

        recursionStack.delete(nodeId);
        return false;
    }

    for (const taskId of taskIds) {
        if (!visited.has(taskId)) {
            if (hasCycle(taskId)) {
                return { valid: false, error: 'Cycle detected in workflow dependencies.' };
            }
        }
    }

    return { valid: true, error: null };
}

module.exports = { validateDAG };
