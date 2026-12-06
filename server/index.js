// LabLink server. M2: serves the front end only. The REST API and PostgreSQL arrive in M3.
const path = require('path');
const express = require('express');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, '..', 'public')));

app.listen(PORT, () => {
  console.log(`LabLink running at http://localhost:${PORT}`);
});
