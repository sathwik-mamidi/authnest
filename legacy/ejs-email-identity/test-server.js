const express = require('express');
const cors = require('cors');
const app = express();

app.use(cors());
app.use(express.static('public'));

app.listen(4000, () => {
    console.log('Test app running on http://localhost:4000/test-app.html');
});