import assert from 'assert';

const BASE_URL = 'http://127.0.0.1:3000';

async function runTests() {
  console.log('====================================================');
  console.log('RUNNING PEGA MOVIE TICKET APPLICATION ACCEPTANCE TESTS');
  console.log('====================================================\n');

  // Reset system first
  await fetch(`${BASE_URL}/api/reset`, { method: 'POST' });

  // ----------------------------------------------------
  // TEST 1: US-001 Validation Checks
  // ----------------------------------------------------
  console.log('✔ Test US-001: Required field validations & positive ticket check');
  const invalidRes = await fetch(`${BASE_URL}/api/cases`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ movieName: '', showDate: '', showTime: '', numberOfTickets: 0 })
  });
  const invalidData = await invalidRes.json();
  assert.strictEqual(invalidRes.status, 400);
  assert.strictEqual(invalidData.success, false);
  assert(invalidData.errors.length >= 4, 'Should fail all required field validations');

  // ----------------------------------------------------
  // TEST 2: US-001, US-005 & Final Acceptance Test (Jawan, 30-Aug-2026, 7:00 PM, 3 tickets @ ₹240)
  // ----------------------------------------------------
  console.log('✔ Test US-001 & Final Acceptance: Create case for Jawan, 30-Aug-2026, 7:00 PM (3 tickets @ ₹240)');
  const case1Res = await fetch(`${BASE_URL}/api/cases`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      movieName: 'Jawan',
      showDate: '30-Aug-2026',
      showTime: '7:00 PM',
      numberOfTickets: 3
    })
  });
  const case1Data = await case1Res.json();
  assert.strictEqual(case1Res.status, 201);
  const case1ID = case1Data.case.caseID;

  // ----------------------------------------------------
  // TEST 3: US-002 & US-003: Availability Check & Cost Calculation (₹240 * 3 = ₹720)
  // ----------------------------------------------------
  console.log('✔ Test US-002 & US-003: Availability check & Cost Calculation (Total Cost = ₹720)');
  const availRes = await fetch(`${BASE_URL}/api/cases/${case1ID}/check-availability`, { method: 'POST' });
  const availData = await availRes.json();
  assert.strictEqual(availData.success, true);
  assert.strictEqual(availData.case.ticketPrice, 240);
  assert.strictEqual(availData.case.totalCost, 720);
  assert.strictEqual(availData.case.seatAvailabilityStatus, 'Available');
  assert.strictEqual(availData.case.currentStage, 'Approval');

  // ----------------------------------------------------
  // TEST 4: US-004 & US-010: Customer Confirmation & Work Queue Routing
  // ----------------------------------------------------
  console.log('✔ Test US-004 & US-010: Customer confirms booking -> routes to PremiumShowQueue');
  const confirmRes = await fetch(`${BASE_URL}/api/cases/${case1ID}/customer-confirmation`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision: 'Confirmed' })
  });
  const confirmData = await confirmRes.json();
  assert.strictEqual(confirmData.success, true);
  assert.strictEqual(confirmData.case.assignedQueue, 'PremiumShowQueue');
  assert.strictEqual(confirmData.case.paymentStatus, 'Pending');

  // ----------------------------------------------------
  // TEST 5: PAYMENT VALIDATIONS & FAILURE HANDLING
  // ----------------------------------------------------
  console.log('✔ Test Payment: Validate required Payment Method');
  const emptyPayRes = await fetch(`${BASE_URL}/api/cases/${case1ID}/process-payment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ paymentMethod: '' })
  });
  assert.strictEqual(emptyPayRes.status, 400);

  console.log('✔ Test Payment: Simulate payment failure -> Payment Status = Failed');
  const failPayRes = await fetch(`${BASE_URL}/api/cases/${case1ID}/process-payment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ paymentMethod: 'UPI', forceFail: true })
  });
  const failPayData = await failPayRes.json();
  assert.strictEqual(failPayRes.status, 400);
  assert.strictEqual(failPayData.case.paymentStatus, 'Failed');
  assert.strictEqual(failPayData.case.seatNumbers, null);
  assert.strictEqual(failPayData.case.ticketID, null);

  // ----------------------------------------------------
  // TEST 6: SUCCESSFUL PAYMENT PROCESSING & SEAT ALLOCATION
  // ----------------------------------------------------
  console.log('✔ Test Payment: Process successful payment (UPI) -> Transaction ID, Seat Allocation (A117, A118, A119), Ticket ID (TKT-0002)');
  const payRes = await fetch(`${BASE_URL}/api/cases/${case1ID}/process-payment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ paymentMethod: 'UPI' })
  });
  const payData = await payRes.json();
  assert.strictEqual(payRes.status, 200);
  assert.strictEqual(payData.case.paymentStatus, 'Paid');
  assert.strictEqual(payData.case.paymentMethod, 'UPI');
  assert(payData.case.transactionID.startsWith('TXN-2026-'), 'Transaction ID should be formatted as TXN-2026-XXXXX');
  assert.strictEqual(payData.case.seatNumbers, 'A117, A118, A119');
  assert.strictEqual(payData.case.ticketID, 'TKT-0002');
  assert.strictEqual(payData.case.bookingConfirmationStatus, 'Confirmed');
  assert.strictEqual(payData.case.bookingStatus, 'Confirmed');
  assert.strictEqual(payData.case.status, 'Resolved-Completed');

  // ----------------------------------------------------
  // TEST 7: CUSTOMER NOTIFICATION & CORRESPONDENCE
  // ----------------------------------------------------
  console.log('✔ Test Correspondence: Customer notification triggered with all required payment fields');
  const corrRes = await fetch(`${BASE_URL}/api/correspondence`);
  const corrLog = await corrRes.json();
  const lastCorr = corrLog.find(c => c.caseID === case1ID);
  assert(lastCorr, 'Correspondence record should exist');
  assert(lastCorr.formattedMessage.includes('TKT-0002'));
  assert(lastCorr.formattedMessage.includes('Jawan'));
  assert(lastCorr.formattedMessage.includes('30-Aug-2026'));
  assert(lastCorr.formattedMessage.includes('7:00 PM'));
  assert(lastCorr.formattedMessage.includes('3'));
  assert(lastCorr.formattedMessage.includes('A117, A118, A119'));
  assert(lastCorr.formattedMessage.includes('₹240'));
  assert(lastCorr.formattedMessage.includes('₹720'));
  assert(lastCorr.formattedMessage.includes('UPI'));
  assert(lastCorr.formattedMessage.includes('Paid'));
  assert(lastCorr.formattedMessage.includes(payData.case.transactionID));
  assert(lastCorr.formattedMessage.includes('Your movie ticket booking has been successfully confirmed.'));

  // ----------------------------------------------------
  // TEST 8: US-010 Standard Show Queue Routing
  // ----------------------------------------------------
  console.log('✔ Test US-010: Create Standard show case (Jawan, 10:00 PM) -> StandardShowQueue');
  const case2Res = await fetch(`${BASE_URL}/api/cases`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      movieName: 'Jawan',
      showDate: '30-Aug-2026',
      showTime: '10:00 PM',
      numberOfTickets: 2
    })
  });
  const case2Data = await case2Res.json();
  const case2ID = case2Data.case.caseID;

  await fetch(`${BASE_URL}/api/cases/${case2ID}/check-availability`, { method: 'POST' });
  await fetch(`${BASE_URL}/api/cases/${case2ID}/customer-confirmation`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision: 'Confirmed' })
  });

  const wqRes = await fetch(`${BASE_URL}/api/workqueues`);
  const wqData = await wqRes.json();
  assert(wqData.StandardShowQueue.some(c => c.caseID === case2ID), 'Case should be in StandardShowQueue');

  // ----------------------------------------------------
  // TEST 9: US-009 SLA Goal & Deadline Urgency
  // ----------------------------------------------------
  console.log('✔ Test US-009: SLA Goal (1 day) & Deadline (2 days) priority increase');
  await fetch(`${BASE_URL}/api/cases/${case2ID}/simulate-sla`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ addDays: 1 })
  });
  const slaGoal = await (await fetch(`${BASE_URL}/api/cases/${case2ID}`)).json();
  assert.strictEqual(slaGoal.urgency, 20);

  await fetch(`${BASE_URL}/api/cases/${case2ID}/simulate-sla`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ addDays: 1 })
  });
  const slaDeadline = await (await fetch(`${BASE_URL}/api/cases/${case2ID}`)).json();
  assert.strictEqual(slaDeadline.urgency, 40);

  console.log('\n====================================================');
  console.log('ALL ACCEPTANCE TESTS PASSED SUCCESSFULLY! (US-001 to US-010 + PAYMENT)');
  console.log('====================================================\n');
}

runTests().catch(err => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});
