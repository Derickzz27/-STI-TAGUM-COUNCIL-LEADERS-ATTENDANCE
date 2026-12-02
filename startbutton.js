// ==========================================
// QUICK START / STOP EVENT CONTROL MODULE
// ==========================================
function quickStartEvent() {
  const eventSelect = document.getElementById("adminEventSelect");
  if (!eventSelect || !eventSelect.value) {
    alert("Please select an event first before starting.");
    return;
  }
  
  // Set the action type selector visually if present
  const actionTypeSelect = document.getElementById("adminActionTypeSelect");
  if (actionTypeSelect) actionTypeSelect.value = "Time-In";

  // Trigger update with Time-In action
  updateActiveEventWithAction("Time-In");
}

function quickStopEvent() {
  const eventSelect = document.getElementById("adminEventSelect");
  if (!eventSelect || !eventSelect.value) {
    alert("Please select an event first before stopping.");
    return;
  }
  
  // Set the action type selector visually if present
  const actionTypeSelect = document.getElementById("adminActionTypeSelect");
  if (actionTypeSelect) actionTypeSelect.value = "Time-Out";

  // Trigger update with Time-Out action
  updateActiveEventWithAction("Time-Out");
}

function updateActiveEventWithAction(actionType) {
  const eventSelect = document.getElementById("adminEventSelect");
  const durationSelect = document.getElementById("adminDurationSelect");
  
  const eventName = eventSelect.value;
  const durationMinutes = durationSelect ? parseInt(durationSelect.value) || 0 : 0;
  let expiresAt = null;
  if (durationMinutes > 0) {
    expiresAt = Date.now() + (durationMinutes * 60 * 1000);
  }

  const db = getDB();
  if (!db) {
    alert("CRITICAL ERROR: Firebase database is not initialized.");
    return;
  }

  const adminLabel = document.getElementById("current-event-label");
  const studentLabel = document.getElementById("student-active-event-display");
  const actionDisplay = `${eventName} (${actionType})`;
  
  if (adminLabel) adminLabel.textContent = actionDisplay;
  if (studentLabel) studentLabel.textContent = actionDisplay;

  db.ref("settings/activeEvent").set({
    eventName: eventName,
    actionType: actionType,
    expiresAt: expiresAt,
    durationMinutes: durationMinutes
  }).then(() => {
    console.log(`Event session updated: "${actionDisplay}"`);
  }).catch((err) => {
    alert("Firebase Write Error: " + err.message);
  });
}