const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();

// Enable CORS for Authnest server
app.use(cors({
    origin: 'http://localhost:3000',
    credentials: true
}));

// Serve static files from public directory
app.use(express.static('public'));

const PORT = 4000;
app.listen(PORT, () => {
    console.log(`Test client running at http://localhost:${PORT}/test-app.html`);
});