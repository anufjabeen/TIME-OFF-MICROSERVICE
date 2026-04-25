const express = require('express');
const bodyParser = require('body-parser');

const app = express();
app.use(bodyParser.json());

// In-memory state
const balances = {
  'emp1:loc1:ANNUAL': 10,
  'emp1:loc1:SICK': 5,
  'emp2:loc2:ANNUAL': 15,
};

const submittedRequests = new Set();

// Health check
app.get('/', (req, res) => {
  res.json({
    service: 'Mock HCM Server',
    status: 'running',
    endpoints: {
      health: 'GET /',
      getBalance: 'GET /api/balances/:employeeId/:locationId/:leaveType',
      getBatchBalances: 'GET /api/balances/batch',
      submitRequest: 'POST /api/requests',
    },
  });
});

// GET /api/balances/:employeeId/:locationId/:leaveType
app.get('/api/balances/:employeeId/:locationId/:leaveType', (req, res) => {
  const { employeeId, locationId, leaveType } = req.params;
  const key = `${employeeId}:${locationId}:${leaveType}`;

  if (balances[key] !== undefined) {
    return res.json({ balance: balances[key] });
  }

  res.status(404).json({ error: 'Balance not found' });
});

// GET /api/balances/batch
app.get('/api/balances/batch', (req, res) => {
  const result = [];
  for (const [key, balance] of Object.entries(balances)) {
    const [employeeId, locationId, leaveType] = key.split(':');
    result.push({
      employeeId,
      locationId,
      leaveType,
      balance,
      externalId: key,
    });
  }
  res.json(result);
});

// POST /api/requests
app.post('/api/requests', (req, res) => {
  const {
    employeeId,
    locationId,
    leaveType,
    numberOfDays,
    externalRequestId,
  } = req.body;

  const key = `${employeeId}:${locationId}:${leaveType}`;
  const balance = balances[key];

  // Idempotency check
  if (submittedRequests.has(externalRequestId)) {
    return res.json({ success: true, message: 'Duplicate request (idempotent)' });
  }

  if (balance === undefined) {
    return res.status(400).json({
      success: false,
      error: 'No balance found for this combination',
    });
  }

  if (balance < numberOfDays) {
    return res.status(400).json({
      success: false,
      error: `Insufficient balance. Required: ${numberOfDays}, Available: ${balance}`,
    });
  }

  // Deduct balance
  balances[key] -= numberOfDays;
  submittedRequests.add(externalRequestId);

  res.json({
    success: true,
    hcmRequestId: `HCM-${externalRequestId}`,
    updatedBalance: balances[key],
  });
});

const PORT = process.env.HCM_PORT || 3001;
app.listen(PORT, () => {
  console.log(`Mock HCM Server running on port ${PORT}`);
  console.log('Endpoints:');
  console.log(`  GET /`);
  console.log(`  GET /api/balances/:employeeId/:locationId/:leaveType`);
  console.log(`  GET /api/balances/batch`);
  console.log(`  POST /api/requests`);
});