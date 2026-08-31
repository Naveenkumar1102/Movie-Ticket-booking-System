// Global state
let moviesData = [];
let showsData = [];
let currentCase = null;

document.addEventListener('DOMContentLoaded', () => {
  initData();
  loadCases();
  loadWorkQueues();
  loadCorrespondence();
});

// Navigation tab switching
function switchTab(tabId) {
  document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));

  event.target.classList.add('active');
  document.getElementById(`tab-${tabId}`).classList.add('active');

  if (tabId === 'work-queues') loadWorkQueues();
  if (tabId === 'correspondence') loadCorrespondence();
  if (tabId === 'sla-dashboard') renderSLADashboard();
  if (tabId === 'dev-studio') renderDevStudio();
}

function switchDevSubTab(subId) {
  document.querySelectorAll('.subtab-btn').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.devsub-content').forEach(d => d.classList.remove('active'));

  event.target.classList.add('active');
  document.getElementById(`dev-sub-${subId.replace('dev-', '')}`).classList.add('active');
}

// Initial Data Fetch
async function initData() {
  try {
    const [mRes, sRes] = await Promise.all([
      fetch('/api/movies'),
      fetch('/api/shows')
    ]);
    moviesData = await mRes.json();
    showsData = await sRes.json();

    populateMovieSelect();
  } catch (err) {
    console.error('Error fetching initial data:', err);
  }
}

// Populate Movie Dropdown
function populateMovieSelect() {
  const select = document.getElementById('movieName');
  select.innerHTML = '<option value="">-- Select Movie --</option>';
  moviesData.forEach(m => {
    select.innerHTML += `<option value="${m.movieName}">${m.movieName} (${m.genre})</option>`;
  });
}

// Cascading Dropdowns
function onMovieSelect() {
  const movieName = document.getElementById('movieName').value;
  const dateSelect = document.getElementById('showDate');
  const timeSelect = document.getElementById('showTime');

  dateSelect.innerHTML = '<option value="">-- Select Date --</option>';
  timeSelect.innerHTML = '<option value="">-- Select Time --</option>';
  timeSelect.disabled = true;

  if (!movieName) {
    dateSelect.disabled = true;
    return;
  }

  const movieShows = showsData.filter(s => s.movieName === movieName);
  const uniqueDates = [...new Set(movieShows.map(s => s.showDate))];

  uniqueDates.forEach(d => {
    dateSelect.innerHTML += `<option value="${d}">${d}</option>`;
  });

  dateSelect.disabled = false;
}

function onDateSelect() {
  const movieName = document.getElementById('movieName').value;
  const showDate = document.getElementById('showDate').value;
  const timeSelect = document.getElementById('showTime');

  timeSelect.innerHTML = '<option value="">-- Select Time --</option>';

  if (!showDate) {
    timeSelect.disabled = true;
    return;
  }

  const matchedShows = showsData.filter(s => s.movieName === movieName && s.showDate === showDate);

  matchedShows.forEach(s => {
    timeSelect.innerHTML += `<option value="${s.showTime}">${s.showTime} [${s.showType} - ₹${s.ticketPrice} - ${s.availableSeats} seats left]</option>`;
  });

  timeSelect.disabled = false;
}

// Load Cases Worklist
async function loadCases() {
  try {
    const res = await fetch('/api/cases');
    const cases = await res.json();

    const listContainer = document.getElementById('cases-list');
    if (cases.length === 0) {
      listContainer.innerHTML = '<div class="p-3 text-center text-gray font-sm">No cases created yet.</div>';
      return;
    }

    listContainer.innerHTML = cases.map(c => `
      <div class="case-item ${currentCase && currentCase.caseID === c.caseID ? 'active' : ''}" onclick="selectCase('${c.caseID}')">
        <div class="flex-between">
          <span class="case-item-title">${c.caseID}</span>
          <span class="badge ${c.status.includes('Resolved') ? 'badge-success' : 'badge-info'}">${c.status}</span>
        </div>
        <div class="case-item-meta mt-1">
          🎬 ${c.movieName} | 🎟️ ${c.numberOfTickets} tickets | ⏱️ Urgency: ${c.urgency}
        </div>
      </div>
    `).join('');

    renderSLADashboard(cases);
  } catch (err) {
    console.error('Error loading cases:', err);
  }
}

// Select & Render Active Case
async function selectCase(caseID) {
  try {
    const res = await fetch(`/api/cases/${caseID}`);
    currentCase = await res.json();

    document.getElementById('case-title-id').textContent = currentCase.caseID;
    document.getElementById('case-title-name').textContent = `${currentCase.caseType} (${currentCase.movieName})`;

    let slaBadgeClass = 'badge-success';
    if (currentCase.slaStatus.includes('GOAL MISSED')) slaBadgeClass = 'badge-warning';
    if (currentCase.slaStatus.includes('DEADLINE MISSED')) slaBadgeClass = 'badge-danger';

    document.getElementById('case-header-badges').innerHTML = `
      <span class="badge ${slaBadgeClass}">⏱️ ${currentCase.slaStatus}</span>
      <span class="badge badge-gold" style="margin-left: 0.5rem">⚡ Urgency: ${currentCase.urgency}</span>
    `;

    updateStageChevrons(currentCase);
    renderStageContent(currentCase);
    loadCases();
  } catch (err) {
    console.error('Error selecting case:', err);
  }
}

// Update Stage Chevrons Progress
function updateStageChevrons(c) {
  const stages = ['capture', 'availability', 'approval', 'execution', 'resolved'];
  
  const stageMap = {
    'Capture Booking Request': 1,
    'Availability': 2,
    'Approval': 3,
    'Booking Execution': 4,
    'Resolved': 5
  };

  const currentLevel = stageMap[c.currentStage] || 1;

  stages.forEach((stg, idx) => {
    const el = document.getElementById(`stage-${stg}`);
    el.className = 'stage-step';
    
    if (idx + 1 < currentLevel) {
      el.classList.add('completed');
    } else if (idx + 1 === currentLevel) {
      if (c.status === 'Resolved-Cancelled') {
        el.classList.add('cancelled');
      } else if (c.status === 'Resolved-Completed') {
        el.classList.add('completed');
      } else {
        el.classList.add('active');
      }
    }
  });
}

// Render Form/Screen based on current case stage
function renderStageContent(c) {
  const contentArea = document.getElementById('stage-content');

  // STAGE 2: AVAILABILITY (US-002 & US-003)
  if (c.currentStage === 'Availability') {
    contentArea.innerHTML = `
      <div class="card-header bg-pega flex-between" style="border-radius: 6px 6px 0 0">
        <h3>🔍 Availability & Booking Cost Step</h3>
        <span class="badge badge-gold">Persona: Booking Agent</span>
      </div>
      <div class="card-body">
        <div class="read-only-box">
          <h4>Customer Request Details</h4>
          <div class="confirmation-row"><strong>Movie Name:</strong> <span>${c.movieName}</span></div>
          <div class="confirmation-row"><strong>Show Date:</strong> <span>${c.showDate}</span></div>
          <div class="confirmation-row"><strong>Show Time:</strong> <span>${c.showTime}</span></div>
          <div class="confirmation-row"><strong>Number of Tickets:</strong> <span>${c.numberOfTickets}</span></div>
        </div>

        ${c.seatAvailabilityStatus !== 'Pending' ? `
          <div class="read-only-box" style="border-left: 4px solid var(--pega-primary)">
            <h4>Availability & Cost Result</h4>
            <div class="confirmation-row"><strong>Available Seats Count:</strong> <span>${c.availableSeatsCount}</span></div>
            <div class="confirmation-row"><strong>Seat Availability Status:</strong> <span class="badge ${c.seatAvailabilityStatus === 'Available' ? 'badge-success' : 'badge-danger'}">${c.seatAvailabilityStatus}</span></div>
            <div class="confirmation-row"><strong>Ticket Price:</strong> <span>₹${c.ticketPrice}</span></div>
            <div class="confirmation-row confirmation-total"><strong>Total Cost:</strong> <span>₹${c.totalCost}</span></div>
          </div>
        ` : ''}

        <div class="flex-between margin-top">
          <p class="text-sm text-gray">Booking Agent must verify show capacity and auto-calculate booking cost before proceeding.</p>
          <button class="btn btn-primary" onclick="handleCheckAvailability('${c.caseID}')">Check Availability & Calculate Cost</button>
        </div>
      </div>
    `;
  }

  // STAGE 3: APPROVAL / CUSTOMER CONFIRMATION (US-004 & US-006)
  else if (c.currentStage === 'Approval') {
    if (c.status === 'Resolved-Cancelled') {
      contentArea.innerHTML = `
        <div class="read-only-box" style="border-left: 4px solid #dc2626; background: #fef2f2;">
          <h3 style="color: #dc2626">❌ Booking Cancelled</h3>
          <p>The customer has cancelled this booking request. Workflow has been resolved/terminated. No further booking activity will take place.</p>
        </div>
      `;
      return;
    }

    contentArea.innerHTML = `
      <div class="card-header bg-pega flex-between" style="border-radius: 6px 6px 0 0">
        <h3>📋 Customer Confirmation (US-004 & US-006)</h3>
        <span class="badge badge-info">Persona: Customer</span>
      </div>
      <div class="card-body">
        <div class="confirmation-card">
          <div class="confirmation-header">
            ------------------------------------------<br>
            MOVIE TICKET CONFIRMATION<br>
            ------------------------------------------
          </div>
          <div class="confirmation-row">
            <strong>Movie Name:</strong>
            <span>${c.movieName}</span>
          </div>
          <div class="confirmation-row">
            <strong>Show Timing:</strong>
            <span>${c.showDate}, ${c.showTime}</span>
          </div>
          <div class="confirmation-row">
            <strong>Number of Tickets:</strong>
            <span>${c.numberOfTickets}</span>
          </div>
          <div class="confirmation-row confirmation-total">
            <strong>Total Cost:</strong>
            <span>₹${c.totalCost}</span>
          </div>
          <div class="confirmation-row" style="margin-top: 1rem; border-top: 1px dashed #cbd5e1; padding-top: 0.5rem;">
            <strong>Booking Status:</strong>
            <span class="badge badge-warning">[ Pending Decision ]</span>
          </div>
          <div style="text-align: center; margin-top: 0.5rem; font-size: 0.8rem; color: #64748b;">
            ------------------------------------------
          </div>
        </div>

        <div class="flex-between margin-top" style="max-width: 500px; margin-left: auto; margin-right: auto;">
          <button class="btn btn-danger" onclick="handleCustomerDecision('${c.caseID}', 'Cancelled')">Cancel Booking</button>
          <button class="btn btn-success" onclick="handleCustomerDecision('${c.caseID}', 'Confirmed')">Confirm Booking</button>
        </div>
      </div>
    `;
  }

  // STAGE 4: BOOKING EXECUTION & PAYMENT STEP
  else if (c.currentStage === 'Booking Execution') {
    contentArea.innerHTML = `
      <div class="card-header bg-pega flex-between" style="border-radius: 6px 6px 0 0">
        <h3>💳 Booking Execution - Payment Step</h3>
        <span class="badge badge-gold">Routed Queue: ${c.assignedQueue}</span>
      </div>
      <div class="card-body">
        
        ${c.paymentStatus === 'Failed' ? `
          <div class="read-only-box" style="border-left: 4px solid #dc2626; background: #fef2f2; margin-bottom: 1.25rem;">
            <h4 style="color: #dc2626">⚠️ Payment Failed</h4>
            <p>Payment failed. Your booking has not been confirmed. Please select a payment method and retry.</p>
          </div>
        ` : ''}

        <!-- PAYMENT SCREEN WITH READ-ONLY SUMMARY -->
        <div class="read-only-box">
          <h4 style="border-bottom: 1px solid #cbd5e1; padding-bottom: 0.5rem; margin-bottom: 0.75rem;">Summary of Booking (Read-Only)</h4>
          <div class="confirmation-row"><strong>Movie Name:</strong> <span>${c.movieName}</span></div>
          <div class="confirmation-row"><strong>Show Date:</strong> <span>${c.showDate}</span></div>
          <div class="confirmation-row"><strong>Show Time:</strong> <span>${c.showTime}</span></div>
          <div class="confirmation-row"><strong>Number of Tickets:</strong> <span>${c.numberOfTickets}</span></div>
          <div class="confirmation-row"><strong>Ticket Price:</strong> <span>₹${c.ticketPrice}</span></div>
          <div class="confirmation-row confirmation-total"><strong>Total Cost:</strong> <span>₹${c.totalCost}</span></div>
        </div>

        <form id="payment-form" onsubmit="submitPayment(event, '${c.caseID}')" class="read-only-box" style="background: #ffffff; border-left: 4px solid var(--pega-primary)">
          <h4>Payment Information</h4>
          
          <div class="form-group margin-top">
            <label for="paymentMethodSelect">Payment Method <span class="req">*</span></label>
            <select id="paymentMethodSelect" class="form-control" required>
              <option value="">-- Select Payment Method --</option>
              <option value="UPI">UPI</option>
              <option value="Credit Card">Credit Card</option>
              <option value="Debit Card">Debit Card</option>
              <option value="Net Banking">Net Banking</option>
            </select>
          </div>

          <div class="confirmation-row">
            <strong>Payment Status:</strong>
            <span class="badge ${c.paymentStatus === 'Failed' ? 'badge-danger' : 'badge-warning'}">${c.paymentStatus}</span>
          </div>

          <div class="flex-between margin-top">
            <button type="button" class="btn btn-outline btn-sm" onclick="submitPayment(event, '${c.caseID}', true)">Simulate Failure</button>
            <button type="submit" class="btn btn-success">Pay ₹${c.totalCost} & Complete Booking</button>
          </div>
        </form>

      </div>
    `;
  }

  // STAGE 5: RESOLVED / CUSTOMER NOTIFICATION
  else if (c.currentStage === 'Resolved') {
    contentArea.innerHTML = `
      <div class="card-body">
        <div class="confirmation-card" style="border: 2px solid #059669; max-width: 550px;">
          <div class="confirmation-header" style="color: #047857;">
            ------------------------------------------<br>
                   BOOKING CONFIRMED<br>
            ------------------------------------------
          </div>
          
          <div class="confirmation-row">
            <strong>Ticket ID:</strong>
            <span style="font-family: 'Roboto Mono', monospace; font-weight: 700; color: #0284c7;">${c.ticketID}</span>
          </div>
          <div class="confirmation-row">
            <strong>Movie:</strong>
            <span>${c.movieName}</span>
          </div>
          <div class="confirmation-row">
            <strong>Show Date:</strong>
            <span>${c.showDate}</span>
          </div>
          <div class="confirmation-row">
            <strong>Show Time:</strong>
            <span>${c.showTime}</span>
          </div>
          <div class="confirmation-row">
            <strong>Number of Tickets:</strong>
            <span>${c.numberOfTickets}</span>
          </div>
          <div class="confirmation-row">
            <strong>Seat Numbers:</strong>
            <span style="font-weight: 700; color: #047857;">${c.seatNumbers}</span>
          </div>
          <div class="confirmation-row">
            <strong>Ticket Price:</strong>
            <span>₹${c.ticketPrice}</span>
          </div>
          <div class="confirmation-row confirmation-total">
            <strong>Total Cost:</strong>
            <span>₹${c.totalCost}</span>
          </div>
          <div class="confirmation-row">
            <strong>Payment Method:</strong>
            <span>${c.paymentMethod}</span>
          </div>
          <div class="confirmation-row">
            <strong>Payment Status:</strong>
            <span class="badge badge-success">${c.paymentStatus}</span>
          </div>
          <div class="confirmation-row">
            <strong>Transaction ID:</strong>
            <span style="font-family: 'Roboto Mono', monospace; font-weight: 700;">${c.transactionID}</span>
          </div>
          <div class="confirmation-row">
            <strong>Booking Confirmation Status:</strong>
            <span class="badge badge-success">${c.bookingConfirmationStatus}</span>
          </div>

          <div style="text-align: center; margin-top: 1rem; border-top: 1px dashed #cbd5e1; padding-top: 0.75rem; font-weight: 700; color: #047857;">
            "Your movie ticket booking has been successfully confirmed."
          </div>
          <div style="text-align: center; margin-top: 0.25rem; font-size: 0.8rem; color: #64748b;">
            ------------------------------------------
          </div>
        </div>
      </div>
    `;
  }
}

// US-001: Submit Booking Request
async function handleCreateCase(e) {
  e.preventDefault();

  const movieName = document.getElementById('movieName').value;
  const showDate = document.getElementById('showDate').value;
  const showTime = document.getElementById('showTime').value;
  const numberOfTickets = document.getElementById('numberOfTickets').value;

  try {
    const res = await fetch('/api/cases', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ movieName, showDate, showTime, numberOfTickets })
    });

    const data = await res.json();
    if (!data.success) {
      alert('Validation Error:\n' + data.errors.join('\n'));
      return;
    }

    document.getElementById('create-case-form').reset();
    document.getElementById('showDate').disabled = true;
    document.getElementById('showTime').disabled = true;

    selectCase(data.case.caseID);
  } catch (err) {
    console.error('Error creating case:', err);
  }
}

// US-002 & US-003: Check Availability & Cost Calculation
async function handleCheckAvailability(caseID) {
  try {
    const res = await fetch(`/api/cases/${caseID}/check-availability`, { method: 'POST' });
    const data = await res.json();

    if (!data.success) {
      alert('Availability Check Failed:\n' + data.errors.join('\n'));
      return;
    }

    selectCase(caseID);
  } catch (err) {
    console.error('Error checking availability:', err);
  }
}

// US-004: Customer Decision
async function handleCustomerDecision(caseID, decision) {
  try {
    const res = await fetch(`/api/cases/${caseID}/customer-confirmation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision })
    });

    const data = await res.json();
    selectCase(caseID);
    loadWorkQueues();
  } catch (err) {
    console.error('Error recording decision:', err);
  }
}

// Submit Payment Step
async function submitPayment(e, caseID, forceFail = false) {
  if (e && e.preventDefault) e.preventDefault();

  const paymentMethodSelect = document.getElementById('paymentMethodSelect');
  const paymentMethod = paymentMethodSelect ? paymentMethodSelect.value : 'UPI';

  if (!forceFail && (!paymentMethod || paymentMethod === '')) {
    alert('Payment Method is required.');
    return;
  }

  try {
    const res = await fetch(`/api/cases/${caseID}/process-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paymentMethod: forceFail ? 'UPI' : paymentMethod, forceFail })
    });

    const data = await res.json();
    if (!data.success) {
      alert('Payment Failed:\n' + data.errors.join('\n'));
    }

    selectCase(caseID);
    loadWorkQueues();
    loadCorrespondence();
  } catch (err) {
    console.error('Error processing payment:', err);
  }
}

// Work Queues Loader
async function loadWorkQueues() {
  try {
    const res = await fetch('/api/workqueues');
    const wq = await res.json();

    const pCount = wq.PremiumShowQueue.length;
    const sCount = wq.StandardShowQueue.length;

    document.getElementById('premium-count').textContent = `${pCount} Cases`;
    document.getElementById('standard-count').textContent = `${sCount} Cases`;
    document.getElementById('wq-count').textContent = pCount + sCount;

    document.getElementById('premium-queue-list').innerHTML = pCount === 0
      ? '<div class="text-sm text-gray">Queue is empty</div>'
      : wq.PremiumShowQueue.map(c => `
          <div class="queue-item flex-between">
            <div>
              <strong>${c.caseID}</strong> - ${c.movieName} (${c.numberOfTickets} tickets)
              <div class="text-xs text-gray">Status: ${c.status} | Show: ${c.showDate} ${c.showTime}</div>
            </div>
            <button class="btn btn-sm btn-primary" onclick="selectCase('${c.caseID}'); switchTab('user-portal');">Process Payment</button>
          </div>
        `).join('');

    document.getElementById('standard-queue-list').innerHTML = sCount === 0
      ? '<div class="text-sm text-gray">Queue is empty</div>'
      : wq.StandardShowQueue.map(c => `
          <div class="queue-item flex-between">
            <div>
              <strong>${c.caseID}</strong> - ${c.movieName} (${c.numberOfTickets} tickets)
              <div class="text-xs text-gray">Status: ${c.status} | Show: ${c.showDate} ${c.showTime}</div>
            </div>
            <button class="btn btn-sm btn-primary" onclick="selectCase('${c.caseID}'); switchTab('user-portal');">Process Payment</button>
          </div>
        `).join('');
  } catch (err) {
    console.error('Error loading workqueues:', err);
  }
}

// Correspondence Loader
async function loadCorrespondence() {
  try {
    const res = await fetch('/api/correspondence');
    const logs = await res.json();

    document.getElementById('corr-count').textContent = logs.length;

    const container = document.getElementById('correspondence-container');
    if (logs.length === 0) {
      container.innerHTML = '<div class="empty-state"><h4>No Correspondence Sent Yet</h4><p>Complete a booking case to trigger customer correspondence notification.</p></div>';
      return;
    }

    container.innerHTML = logs.map(corr => `
      <div class="corr-card">
        <div class="corr-header">
          <span>📨 Case Notification: ${corr.caseID}</span>
          <span>Recipient: ${corr.recipient}</span>
        </div>
        <div class="corr-body">
          <pre class="corr-pre">${corr.formattedMessage}</pre>
        </div>
      </div>
    `).join('');
  } catch (err) {
    console.error('Error loading correspondence:', err);
  }
}

// SLA Dashboard Renderer
async function renderSLADashboard(providedCases) {
  let cases = providedCases;
  if (!cases) {
    const res = await fetch('/api/cases');
    cases = await res.json();
  }

  const tbody = document.getElementById('sla-table-body');
  if (cases.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" class="text-center p-3 text-gray">No active cases to track SLA.</td></tr>';
    return;
  }

  tbody.innerHTML = cases.map(c => {
    let slaBadgeClass = 'badge-success';
    if (c.slaStatus.includes('GOAL MISSED')) slaBadgeClass = 'badge-warning';
    if (c.slaStatus.includes('DEADLINE MISSED')) slaBadgeClass = 'badge-danger';

    return `
      <tr>
        <td style="font-family: 'Roboto Mono', monospace; font-weight: 700;">${c.caseID}</td>
        <td>${c.movieName}</td>
        <td>${c.currentStage}</td>
        <td><span class="badge badge-info">${c.status}</span></td>
        <td>${c.simulatedSlaDays} Days</td>
        <td><strong>${c.urgency}</strong></td>
        <td><span class="badge ${slaBadgeClass}">${c.slaStatus}</span></td>
        <td>
          <button class="btn btn-sm btn-outline" onclick="simulateSLA('${c.caseID}', 1)">+1 Day SLA</button>
        </td>
      </tr>
    `;
  }).join('');
}

// Simulate SLA
async function simulateSLA(caseID, addDays) {
  try {
    await fetch(`/api/cases/${caseID}/simulate-sla`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ addDays })
    });
    loadCases();
    if (currentCase && currentCase.caseID === caseID) {
      selectCase(caseID);
    }
  } catch (err) {
    console.error('Error simulating SLA:', err);
  }
}

// DevStudio Inspector
function renderDevStudio() {
  document.getElementById('dev-movies-json').textContent = JSON.stringify(moviesData, null, 2);
  document.getElementById('dev-shows-json').textContent = JSON.stringify(showsData, null, 2);
}

// Reset System
async function resetSystem() {
  if (!confirm('Are you sure you want to reset all cases and data to seed state?')) return;
  try {
    await fetch('/api/reset', { method: 'POST' });
    currentCase = null;
    document.getElementById('stage-content').innerHTML = `
      <div class="empty-state">
        <h4>System Reset Complete</h4>
        <p>Create a new Movie Ticket Request using the panel on the left.</p>
      </div>
    `;
    initData();
    loadCases();
    loadWorkQueues();
    loadCorrespondence();
  } catch (err) {
    console.error('Error resetting system:', err);
  }
}
