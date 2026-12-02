// Load saved deadlines into the admin inputs when dashboard opens
function loadAttendanceTimeWindows() {
  const db = getDB();
  if (!db) return;

  db.ref("settings/deadlines").once("value", (snapshot) => {
    const data = snapshot.val() || {};
    
    const mIn = document.getElementById("adminMorningInDeadline");
    const mOut = document.getElementById("adminMorningOutDeadline");
    const aIn = document.getElementById("adminAfternoonInDeadline");
    const aOut = document.getElementById("adminAfternoonOutDeadline");

    if (mIn) mIn.value = data.morningInDeadline || "";
    if (mOut) mOut.value = data.morningOutDeadline || "";
    if (aIn) aIn.value = data.afternoonInDeadline || "";
    if (aOut) aOut.value = data.afternoonOutDeadline || "";
  });
}

// Save deadlines to Firebase with an instant confirmation alert
function saveAttendanceTimeWindows() {
  alert("🖱️ Save button clicked! Processing your deadlines...");

  const db = getDB();
  if (!db) {
    alert("Database connection error.");
    return;
  }

  const morningIn = document.getElementById("adminMorningInDeadline")?.value || "";
  const morningOut = document.getElementById("adminMorningOutDeadline")?.value || "";
  const afternoonIn = document.getElementById("adminAfternoonInDeadline")?.value || "";
  const afternoonOut = document.getElementById("adminAfternoonOutDeadline")?.value || "";

  showLoader("Saving Deadlines...");
  db.ref("settings/deadlines").set({
    morningInDeadline: morningIn,
    morningOutDeadline: morningOut,
    afternoonInDeadline: afternoonIn,
    afternoonOutDeadline: afternoonOut
  }).then(() => {
    hideLoader();
    alert(`✅ Success! Cut-off deadlines saved successfully!\n- Morning In: ${morningIn || 'None'}\n- Morning Out: ${morningOut || 'None'}\n- Afternoon In: ${afternoonIn || 'None'}\n- Afternoon Out: ${afternoonOut || 'None'}`);
  }).catch((error) => {
    hideLoader();
    alert("Error saving deadlines: " + error.message);
  });
}

// Automatically check if current time has exceeded the selected action's deadline or timestamp
function checkAndUpdateAttendanceLockState() {
  const db = getDB();
  if (!db) return;

  db.ref("settings/isLocked").once("value", (lockSnap) => {
    const manualIsLocked = lockSnap.val() === true;
    if (manualIsLocked) {
      updateLockUI(true);
      return;
    }

    // 1. Check if an exact epoch cutOffTimestamp exists
    db.ref("settings/cutOffTimestamp").once("value", (tsSnap) => {
      const cutOffTimestamp = tsSnap.val();
      
      if (cutOffTimestamp) {
        if (Date.now() >= cutOffTimestamp) {
          db.ref("settings").update({
            isLocked: true,
            cutOffTimestamp: null 
          });

          const timeInputEl = document.getElementById("cutoffTimeInput");
          if (timeInputEl) timeInputEl.value = "";

          updateLockUI(true);
          return;
        } else {
          updateLockUI(false);
          return;
        }
      }

      // 2. Fallback to normal time-window deadlines if no exact timestamp is set
      const actionTypeSelect = document.getElementById("attendanceType");
      const currentAction = actionTypeSelect ? actionTypeSelect.value : "Morning Time In";

      db.ref("settings/deadlines").once("value", (snapshot) => {
        const deadlines = snapshot.val();
        if (!deadlines) return;

        let deadlineTimeStr = "";
        if (currentAction === "Morning Time In") deadlineTimeStr = deadlines.morningInDeadline;
        else if (currentAction === "Morning Time Out") deadlineTimeStr = deadlines.morningOutDeadline;
        else if (currentAction === "Afternoon Time In") deadlineTimeStr = deadlines.afternoonInDeadline;
        else if (currentAction === "Afternoon Time Out") deadlineTimeStr = deadlines.afternoonOutDeadline;

        if (!deadlineTimeStr) return;

        const now = new Date();
        const currentTotalSeconds = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
        
        const parts = deadlineTimeStr.split(":");
        const deadlineTotalSeconds = parseInt(parts[0], 10) * 3600 + parseInt(parts[1], 10) * 60;

        if (currentTotalSeconds >= deadlineTotalSeconds) {
          updateLockUI(true); 
        } else {
          updateLockUI(false);
        }
      });
    });
  });
}

// Automatically check deadlines every 30 seconds
setInterval(() => {
  if (typeof checkAndUpdateAttendanceLockState === "function") {
    checkAndUpdateAttendanceLockState();
  }
}, 30000);

document.addEventListener("DOMContentLoaded", () => {
  const btnStartCutoff = document.getElementById("btn-start-cutoff");
  if (btnStartCutoff) {
    btnStartCutoff.addEventListener("click", () => {
      const minutesInput = document.getElementById("cutoffMinutesInput");
      const minutes = parseInt(minutesInput.value);

      if (isNaN(minutes) || minutes <= 0) {
        alert("Please enter a valid number of minutes.");
        return;
      }

      const durationMs = minutes * 60 * 1000;
      const expirationTime = Date.now() + durationMs;

      const db = getDB();
      if (!db) {
        alert("Database connection error.");
        return;
      }

      // Updated path to "settings" to match synchronization rules
      db.ref("settings").update({
        cutOffTimestamp: expirationTime,
        isLocked: false
      }).then(() => {
        alert(`Success! Attendance cut-off set for ${minutes} minute(s) from now.`);
        minutesInput.value = "";
      }).catch((error) => {
        alert("Failed to set cut-off: " + error.message);
      });
    });
  }
});

function setDeadlineFromUI() {
  const timeInputEl = document.getElementById("cutoffTimeInput");
  if (!timeInputEl) {
    alert("Error: #cutoffTimeInput not found.");
    return;
  }

  const timeInput = timeInputEl.value; 
  if (!timeInput) {
    alert("⚠️ Please select a valid cut-off time first.");
    return;
  }

  const [hours, minutes] = timeInput.split(":");
  const now = new Date();
  
  const cutoffDate = new Date(
    now.getFullYear(), 
    now.getMonth(), 
    now.getDate(), 
    parseInt(hours, 10), 
    parseInt(minutes, 10), 
    0
  );

  const cutoffTimestamp = cutoffDate.getTime();

  firebase.database().ref("settings").update({
    cutOffTimestamp: cutoffTimestamp,
    isLocked: false
  }).then(() => {
    alert(`✅ Success! Exact cut-off time is now set to: ${timeInput}.`);
  }).catch((error) => {
    alert("❌ Failed to set deadline: " + error.message);
  });
}

function loadSavedCutoffTime() {
  const db = getDB();
  if (!db) return;

  db.ref("settings/cutOffTimestamp").once("value", (snapshot) => {
    const timestamp = snapshot.val();
    if (!timestamp) return;

    const timeInputEl = document.getElementById("cutoffTimeInput");
    if (!timeInputEl) return;

    const date = new Date(timestamp);
    const hours = String(date.getHours()).padStart(2, "0");
    const minutes = String(date.getMinutes()).padStart(2, "0");

    timeInputEl.value = `${hours}:${minutes}`;
  });
}

document.addEventListener("DOMContentLoaded", () => {
  loadSavedCutoffTime();
});

// Archived students modal with integrated pop-in animation
function openArchivedStudentsModal(eventTitle, archivedDate) {
  document.getElementById('modalEventTitle').innerText = `${eventTitle} - Student Logs`;
  document.getElementById('modalEventDate').innerText = `Archived on: ${archivedDate}`;

  const tableBody = document.getElementById('modalStudentTableBody');
  tableBody.innerHTML = ''; 

  const mockStudents = [
    { name: 'Jane Doe', id: '2026-0142', time: '08:30 AM' },
    { name: 'John Smith', id: '2026-0189', time: '08:32 AM' }
  ];

  mockStudents.forEach(student => {
    const row = document.createElement('tr');
    row.innerHTML = `
      <td>${student.name}</td>
      <td>${student.id}</td>
      <td>${student.time}</td>
    `;
    tableBody.appendChild(row);
  });

  const modal = document.getElementById('archivedStudentsModal');
  if (modal) {
    modal.style.display = 'flex';
    setTimeout(() => {
      modal.classList.add('show');
    }, 10);
  }
}

function closeArchivedStudentsModal() {
  const modal = document.getElementById('archivedStudentsModal');
  if (modal) {
    modal.classList.remove('show');
    setTimeout(() => {
      modal.style.display = 'none';
    }, 800); // Updated from 300 to 800 milliseconds to match the new 0.8s CSS duration!
  }
}

function setAutomaticAttendanceAction(studentData, cutoffSettings) {
  const attendanceSelect = document.getElementById('attendanceType');
  if (!attendanceSelect) return;

  const hasMorningIn = studentData && studentData.morningIn;
  const hasMorningOut = studentData && studentData.morningOut;
  const hasAfternoonIn = studentData && studentData.afternoonIn;
  const hasAfternoonOut = studentData && studentData.afternoonOut;

  let targetAction = "Morning Time In";

  if (!hasMorningIn) {
    if (cutoffSettings && cutoffSettings.isMorningInClosed) {
      if (!hasMorningOut && !cutoffSettings.isMorningOutClosed) {
        targetAction = "Morning Time Out";
      } else if (!hasAfternoonIn) {
        targetAction = "Afternoon Time In";
      } else {
        targetAction = "Afternoon Time Out";
      }
    } else {
      targetAction = "Morning Time In";
    }
  } 
  else if (hasMorningIn && !hasMorningOut) {
    targetAction = cutoffSettings && cutoffSettings.isMorningOutClosed ? "Afternoon Time In" : "Morning Time Out";
  } 
  else if (hasMorningOut && !hasAfternoonIn) {
    targetAction = "Afternoon Time In";
  } 
  else if (hasAfternoonIn && !hasAfternoonOut) {
    targetAction = "Afternoon Time Out";
  } 
  else {
    targetAction = "Attendance Complete";
  }

  attendanceSelect.value = targetAction;
}