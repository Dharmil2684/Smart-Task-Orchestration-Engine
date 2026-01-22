// File: backend/utils/dagValidator.js
/**
 * Validates whether the given tasks form a valid Directed Acyclic Graph (DAG).
 * @param {Array} tasks - Array of task definitions { id, dependencies: [] }
 * @returns {Object} result - { valid: boolean, error: string | null }
 */
function validateDAG(tasks) {
    if (!Array.isArray(tasks) || tasks.length === 0) {
        return { valid: false, error: 'Workflow must contain at least one task.' };
    }

    const taskIds = new Set();
    const adjList = new Map();

    // Detect duplicate task IDs
    for (const task of tasks) {
        if (taskIds.has(task.id)) {
            return { valid: false, error: `Duplicate task id '${task.id}' detected.` };
        }
        taskIds.add(task.id);
        adjList.set(task.id, []);
    }

    // Build adjacency list and validate dependencies
    for (const task of tasks) {
        const dependencies = task.dependencies || [];

        for (const depId of dependencies) {
            // Self-dependency check
            if (depId === task.id) {
                return { valid: false, error: `Task '${task.id}' cannot depend on itself.` };
            }

            // Unknown dependency check
            if (!taskIds.has(depId)) {
                return {
                    valid: false,
                    error: `Task '${task.id}' depends on unknown task '${depId}'.`
                };
            }

            // Edge: dependency -> dependent
            adjList.get(depId).push(task.id);
        }
    }

    // Cycle detection (DFS)
    const visited = new Set();
    const recursionStack = new Set();

    function hasCycle(nodeId) {
        visited.add(nodeId);
        recursionStack.add(nodeId);

        for (const neighbor of adjList.get(nodeId)) {
            if (!visited.has(neighbor)) {
                if (hasCycle(neighbor)) return true;
            } else if (recursionStack.has(neighbor)) {
                return true;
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
