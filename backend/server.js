// File: backend/server.js
require('dotenv').config();

const express = require('express');
const http = require('http');
const mongoose = require('mongoose');
const cors = require('cors');
const { Server } = require('socket.io');

const ExecutionEngine = require('./engine/ExecutionEngine');
const workflowRoutes = require('./routes/workflowRoutes');

const app = express();
const server = http.createServer(app);

/* ---------------- SOCKET.IO ---------------- */

const io = new Server(server, {
    cors: {
        origin: process.env.CLIENT_ORIGIN || '*', // tighten later in prod
        methods: ['GET', 'POST']
    }
});

/* ---------------- MIDDLEWARE ---------------- */

app.use(cors());
app.use(express.json());

/* ---------------- DATABASE ---------------- */

const MONGO_URI =
    process.env.MONGO_URI || 'mongodb://localhost:27017/task-orchestrator';

mongoose.connect(MONGO_URI)
    .then(() => {
        console.log('MongoDB connected');
    })
    .catch(err => {
        console.error('MongoDB connection error:', err);
        process.exit(1); // fail fast
    });

/* ---------------- ENGINE ---------------- */

const engine = new ExecutionEngine(io);

/* ---------------- ROUTES ---------------- */

app.use('/workflows', workflowRoutes(engine));

/* ---------------- SOCKET EVENTS ---------------- */

io.on('connection', (socket) => {
    console.log('Client connected:', socket.id);

    socket.on('disconnect', () => {
        console.log('Client disconnected:', socket.id);
    });
});

/* ---------------- GRACEFUL SHUTDOWN ---------------- */

const shutdown = async () => {
    console.log('Shutting down server...');
    await mongoose.connection.close();
    server.close(() => {
        console.log('Server closed');
        process.exit(0);
    });
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

/* ---------------- START SERVER ---------------- */

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
