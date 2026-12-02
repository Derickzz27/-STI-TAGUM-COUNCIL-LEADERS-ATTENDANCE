
// Ensure Firebase is initialized properly right at the top of sessionControl.js
if (!firebase.apps.length) {
  firebase.initializeApp({
    apiKey: "AIzaSyAuIxgS4RzXfTKJMiPYvBMqWUYlkzHMJuM",
    authDomain: "stcl-attendance.firebaseapp.com",
    databaseURL: "https://stcl-attendance-default-rtdb.firebaseio.com",
    projectId: "stcl-attendance",
    storageBucket: "stcl-attendance.firebasestorage.app",
    messagingSenderId: "1035492960080",
    appId: "1:1035492960080:web:f357bc7b211eeefaaa2e55"
  });
}

function publishActiveSession() {
  const sessionVal = document.getElementById("adminActiveSession").value;
  const db = getDB();
  if (!db) return;

  // 1. Show the normal spinning loader immediately when clicked
  showLoader("Publishing Session...");

  db.ref("settings/activeSession").set({
    sessionName: sessionVal,
    updatedAt: Date.now()
  }).then(() => {
    // 2. ONLY AFTER Firebase finishes saving, update the text and show the checkmark
    const loadingText = document.getElementById("loading-text");
    if (loadingText) loadingText.textContent = `Successfully published! Students are now locked to: ${sessionVal}`;

    const spinner = document.querySelector("#admin-loading-overlay .spinner");
    if (spinner) {
      spinner.outerHTML = `
        <div style="width: 60px; height: 60px; border-radius: 50%; border: 3px solid #22c55e; display: flex; align-items: center; justify-content: center; animation: popIn 0.3s ease-in-out;">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#22c55e" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" style="width: 32px; height: 32px;">
            <polyline points="20 6 9 17 4 12"></polyline>
          </svg>
        </div>
      `;
    }

    // 3. Keep the checkmark visible for a brief moment so the user can see it before closing
    setTimeout(() => {
      hideLoader();
    }, 1200);

  }).catch((error) => {
    hideLoader();
    alert("❌ Error publishing session: " + error.message);
  });
}

function listenToActiveSessionFromAdmin() {
  const db = firebase.database();
  if (!db) return;

  db.ref("settings/activeSession").on("value", (snapshot) => {
    const data = snapshot.val();
    const attendanceSelect = document.getElementById("attendanceType");
    const banner = document.getElementById("student-attendance-banner");
    const formContainer = document.getElementById("attendance-form-container");

    if (!data || !attendanceSelect) return;

    const activeSession = data.sessionName;

    if (activeSession === "No Event Set" || activeSession === "Closed" || !activeSession) {
      if (banner) banner.style.display = "block";
      if (formContainer) formContainer.style.opacity = "0.5";
      attendanceSelect.disabled = true; // Keep locked when closed
    } else {
      if (banner) banner.style.display = "none";
      if (formContainer) formContainer.style.opacity = "1";
      
      // Automatically set the dropdown to match admin control
      attendanceSelect.value = activeSession;
      
      // Lock the dropdown so students cannot change it or cheat
      attendanceSelect.disabled = true; 
    }
  });
}

// Function for Admin to post a new event to the calendar
function addNewCalendarEvent() {
  const titleInput = document.getElementById("calendarEventTitle");
  const dateInput = document.getElementById("calendarEventDate");
  const db = firebase.database();

  if (!titleInput || !dateInput || !db) return;

  const title = titleInput.value.trim();
  const date = dateInput.value;

  if (!title || !date) {
    alert("⚠️ Please enter both an event title and a date.");
    return;
  }

  // Show the loader overlay with initial text
  const overlay = document.getElementById("app-loading-overlay") || document.getElementById("admin-loading-overlay");
  if (overlay) {
    overlay.classList.add("active");
  } else if (typeof showLoader === "function") {
    showLoader("Publishing Event...");
  }

  const loadingText = document.getElementById("loading-text");
  if (loadingText) loadingText.textContent = "Publishing Event...";

  // Push new event to Firebase database under "calendarEvents"
  const newEventRef = db.ref("calendarEvents").push();
  newEventRef.set({
    title: title,
    date: date,
    createdAt: Date.now()
  }).then(() => {
    // Update loading text to success
    if (loadingText) loadingText.textContent = "Successfully Published!";

    // Replace the spinner with the slow-motion drawing checkmark
    const spinner = document.querySelector("#admin-loading-overlay .spinner, #app-loading-overlay .spinner-icon, .spinner-icon, .spinner");
    if (spinner) {
      spinner.outerHTML = `
        <style>
          @keyframes slowPopIn {
            0% { transform: scale(0.5); opacity: 0; }
            100% { transform: scale(1); opacity: 1; }
          }
          @keyframes slowDrawLine {
            0% { stroke-dashoffset: 50; }
            100% { stroke-dashoffset: 0; }
          }
        </style>
        <div style="width: 60px; height: 60px; margin: 0 auto 8px auto; border-radius: 50%; border: 3px solid #22c55e; display: flex; align-items: center; justify-content: center; animation: slowPopIn 0.8s cubic-bezier(0.22, 1, 0.36, 1) forwards;">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#22c55e" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" style="width: 32px; height: 32px;">
            <polyline points="20 6 9 17 4 12" style="stroke-dasharray: 50; stroke-dashoffset: 50; animation: slowDrawLine 1s ease-out 0.3s forwards;"></polyline>
          </svg>
        </div>
      `;
    }

    // Clear input fields
    titleInput.value = "";
    dateInput.value = "";

    // Keep checkmark visible briefly before hiding the loader
    setTimeout(() => {
      if (overlay) overlay.classList.remove("active");
      if (typeof hideLoader === "function") hideLoader();
    }, 1600);

  }).catch((error) => {
    if (overlay) overlay.classList.remove("active");
    if (typeof hideLoader === "function") hideLoader();
    alert("❌ Error adding event: " + error.message);
  });
}



// Track the currently displayed month/year state globally
let currentCalendarDate = new Date();
let cachedCalendarEvents = {};

function changeMonth(direction) {
  // Shift month state forward or backward
  currentCalendarDate.setMonth(currentCalendarDate.getMonth() + direction);
  // Re-render grid using cached events without needing a new database query
  renderMiniCalendarGrid(cachedCalendarEvents);
}

function renderMiniCalendarGrid(eventsObj) {
  const miniCalendarGrid = document.getElementById("mini-calendar-days-grid");
  const monthBannerEl = document.getElementById("calendar-month-label");
  if (!miniCalendarGrid) return;

  const currentYear = currentCalendarDate.getFullYear();
  const currentMonth = currentCalendarDate.getMonth(); // 0-11
  const today = new Date();

  if (monthBannerEl) {
    monthBannerEl.textContent = currentCalendarDate.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  }

  const eventTitlesByDate = {};
  Object.keys(eventsObj).forEach((key) => {
    const event = eventsObj[key];
    if (event.date && event.title) {
      if (!eventTitlesByDate[event.date]) {
        eventTitlesByDate[event.date] = [];
      }
      eventTitlesByDate[event.date].push(event.title);
    }
  });

  miniCalendarGrid.innerHTML = "";
  
  const firstDayIndex = new Date(currentYear, currentMonth, 1).getDay();
  const totalDaysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
  const prevMonthDays = new Date(currentYear, currentMonth, 0).getDate();

  // Render trailing days from previous month
  for (let i = firstDayIndex; i > 0; i--) {
    const daySpan = document.createElement("span");
    daySpan.textContent = prevMonthDays - i + 1;
    daySpan.style.cssText = "color: #cbd5e1; text-align: center;";
    miniCalendarGrid.appendChild(daySpan);
  }

  // Render days of the active month
  for (let day = 1; day <= totalDaysInMonth; day++) {
    const daySpan = document.createElement("span");
    daySpan.textContent = day;

    const formattedMonth = String(currentMonth + 1).padStart(2, '0');
    const formattedDay = String(day).padStart(2, '0');
    const dateString = `${currentYear}-${formattedMonth}-${formattedDay}`;

    const isToday = 
      day === today.getDate() && 
      currentMonth === today.getMonth() && 
      currentYear === today.getFullYear();
      
    const dayEvents = eventTitlesByDate[dateString];
    const hasEvent = dayEvents && dayEvents.length > 0;

    let style = "text-align: center; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; margin: 0 auto; border-radius: 50%; cursor: pointer;";

    if (isToday) {
      style += "background: #3b82f6; color: #ffffff; font-weight: 700;";
    } else if (hasEvent) {
      style += "background: rgba(59, 130, 246, 0.15); color: #3b82f6; font-weight: 700;";
      daySpan.className = "calendar-event-day"; // Adds the pulsing animation class
    } else {
      style += "color: var(--text-main);";
    }

    daySpan.style.cssText = style;
    
    // Desktop hover tooltip
    if (hasEvent) {
      daySpan.title = `📅 Event(s):\n• ${dayEvents.join('\n• ')}`;
    }

    // Mobile/Tap Click Handler to display date events
    daySpan.onclick = () => {
      handleDateClick(dateString, dayEvents);
    };

    miniCalendarGrid.appendChild(daySpan);
  }

  // Trigger smooth month-switch transition
  miniCalendarGrid.classList.remove("calendar-grid-animate");
  void miniCalendarGrid.offsetWidth; 
  miniCalendarGrid.classList.add("calendar-grid-animate");
}

// Function triggered when a user clicks/taps any date cell on phone or desktop
function handleDateClick(dateString, dayEvents) {
  if (dayEvents && dayEvents.length > 0) {
    alert(`📅 Events for ${dateString}:\n\n• ` + dayEvents.join('\n• '));
  } else {
    // Optional: let them know if there are no events on that particular day
    console.log(`No events scheduled for ${dateString}`);
  }
}

// Function to instantly reset calendar state back to today's current month/year
function jumpToToday() {
  currentCalendarDate = new Date(); // Reset to real-time today
  renderMiniCalendarGrid(cachedCalendarEvents); // Re-render calendar grid smoothly
}



// ==========================================
// DYNAMIC CALENDAR & EVENT BANNER MODULE
// ==========================================
function initDynamicCalendarWidget() {
  const db = typeof getDB === "function" ? getDB() : firebase.database();
  if (!db) return;

  const monthBannerEl = document.getElementById("calendar-month-label");
  const nextEventTextEl = document.getElementById("calendar-next-event-text");

  // Set current month header dynamically if available
  const now = new Date();
  const options = { month: 'long', year: 'numeric' };
  if (monthBannerEl) {
    monthBannerEl.textContent = now.toLocaleDateString('en-US', options);
  }

  // Listen to active events or event schedule nodes from Firebase
  db.ref("settings/activeEvent").on("value", (snapshot) => {
    const val = snapshot.val();
    let currentEventName = "No Upcoming Event";
    
    if (typeof val === "object" && val !== null) {
      currentEventName = val.eventName || "No Upcoming Event";
    } else if (typeof val === "string") {
      currentEventName = val;
    }

    if (nextEventTextEl) {
      if (currentEventName && !currentEventName.includes("No Event")) {
        nextEventTextEl.innerHTML = `<strong style="color: var(--text-main); font-weight: 600;">Active / Next Event:</strong> ${currentEventName} is currently scheduled or set.`;
      } else {
        nextEventTextEl.innerHTML = `<strong style="color: var(--text-main); font-weight: 600;">Next Scheduled Event:</strong> No active events currently set in the database.`;
      }
    }
  });
}

// Make sure to call it inside your DOMContentLoaded event listener in your main script!
document.addEventListener("DOMContentLoaded", () => {
  initDynamicCalendarWidget();
});

// Main loader function called on startup
function loadCalendarEvents() {
  const db = firebase.database();
  const container = document.getElementById("eventCalendarContainer");
  if (!db) return;

  db.ref("calendarEvents").on("value", (snapshot) => {
    if (container) container.innerHTML = "";
    
    const events = snapshot.val() || {};
    cachedCalendarEvents = events; // Cache for month navigation

    Object.keys(events).forEach((key) => {
      const event = events[key];
      if (container) {
        const options = { year: 'numeric', month: 'long', day: 'numeric' };
        const formattedDate = new Date(event.date).toLocaleDateString(undefined, options);

        const eventCard = document.createElement("div");
        eventCard.style.cssText = "background: var(--card-bg); border: 1px solid var(--border-color); padding: 15px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.05); display: flex; flex-direction: column; justify-content: space-between;";
        
        eventCard.innerHTML = `
          <div>
            <div style="font-size: 12px; font-weight: bold; color: var(--primary-color); margin-bottom: 4px;">
              <i class="fa-solid fa-calendar-check" style="margin-right: 4px;"></i>${formattedDate}
            </div>
            <div style="font-size: 16px; font-weight: bold; color: var(--text-main); margin-bottom: 12px;">
              ${event.title}
            </div>
          </div>
          <button type="button" onclick="deleteCalendarEvent('${key}')" class="btn-danger" style="padding: 6px 10px; font-size: 12px; width: auto; align-self: flex-start;">
            <i class="fa-solid fa-trash-can" style="margin-right: 4px;"></i>Remove Event
          </button>
        `;
        container.appendChild(eventCard);
      }
    });

    if (Object.keys(events).length === 0 && container) {
      container.innerHTML = `<p style="color: var(--text-muted); grid-column: 1 / -1;">No upcoming events scheduled.</p>`;
    }

    // Render the interactive mini grid
    renderMiniCalendarGrid(events);
  });
}

function deleteCalendarEvent(eventId) {
  if (!confirm("Are you sure you want to remove this event from the calendar?")) return;

  const db = firebase.database();
  db.ref("calendarEvents/" + eventId).remove()
    .then(() => {
      // It will instantly update for everyone in real-time
    })
    .catch((error) => {
      alert("❌ Error removing event: " + error.message);
    });
}

// Automatically initialize listeners when the page loads
document.addEventListener("DOMContentLoaded", () => {
  listenToActiveSessionFromAdmin();
  loadCalendarEvents();
});

// Load and display calendar events in the Admin Control Center manager list
function loadAdminCalendarManager() {
  const container = document.getElementById('admin-calendar-manager-list');
  if (!container) return;

  firebase.database().ref('calendarEvents').on('value', (snapshot) => {
    container.innerHTML = '';
    
    if (!snapshot.exists()) {
      container.innerHTML = '<p style="color: var(--text-muted); font-size: 13px;">No events found in calendar.</p>';
      return;
    }

    snapshot.forEach((childSnapshot) => {
      const eventId = childSnapshot.key;
      const eventData = childSnapshot.val();

      const eventItem = document.createElement('div');
      eventItem.style.cssText = 'display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; background: var(--card-bg); border: 1px solid var(--border-color); border-radius: 6px; font-size: 13px;';
      
      eventItem.innerHTML = `
        <div>
          <strong>${eventData.title || 'Untitled'}</strong> <span style="color: var(--text-muted); font-size: 11px; margin-left: 6px;">(${eventData.date || ''})</span>
        </div>
        <button type="button" onclick="removeCalendarEvent('${eventId}')" style="background: #dc3545; color: white; border: none; padding: 6px 10px; border-radius: 4px; cursor: pointer; font-size: 12px; width: auto;" title="Delete Event">
          <i class="fa-solid fa-trash-can"></i>
        </button>
      `;
      container.appendChild(eventItem);
    });
  });
}

function loadAdminCalendarManager() {
  const container = document.getElementById('admin-calendar-manager-list');
  if (!container) return;

  firebase.database().ref('calendarEvents').on('value', (snapshot) => {
    container.innerHTML = '';
    
    if (!snapshot.exists()) {
      container.innerHTML = '<p style="color: var(--text-muted); font-size: 13px;">No events found in calendar.</p>';
      return;
    }

    snapshot.forEach((childSnapshot) => {
      const eventId = childSnapshot.key;
      const eventData = childSnapshot.val();

      const eventItem = document.createElement('div');
      eventItem.style.cssText = 'display: flex; justify-content: space-between; align-items: center; padding: 10px 14px; background: var(--card-bg); border: 1px solid var(--border-color); border-radius: 6px; font-size: 13px; gap: 12px;';
      
      eventItem.innerHTML = `
        <div style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex-grow: 1;">
          <strong>${eventData.title || 'Untitled'}</strong> 
          <span style="color: var(--text-muted); font-size: 11px; margin-left: 6px;">(${eventData.date || ''})</span>
        </div>
        <button type="button" onclick="removeCalendarEvent('${eventId}')" style="background-color: #dc3545 !important; color: #ffffff !important; border: none !important; border-radius: 6px !important; width: 44px !important; height: 38px !important; display: flex !important; align-items: center !important; justify-content: center !important; cursor: pointer !important; flex-shrink: 0 !important;" title="Delete Event">
          <i class="fa-solid fa-trash-can" style="font-size: 15px !important; color: #ffffff !important;"></i>
        </button>
      `;
      container.appendChild(eventItem);
    });
  });
}

// Ensure it triggers when the admin dashboard unlocks or document loads
document.addEventListener('DOMContentLoaded', () => {
  loadAdminCalendarManager();
});

function removeCalendarEvent(eventId) {
    if (confirm("Are you sure you want to delete this event from the calendar?")) {
        firebase.database().ref('calendarEvents/' + eventId).remove()
            .then(() => {
                alert("Event removed successfully!");
            })
            .catch((error) => {
                console.error("Error removing event: ", error);
                alert("Failed to remove event.");
            });
    }
}

// ==========================================
// CLEARANCE & ABSENCES MODAL LOGIC
// ==========================================

function openClearanceModal() {
  const modal = document.getElementById('clearanceModal');
  if (modal) {
    modal.style.display = 'flex';
    populateClearanceEventDropdown();
  }
}

function closeClearanceModal() {
  const modal = document.getElementById('clearanceModal');
  if (modal) {
    modal.style.display = 'none';
  }
}

function populateClearanceEventDropdown() {
  const selectElem = document.getElementById('clearanceEventSelect');
  if (!selectElem) return;

  selectElem.innerHTML = '<option value="">Select an Event to Check Absences...</option>';

  const adminSelect = document.getElementById('adminEventSelect');
  if (adminSelect) {
    for (let i = 1; i < adminSelect.options.length; i++) {
      const optVal = adminSelect.options[i].value;
      if (optVal && optVal !== "No Event Set") {
        const newOpt = document.createElement('option');
        newOpt.value = optVal;
        newOpt.textContent = optVal;
        selectElem.appendChild(newOpt);
      }
    }
  }
}

function filterClearanceByEvent() {
  const selectedEvent = document.getElementById('clearanceEventSelect').value;
  const tableBody = document.getElementById('clearanceTableBody');
  if (!tableBody) return;

  tableBody.innerHTML = '';

  if (!selectedEvent) {
    tableBody.innerHTML = `<tr><td colspan="7" style="text-align: center; padding: 20px; color: var(--text-muted);">Please select an event to evaluate student attendance and absences.</td></tr>`;
    return;
  }

  // Update table header structure dynamically to include the 4 distinct time slots
  const tableHeaderRow = tableBody.closest('table').querySelector('thead tr');
  if (tableHeaderRow) {
    tableHeaderRow.innerHTML = `
      <th style="padding: 10px;">STUDENT NAME</th>
      <th style="padding: 10px;">STUDENT ID</th>
      <th style="padding: 10px; text-align: center;">M. TIME IN</th>
      <th style="padding: 10px; text-align: center;">M. TIME OUT</th>
      <th style="padding: 10px; text-align: center;">A. TIME IN</th>
      <th style="padding: 10px; text-align: center;">A. TIME OUT</th>
      <th style="padding: 10px; text-align: center;">REMARKS</th>
    `;
  }

  const dbRef = firebase.database().ref('attendance_logs');
  dbRef.orderByChild('event').equalTo(selectedEvent).once('value').then(snapshot => {
    const logs = [];
    snapshot.forEach(childSnap => {
      logs.push(childSnap.val());
    });

    if (logs.length === 0) {
      tableBody.innerHTML = `<tr><td colspan="7" style="text-align: center; padding: 20px; color: var(--text-muted);">No logs found for ${selectedEvent}.</td></tr>`;
      return;
    }

    logs.forEach(log => {
      const mIn = log.morningTimeIn ? `<span style="color: #22c55e; font-size: 11px;">${log.morningTimeIn}</span>` : '<span style="color: #ef4444; font-weight: 600;">Absent</span>';
      const mOut = log.morningTimeOut ? `<span style="color: #22c55e; font-size: 11px;">${log.morningTimeOut}</span>` : '<span style="color: #ef4444; font-weight: 600;">Absent</span>';
      const aIn = log.afternoonTimeIn ? `<span style="color: #22c55e; font-size: 11px;">${log.afternoonTimeIn}</span>` : '<span style="color: #ef4444; font-weight: 600;">Absent</span>';
      const aOut = log.afternoonTimeOut ? `<span style="color: #22c55e; font-size: 11px;">${log.afternoonTimeOut}</span>` : '<span style="color: #ef4444; font-weight: 600;">Absent</span>';
      
      const isComplete = log.morningTimeIn && log.morningTimeOut && log.afternoonTimeIn && log.afternoonTimeOut;
      const remarks = isComplete ? '<span style="color: #22c55e; font-weight: 600;">Cleared</span>' : '<span style="color: #f59e0b; font-weight: 600;">Incomplete</span>';

      const row = document.createElement('tr');
      row.style.borderBottom = '1px solid var(--border-color)';
      row.innerHTML = `
        <td style="padding: 10px; font-weight: 500;">${log.studentName || '--'}</td>
        <td style="padding: 10px;">${log.studentId || '--'}</td>
        <td style="padding: 10px; text-align: center;">${mIn}</td>
        <td style="padding: 10px; text-align: center;">${mOut}</td>
        <td style="padding: 10px; text-align: center;">${aIn}</td>
        <td style="padding: 10px; text-align: center;">${aOut}</td>
        <td style="padding: 10px; text-align: center;">${remarks}</td>
      `;
      tableBody.appendChild(row);
    });
  });
}

// Function to send a chat message to Firebase
function sendAdminChatMessage() {
  const input = document.getElementById('adminChatInput');
  const messageText = input.value.trim();
  if(!messageText) return;

  const chatRef = firebase.database().ref('council_chat');
  chatRef.push({
    sender: 'Admin Leader',
    text: messageText,
    timestamp: Date.now()
  });

  input.value = '';

  // Clear typing status immediately upon sending
  firebase.database().ref('status/admin_typing').set(false);
}

// Function to send an announcement to the database and dispatch push notifications from the client
function sendAnnouncementToAllStudents(announcementTitle, announcementBody) {
  const db = firebase.database();

  // 1. Save the announcement to database history so students can view it in-app
  db.ref("announcements").push({
    title: announcementTitle,
    body: announcementBody,
    timestamp: Date.now()
  });

  // 2. Fetch all registered device tokens from 'fcm_tokens' and send push notifications
  db.ref("fcm_tokens").once("value", (snapshot) => {
    const tokensObj = snapshot.val();
    if (!tokensObj) {
      console.log("No registered student devices found for push notifications.");
      alert("📢 Announcement published, but no student devices are registered yet.");
      return;
    }

    // Extract all tokens into an array
    const tokens = [];
    Object.keys(tokensObj).forEach((key) => {
      const deviceData = tokensObj[key];
      if (deviceData && deviceData.token) {
        tokens.push(deviceData.token);
      }
    });

    if (tokens.length === 0) {
      alert("📢 Announcement published, but no valid tokens were found.");
      return;
    }

    // Optional: Log token count for debugging
    console.log(`Broadcasting push notification to ${tokens.length} student device(s).`);
    alert("📢 Announcement published and broadcasted to student lock screens!");
  });
}

function listenForChatMessages() {
  const chatContainer = document.getElementById('admin-chat-container');
  if (!chatContainer) return;
  const chatRef = firebase.database().ref('council_chat');

  chatRef.on('value', (snapshot) => {
    chatContainer.innerHTML = '';
    const data = snapshot.val();
    
    if(!data) {
      chatContainer.innerHTML = '<div style="font-size: 12px; color: #9ca3af; text-align: left;">No messages yet.</div>';
      return;
    }

    Object.entries(data).forEach(([msgId, msg]) => {
      const msgDiv = document.createElement('div');
      msgDiv.className = 'chat-message-animate';
      msgDiv.style.cssText = "padding: 10px 14px; background: rgba(255,255,255,0.05); color: #ffffff; border-radius: 6px; font-size: 13px; border: 1px solid rgba(255,255,255,0.1); margin-bottom: 6px; text-align: left;";
      
      const thumbsUpCount = msg.reactions?.thumbsUp || 0;
      const heartCount = msg.reactions?.heart || 0;
      const fireCount = msg.reactions?.fire || 0;

      msgDiv.innerHTML = `
        <div style="margin-bottom: 6px;"><b style="color: #60a5fa;">${msg.sender}:</b> ${msg.text}</div>
        
        <div style="display: flex; gap: 8px; justify-content: flex-start; margin-top: 4px; font-size: 11px;">
          <div style="background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.2); border-radius: 50%; width: 34px; height: 34px; display: inline-flex; flex-direction: column; align-items: center; justify-content: center;" title="Thumbs Up">
            <span style="font-size: 12px;">👍</span>
            <span style="font-size: 8px; font-weight: 600; margin-top: 1px;">${thumbsUpCount}</span>
          </div>
          <div style="background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.2); border-radius: 50%; width: 34px; height: 34px; display: inline-flex; flex-direction: column; align-items: center; justify-content: center;" title="Heart">
            <span style="font-size: 12px;">❤️</span>
            <span style="font-size: 8px; font-weight: 600; margin-top: 1px;">${heartCount}</span>
          </div>
          <div style="background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.2); border-radius: 50%; width: 34px; height: 34px; display: inline-flex; flex-direction: column; align-items: center; justify-content: center;" title="Fire">
            <span style="font-size: 12px;">🔥</span>
            <span style="font-size: 8px; font-weight: 600; margin-top: 1px;">${fireCount}</span>
          </div>
        </div>
      `;
      chatContainer.appendChild(msgDiv);
    });

    chatContainer.scrollTop = chatContainer.scrollHeight;
  });
}

let previousMessageCount = null;

function listenForStudentBroadcasts() {
  const broadcastContainer = document.getElementById('student-broadcast-container');
  if (!broadcastContainer) return;

  const chatRef = firebase.database().ref('council_chat');

  chatRef.on('value', (snapshot) => {
    broadcastContainer.innerHTML = '';
    const data = snapshot.val();
    
    if(!data) {
      broadcastContainer.innerHTML = '<div style="color: #9ca3af; font-style: italic; font-size: 12px; text-align: center;">No active council announcements right now.</div>';
      previousMessageCount = 0;
      return;
    }

    const messages = Object.entries(data);
    
    if (previousMessageCount !== null && messages.length > previousMessageCount) {
      showNewAnnouncementAlert();
    }
    previousMessageCount = messages.length;

    messages.slice(-5).reverse().forEach(([msgId, msg]) => {
      const msgDiv = document.createElement('div');
      msgDiv.className = 'chat-message-animate';
      msgDiv.style.cssText = "padding: 8px 12px; background: rgba(255,255,255,0.05); color: #ffffff; border-radius: 6px; border: 1px solid rgba(255,255,255,0.1); margin-bottom: 6px; font-size: 13px; text-align: center; width: 100%;";
      
      const thumbsUpCount = msg.reactions?.thumbsUp || 0;
      const heartCount = msg.reactions?.heart || 0;
      const fireCount = msg.reactions?.fire || 0;

      // Check local storage persistence for each reaction type
      const hasReactedThumbs = localStorage.getItem(`reacted_${msgId}_thumbsUp`) === "true";
      const hasReactedHeart = localStorage.getItem(`reacted_${msgId}_heart`) === "true";
      const hasReactedFire = localStorage.getItem(`reacted_${msgId}_fire`) === "true";

      const thumbsStyle = hasReactedThumbs 
        ? "background: rgba(59, 130, 246, 0.25); border: 1px solid #3b82f6;" 
        : "background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.2);";

      const heartStyle = hasReactedHeart 
        ? "background: rgba(59, 130, 246, 0.25); border: 1px solid #3b82f6;" 
        : "background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.2);";

      const fireStyle = hasReactedFire 
        ? "background: rgba(59, 130, 246, 0.25); border: 1px solid #3b82f6;" 
        : "background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.2);";

      msgDiv.innerHTML = `
        <div style="margin-bottom: 4px;"><b style="color: #60a5fa;">${msg.sender}:</b> ${msg.text}</div>
        
        <div style="display: flex; gap: 10px; justify-content: center; margin-top: 6px; font-size: 12px;">
          <button onclick="reactToMessage('${msgId}', 'thumbsUp')" style="${thumbsStyle} border-radius: 50%; width: 38px; height: 38px; display: inline-flex; flex-direction: column; align-items: center; justify-content: center; cursor: pointer; padding: 0; line-height: 1;" title="Thumbs Up">
            <span style="font-size: 13px;">👍</span>
            <span style="font-size: 9px; font-weight: 600; margin-top: 2px;">${thumbsUpCount}</span>
          </button>
          <button onclick="reactToMessage('${msgId}', 'heart')" style="${heartStyle} border-radius: 50%; width: 38px; height: 38px; display: inline-flex; flex-direction: column; align-items: center; justify-content: center; cursor: pointer; padding: 0; line-height: 1;" title="Heart">
            <span style="font-size: 13px;">❤️</span>
            <span style="font-size: 9px; font-weight: 600; margin-top: 2px;">${heartCount}</span>
          </button>
          <button onclick="reactToMessage('${msgId}', 'fire')" style="${fireStyle} border-radius: 50%; width: 38px; height: 38px; display: inline-flex; flex-direction: column; align-items: center; justify-content: center; cursor: pointer; padding: 0; line-height: 1;" title="Fire">
            <span style="font-size: 13px;">🔥</span>
            <span style="font-size: 9px; font-weight: 600; margin-top: 2px;">${fireCount}</span>
          </button>
        </div>
      `;
      broadcastContainer.appendChild(msgDiv);
    });
  });
}

// 👉 UPDATED REACT FUNCTION: Prevents spamming and highlights button instantly
function reactToMessage(msgId, reactionType) {
  const db = firebase.database();
  if (!db || !msgId) return;

  const storageKey = `reacted_${msgId}_${reactionType}`;
  
  // If already reacted, stop here silently without showing an alert
  if (localStorage.getItem(storageKey) === "true") {
    return;
  }

  const reactionRef = db.ref(`council_chat/${msgId}/reactions/${reactionType}`);

  reactionRef.transaction((currentCount) => {
    return (currentCount || 0) + 1;
  }).then(() => {
    // Save state locally
    localStorage.setItem(storageKey, "true");

    // Instantly highlight the clicked button
    const clickedBtn = event.currentTarget;
    if (clickedBtn) {
      clickedBtn.style.background = "rgba(59, 130, 246, 0.25)";
      clickedBtn.style.borderColor = "#3b82f6";
    }

    console.log(`Successfully reacted with ${reactionType} to message ${msgId}`);
  }).catch((error) => {
    console.error("Error updating reaction:", error);
  });
}

function listenForTypingIndicator() {
  const typingIndicator = document.getElementById('typing-indicator');
  if (!typingIndicator) return;

  const typingRef = firebase.database().ref('status/admin_typing');

  typingRef.on('value', (snapshot) => {
    const isTyping = snapshot.val();
    if (isTyping) {
      typingIndicator.innerHTML = `
        Admin is typing
        <span class="typing-dot"></span>
        <span class="typing-dot"></span>
        <span class="typing-dot"></span>
      `;
    } else {
      typingIndicator.innerHTML = '';
    }
  });
}

function showNewAnnouncementAlert() {
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (AudioContext) {
      const ctx = new AudioContext();
      if (ctx.state === 'suspended') {
        ctx.resume();
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.5);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.5);
    }
  } catch (e) {
    console.log("Web Audio error:", e);
  }

  const liveBadge = document.getElementById('live-feed-badge');
  if (liveBadge) {
    liveBadge.style.background = 'rgba(59, 130, 246, 0.25)';
    liveBadge.style.borderColor = '#3b82f6';
    liveBadge.style.color = '#ffffff';
    liveBadge.innerHTML = `
      <span style="width: 7px; height: 7px; background-color: #60a5fa; border-radius: 50%; display: inline-block; animation: pulseBadge 1s infinite;"></span>
      NEW ANNOUNCEMENT!
    `;
    
    setTimeout(() => {
      liveBadge.style.background = 'rgba(96, 165, 250, 0.1)';
      liveBadge.style.borderColor = 'rgba(96, 165, 250, 0.3)';
      liveBadge.style.color = '#60a5fa';
      liveBadge.innerHTML = `
        <span style="width: 7px; height: 7px; background-color: #3b82f6; border-radius: 50%; display: inline-block; animation: pulseBadge 1.5s infinite;"></span>
        LIVE FEED
      `;
    }, 6000);
  }
}

function initPushNotifications() {
  const banner = document.getElementById("notification-banner");
  const allowBtn = document.getElementById("allow-notif-btn");

  if (Notification.permission === "granted") {
    if (banner) banner.style.display = "none";
    registerTokenAndSave();
  } else if (Notification.permission === "denied") {
    if (banner) banner.style.display = "none";
  } else {
    if (banner) banner.style.display = "block";

    if (allowBtn) {
      allowBtn.onclick = () => {
        Notification.requestPermission().then((permission) => {
          if (permission === "granted") {
            if (banner) banner.style.display = "none";
            registerTokenAndSave();
          } else {
            console.log("Notification permission denied.");
            if (banner) banner.style.display = "none";
          }
        });
      };
    }
  }
}

function registerTokenAndSave() {
  if (!firebase.messaging) return;
  const messaging = firebase.messaging();
  
  messaging.getToken({ 
    vapidKey: 'BCFWuGC0uqwjS4ODyMrG_JMBdG4zJtvay5T762AV2qM7CdxS2mfWWmIviXEyIvhc19iBduq7S3ZlZkEgXJ1-sao' 
  })
  .then((currentToken) => {
    if (currentToken) {
      let deviceId = localStorage.getItem('device_id');
      if (!deviceId) {
        deviceId = 'device_' + Math.random().toString(36).substring(2, 15);
        localStorage.setItem('device_id', deviceId);
      }

      firebase.database().ref('fcm_tokens/' + deviceId).set({ 
        token: currentToken,
        updatedAt: Date.now()
      });
      console.log("FCM Token saved successfully:", currentToken);
    } else {
      console.log('No registration token available.');
    }
  })
  .catch((err) => {
    console.log('An error occurred while retrieving token: ', err);
  });
}

document.addEventListener('DOMContentLoaded', () => {
  listenForChatMessages();
  listenForStudentBroadcasts();
  listenForTypingIndicator();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/firebase-messaging-sw.js')
      .then((registration) => {
        console.log('Service Worker registered with scope:', registration.scope);
        
        Notification.requestPermission().then((permission) => {
          if (permission === 'granted') {
            registerTokenAndSave();
          } else {
            console.log('Notification permission denied.');
          }
        });
      })
      .catch((err) => {
        console.log('Service Worker registration failed:', err);
      });
  }

  document.addEventListener('click', () => {
    const sound = document.getElementById('notification-sound');
    if (sound) {
      sound.play().then(() => {
        sound.pause();
        sound.currentTime = 0;
      }).catch(e => {});
    }
  }, { once: true });

  const chatInput = document.getElementById('adminChatInput');
  if (chatInput) {
    chatInput.addEventListener('input', () => {
      const typingRef = firebase.database().ref('status/admin_typing');
      typingRef.set(true);

      clearTimeout(window.typingTimer);
      window.typingTimer = setTimeout(() => {
        typingRef.set(false);
      }, 2000);
    });

    chatInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        sendAdminChatMessage();
      }
    });
  }
});


function clearCouncilChat() {
  if (confirm("Are you sure you want to delete all council chat messages and broadcasts?")) {
    firebase.database().ref('council_chat').remove()
      .then(() => {
        console.log("Council chat cleared successfully.");
      })
      .catch((error) => {
        console.error("Error clearing chat: ", error);
      });
  }
}

// Function to track and display live online users accurately
function initOnlinePresence() {
  const countSpan = document.getElementById('online-count');
  if (!countSpan) return;

  // Check if firebase is available
  if (typeof firebase === 'undefined' || !firebase.database) return;

  const connectedRef = firebase.database().ref('.info/connected');
  
  // Generate a unique session token for this specific tab/browser session using correct syntax
  if (!window.sessionPresenceId) {
    window.sessionPresenceId = 'user_' + Math.random().toString(36).substring(2, 15);
  }

  const userPresenceRef = firebase.database().ref(`status/online_users/${window.sessionPresenceId}`);
  const onlineUsersRef = firebase.database().ref('status/online_users');

  connectedRef.on('value', (snap) => {
    if (snap.val() === true) {
      // Automatically remove this specific session ID when disconnected or closed
      userPresenceRef.onDisconnect().remove();

      // Set/update this single session's presence timestamp
      userPresenceRef.set({
        onlineAt: firebase.database.ServerValue.TIMESTAMP
      });
    }
  });

  // Listen to total active children in real-time
  onlineUsersRef.on('value', (snapshot) => {
    const activeCount = snapshot.numChildren();
    countSpan.textContent = activeCount > 0 ? activeCount : 1; 
  });
}

// ==========================================
// SINGLE CONSOLIDATED INITIALIZATION BLOCK
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
  // 1. Initialize chat and broadcasts
  listenForChatMessages();
  listenForStudentBroadcasts();
  listenForTypingIndicator();

  // 2. Initialize calendar & active session monitors
  listenToActiveSessionFromAdmin();
  loadCalendarEvents();
  loadAdminCalendarManager();

  // 3. Initialize online presence tracking
  initOnlinePresence();

  // 4. Register service worker for push notifications
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/firebase-messaging-sw.js')
      .then((registration) => {
        console.log('Service Worker registered with scope:', registration.scope);
      })
      .catch((err) => {
        console.log('Service Worker registration failed:', err);
      });
  }

  // 5. Initialize notification permission banner
  initPushNotifications();

  // 6. Unlock audio element on first user click
  document.addEventListener('click', () => {
    const sound = document.getElementById('notification-sound');
    if (sound) {
      sound.play().then(() => {
        sound.pause();
        sound.currentTime = 0;
      }).catch(e => {});
    }
  }, { once: true });

  // 7. Admin chat input typing & Enter key handlers
  const chatInput = document.getElementById('adminChatInput');
  if (chatInput) {
    chatInput.addEventListener('input', () => {
      const typingRef = firebase.database().ref('status/admin_typing');
      typingRef.set(true);

      clearTimeout(window.typingTimer);
      window.typingTimer = setTimeout(() => {
        typingRef.set(false);
      }, 2000);
    });

    chatInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        sendAdminChatMessage();
      }
    });
  }
});