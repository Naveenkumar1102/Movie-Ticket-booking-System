import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ==========================================
// IN-MEMORY DATA STORES (PEGA SYSTEM SIMULATOR)
// ==========================================

// US-005: Reusable Movie Data Objects
const movies = [
  { id: 'M-1', movieName: 'Jawan', genre: 'Action' },
  { id: 'M-2', movieName: 'Leo', genre: 'Action' },
  { id: 'M-3', movieName: 'Interstellar', genre: 'Science Fiction' }
];

// US-005: Reusable Show Data Objects
const shows = [
  {
    id: 'S-1',
    movieName: 'Jawan',
    showDate: '30-Aug-2026',
    showTime: '7:00 PM',
    seatCapacity: 120,
    availableSeats: 116,
    ticketPrice: 240,
    showType: 'Premium',
    allocatedSeatsCount: 116 // Starts allocation from seat A117 per requirement example
  },
  {
    id: 'S-2',
    movieName: 'Jawan',
    showDate: '30-Aug-2026',
    showTime: '10:00 PM',
    seatCapacity: 100,
    availableSeats: 100,
    ticketPrice: 150,
    showType: 'Standard',
    allocatedSeatsCount: 0
  },
  {
    id: 'S-3',
    movieName: 'Leo',
    showDate: '30-Aug-2026',
    showTime: '6:30 PM',
    seatCapacity: 120,
    availableSeats: 4,
    ticketPrice: 180,
    showType: 'Standard',
    allocatedSeatsCount: 116
  },
  {
    id: 'S-4',
    movieName: 'Interstellar',
    showDate: '31-Aug-2026',
    showTime: '8:00 PM',
    seatCapacity: 150,
    availableSeats: 120,
    ticketPrice: 250,
    showType: 'Premium',
    allocatedSeatsCount: 30
  }
];

// Pega Work Queues (US-010)
const workQueues = {
  PremiumShowQueue: [],
  StandardShowQueue: []
};

// Case Store
let cases = [];
let caseCounter = 10001;
let ticketCounter = 2; // Formats as TKT-0002 for example
let transactionCounter = 1;
let correspondenceLog = [];

// Helper function to calculate SLA urgency
function calculateUrgency(caseObj) {
  let urgency = 10;
  const now = new Date();
  const created = new Date(caseObj.createdAt);
  const diffHours = (now - created) / (1000 * 60 * 60);

  if (diffHours >= 48 || caseObj.simulatedSlaDays >= 2) {
    urgency += 30;
    caseObj.slaStatus = 'DEADLINE MISSED - Priority Increased';
  } else if (diffHours >= 24 || caseObj.simulatedSlaDays >= 1) {
    urgency += 10;
    caseObj.slaStatus = 'GOAL MISSED - Approaching Deadline';
  } else {
    caseObj.slaStatus = 'On Track (Within Goal)';
  }

  caseObj.urgency = urgency;
  return caseObj;
}

// ==========================================
// REST API ENDPOINTS
// ==========================================

app.get('/api/movies', (req, res) => res.json(movies));
app.get('/api/shows', (req, res) => res.json(shows));
app.get('/api/workqueues', (req, res) => res.json(workQueues));
app.get('/api/correspondence', (req, res) => res.json(correspondenceLog));

app.get('/api/cases', (req, res) => {
  const updatedCases = cases.map(c => calculateUrgency(c));
  res.json(updatedCases);
});

app.get('/api/cases/:id', (req, res) => {
  const c = cases.find(item => item.caseID === req.params.id);
  if (!c) return res.status(404).json({ error: 'Case not found' });
  res.json(calculateUrgency(c));
});

// US-001: Create Movie Ticket Request Case
app.post('/api/cases', (req, res) => {
  const { movieName, showDate, showTime, numberOfTickets } = req.body;

  const errors = [];
  if (!movieName || movieName.trim() === '') errors.push('Movie Name is required.');
  if (!showDate || showDate.trim() === '') errors.push('Show Date is required.');
  if (!showTime || showTime.trim() === '') errors.push('Show Time is required.');
  if (numberOfTickets === undefined || numberOfTickets === null || numberOfTickets === '') {
    errors.push('Number of Tickets is required.');
  } else if (parseInt(numberOfTickets, 10) <= 0 || isNaN(parseInt(numberOfTickets, 10))) {
    errors.push('Number of Tickets must be greater than 0.');
  }

  if (errors.length > 0) {
    return res.status(400).json({ success: false, errors });
  }

  const caseID = `MT-${caseCounter++}`;
  const numTickets = parseInt(numberOfTickets, 10);

  const newCase = {
    caseID,
    caseType: 'Movie Ticket Request',
    currentStage: 'Availability',
    persona: 'Booking Agent',
    status: 'Open-Availability',
    createdAt: new Date().toISOString(),
    simulatedSlaDays: 0,
    urgency: 10,
    slaStatus: 'On Track (Within Goal)',

    // Required Case Fields
    movieName,
    showDate,
    showTime,
    numberOfTickets: numTickets,
    seatAvailabilityStatus: 'Pending',
    availableSeatsCount: null,
    ticketPrice: null,
    totalCost: null,
    bookingStatus: 'Pending',
    bookingConfirmationStatus: 'Pending',
    seatNumbers: null,
    ticketID: null,
    showType: null,
    assignedQueue: null,

    // Payment Fields
    paymentMethod: null,
    paymentStatus: 'Pending',
    transactionID: null
  };

  cases.push(newCase);
  res.status(201).json({ success: true, case: newCase });
});

// US-002 & US-003: Availability Stage & Cost Calculation Step
app.post('/api/cases/:id/check-availability', (req, res) => {
  const caseObj = cases.find(c => c.caseID === req.params.id);
  if (!caseObj) return res.status(404).json({ error: 'Case not found' });

  const matchedShow = shows.find(
    s =>
      s.movieName === caseObj.movieName &&
      s.showDate === caseObj.showDate &&
      s.showTime === caseObj.showTime
  );

  if (!matchedShow) {
    return res.status(400).json({
      success: false,
      errors: ['No show matching the selected Movie, Show Date, and Show Time was found.']
    });
  }

  caseObj.availableSeatsCount = matchedShow.availableSeats;
  caseObj.ticketPrice = matchedShow.ticketPrice;
  caseObj.showType = matchedShow.showType;

  if (matchedShow.availableSeats >= caseObj.numberOfTickets) {
    caseObj.seatAvailabilityStatus = 'Available';
  } else {
    caseObj.seatAvailabilityStatus = 'Not Available';
  }

  caseObj.totalCost = caseObj.ticketPrice * caseObj.numberOfTickets;

  if (caseObj.seatAvailabilityStatus === 'Available') {
    caseObj.currentStage = 'Approval';
    caseObj.persona = 'Customer';
    caseObj.status = 'Pending-CustomerApproval';
  } else {
    caseObj.status = 'Open-SeatUnavailable';
  }

  res.json({ success: true, case: calculateUrgency(caseObj) });
});

// US-004: Approval Stage (Customer Confirmation)
app.post('/api/cases/:id/customer-confirmation', (req, res) => {
  const caseObj = cases.find(c => c.caseID === req.params.id);
  if (!caseObj) return res.status(404).json({ error: 'Case not found' });

  const { decision } = req.body;

  if (decision !== 'Confirmed' && decision !== 'Cancelled') {
    return res.status(400).json({ success: false, errors: ['Booking Status must be Confirmed or Cancelled.'] });
  }

  caseObj.bookingStatus = decision;

  if (decision === 'Cancelled') {
    caseObj.currentStage = 'Approval';
    caseObj.status = 'Resolved-Cancelled';
    caseObj.bookingConfirmationStatus = 'Cancelled';
    return res.json({
      success: true,
      case: calculateUrgency(caseObj),
      message: 'Case has been cancelled per customer request. Workflow terminated.'
    });
  }

  // If Confirmed -> Proceed to Booking Execution & Show Type Routing
  caseObj.currentStage = 'Booking Execution';
  caseObj.status = 'Pending-Payment';

  if (caseObj.showType === 'Premium') {
    caseObj.assignedQueue = 'PremiumShowQueue';
    if (!workQueues.PremiumShowQueue.some(c => c.caseID === caseObj.caseID)) {
      workQueues.PremiumShowQueue.push(caseObj);
    }
  } else {
    caseObj.assignedQueue = 'StandardShowQueue';
    if (!workQueues.StandardShowQueue.some(c => c.caseID === caseObj.caseID)) {
      workQueues.StandardShowQueue.push(caseObj);
    }
  }

  res.json({ success: true, case: calculateUrgency(caseObj) });
});

// PAYMENT PROCESS STEP (NEW REQUIREMENT)
app.post('/api/cases/:id/process-payment', (req, res) => {
  const caseObj = cases.find(c => c.caseID === req.params.id);
  if (!caseObj) return res.status(404).json({ error: 'Case not found' });

  const { paymentMethod, forceFail } = req.body;

  // Payment Validation Rules
  if (!caseObj.totalCost || caseObj.totalCost <= 0) {
    return res.status(400).json({
      success: false,
      errors: ['Unable to process payment because the booking amount has not been calculated.']
    });
  }

  if (!paymentMethod || paymentMethod.trim() === '') {
    return res.status(400).json({ success: false, errors: ['Payment Method is required.'] });
  }

  const validMethods = ['UPI', 'Credit Card', 'Debit Card', 'Net Banking'];
  if (!validMethods.includes(paymentMethod)) {
    return res.status(400).json({ success: false, errors: ['Invalid Payment Method selected.'] });
  }

  caseObj.paymentMethod = paymentMethod;

  // Payment Failure Simulation
  if (forceFail) {
    caseObj.paymentStatus = 'Failed';
    return res.status(400).json({
      success: false,
      case: calculateUrgency(caseObj),
      errors: ['Payment failed. Your booking has not been confirmed.']
    });
  }

  // Payment Successful
  caseObj.paymentStatus = 'Paid';
  const txnID = `TXN-2026-${String(transactionCounter++).padStart(5, '0')}`;
  caseObj.transactionID = txnID;

  // Continue to Seat Allocation & Ticket Generation
  const matchedShow = shows.find(
    s =>
      s.movieName === caseObj.movieName &&
      s.showDate === caseObj.showDate &&
      s.showTime === caseObj.showTime
  );

  if (!matchedShow || matchedShow.availableSeats < caseObj.numberOfTickets) {
    caseObj.bookingConfirmationStatus = 'Failed';
    caseObj.status = 'Resolved-Failed';
    return res.status(400).json({ success: false, errors: ['Insufficient seats available at time of execution.'] });
  }

  // Allocate seats (e.g. A117, A118, A119)
  const startSeatIndex = matchedShow.allocatedSeatsCount + 1;
  const allocatedSeats = [];
  for (let i = 0; i < caseObj.numberOfTickets; i++) {
    allocatedSeats.push(`A${startSeatIndex + i}`);
  }

  matchedShow.allocatedSeatsCount += caseObj.numberOfTickets;
  matchedShow.availableSeats -= caseObj.numberOfTickets;

  // Generate Ticket ID (e.g. TKT-0002)
  const ticketID = `TKT-${String(ticketCounter++).padStart(4, '0')}`;

  caseObj.seatNumbers = allocatedSeats.join(', ');
  caseObj.ticketID = ticketID;
  caseObj.bookingConfirmationStatus = 'Confirmed';
  caseObj.bookingStatus = 'Confirmed';
  caseObj.status = 'Resolved-Completed';
  caseObj.currentStage = 'Resolved';

  // Remove from work queues
  workQueues.PremiumShowQueue = workQueues.PremiumShowQueue.filter(c => c.caseID !== caseObj.caseID);
  workQueues.StandardShowQueue = workQueues.StandardShowQueue.filter(c => c.caseID !== caseObj.caseID);

  // Correspondence Generation
  const correspondenceItem = {
    id: `CORR-${Date.now()}`,
    caseID: caseObj.caseID,
    recipient: 'Customer',
    timestamp: new Date().toISOString(),
    movieName: caseObj.movieName,
    showDate: caseObj.showDate,
    showTime: caseObj.showTime,
    seatNumbers: caseObj.seatNumbers,
    totalCost: caseObj.totalCost,
    paymentMethod: caseObj.paymentMethod,
    paymentStatus: caseObj.paymentStatus,
    transactionID: caseObj.transactionID,
    ticketID: caseObj.ticketID,
    formattedMessage: `------------------------------------------
BOOKING CONFIRMED
------------------------------------------

Ticket ID:
${caseObj.ticketID}

Movie:
${caseObj.movieName}

Show Date:
${caseObj.showDate}

Show Time:
${caseObj.showTime}

Number of Tickets:
${caseObj.numberOfTickets}

Seat Numbers:
${caseObj.seatNumbers}

Ticket Price:
₹${caseObj.ticketPrice}

Total Cost:
₹${caseObj.totalCost}

Payment Method:
${caseObj.paymentMethod}

Payment Status:
${caseObj.paymentStatus}

Transaction ID:
${caseObj.transactionID}

Booking Confirmation Status:
${caseObj.bookingConfirmationStatus}

Your movie ticket booking has been successfully confirmed.
------------------------------------------`
  };

  correspondenceLog.push(correspondenceItem);

  res.json({
    success: true,
    case: calculateUrgency(caseObj),
    correspondence: correspondenceItem
  });
});

// US-009: SLA Simulator
app.post('/api/cases/:id/simulate-sla', (req, res) => {
  const caseObj = cases.find(c => c.caseID === req.params.id);
  if (!caseObj) return res.status(404).json({ error: 'Case not found' });

  const { addDays } = req.body;
  caseObj.simulatedSlaDays = (caseObj.simulatedSlaDays || 0) + (addDays || 1);

  res.json({ success: true, case: calculateUrgency(caseObj) });
});

// Reset System
app.post('/api/reset', (req, res) => {
  cases = [];
  caseCounter = 10001;
  ticketCounter = 2;
  transactionCounter = 1;
  correspondenceLog = [];
  workQueues.PremiumShowQueue = [];
  workQueues.StandardShowQueue = [];

  shows[0].availableSeats = 116;
  shows[0].allocatedSeatsCount = 116;
  shows[1].availableSeats = 100;
  shows[1].allocatedSeatsCount = 0;
  shows[2].availableSeats = 4;
  shows[2].allocatedSeatsCount = 116;
  shows[3].availableSeats = 120;
  shows[3].allocatedSeatsCount = 30;

  res.json({ success: true, message: 'Pega System reset to initial seed state.' });
});

app.listen(PORT, () => {
  console.log(`Pega Movie Ticket Request Application running on http://localhost:${PORT}`);
});
