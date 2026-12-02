// ==========================================
// FIREBASE CONFIG & INITIALIZATION
// ==========================================
const firebaseConfig = {
  apiKey: "AIzaSyAuIxgS4RzXfTKJMiPYvBMqWUYlkzHMJuM",
  authDomain: "stcl-attendance.firebaseapp.com",
  databaseURL: "https://stcl-attendance-default-rtdb.firebaseio.com",
  projectId: "stcl-attendance",
  storageBucket: "stcl-attendance.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID"
};

if (!firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
}

const database = firebase.database();

// COORDINATES FOR STI COLLEGE TAGUM CAMPUS
const CAMPUS_LAT = 7.4397; 
const CAMPUS_LNG = 125.8181;
const ALLOWED_RADIUS_METERS = 100;

let generatedOTP = null;
let userCoordinates = { lat: null, lng: null, distance: null };
let isOtpCooldown = false;

function calculateDistanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371e3;
  const φ1 = lat1 * Math.PI / 180;
  const φ2 = lat2 * Math.PI / 180;
  const Δφ = (lat2 - lat1) * Math.PI / 180;
  const Δλ = (lon2 - lon1) * Math.PI / 180;

  const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
            Math.cos(φ1) * Math.cos(φ2) *
            Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c; 
}

// ==========================================
// HIGH-ACCURACY GPS SAMPLER (watchPosition)
// ==========================================
/**
 * Samples GPS positions via watchPosition and returns the most accurate fix
 * (lowest coords.accuracy). Avoids accepting coarse cell-tower/Wi-Fi fixes
 * that single-shot getCurrentPosition often returns first on mobile phones.
 */
function acquireAccuratePosition({
  desiredAccuracy = 35,
  maxAcceptableAccuracy = 250,
  sampleWindowMs = 8000,
  onProgress
} = {}) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Geolocation is not supported by your browser."));
      return;
    }

    let bestPosition = null;
    let settled = false;
    let watchId = null;

    const cleanup = () => {
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
      clearTimeout(timerId);
    };

    const finishWithBest = () => {
      if (settled) return;
      settled = true;
      cleanup();

      if (!bestPosition) {
        reject(new Error("Unable to acquire GPS signal. Please enable Location / GPS and try again."));
        return;
      }

      const acc = Math.round(bestPosition.coords.accuracy || 0);
      if (acc > maxAcceptableAccuracy) {
        const err = new Error(
          `GPS signal is too weak/inaccurate (±${acc}m). Please turn on High Accuracy / Precise Location and move near an open area or window.`
        );
        err.code = "LOW_ACCURACY";
        err.accuracy = acc;
        reject(err);
        return;
      }

      resolve(bestPosition);
    };

    const timerId = setTimeout(finishWithBest, sampleWindowMs);

    watchId = navigator.geolocation.watchPosition(
      (position) => {
        if (settled) return;

        const acc = position.coords.accuracy ?? Infinity;
        if (!bestPosition || acc < (bestPosition.coords.accuracy ?? Infinity)) {
          bestPosition = position;
        }

        if (typeof onProgress === "function") {
          onProgress(bestPosition);
        }

        // Resolve early once we have a high-precision GPS lock
        if (acc <= desiredAccuracy) {
          finishWithBest();
        }
      },
      (error) => {
        if (settled) return;
        // If we already captured a usable reading, wait for window or finish with it;
        // if permission was denied, fail immediately.
        if (error.code === error.PERMISSION_DENIED || !bestPosition) {
          settled = true;
          cleanup();
          reject(error);
        }
      },
      { enableHighAccuracy: true, timeout: sampleWindowMs, maximumAge: 0 }
    );
  });
}

// ==========================================
// UTILITY: LOCAL DATE STRING FORMATTER
// ==========================================
function getLocalDateString() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// ==========================================
// VISUAL LOADING OVERLAY HELPERS
// ==========================================
function showLoader(text = "Processing...") {
  const overlay = document.getElementById("admin-loading-overlay");
  const textEl = document.getElementById("loading-text");
  
  if (textEl) textEl.textContent = text;
  if (overlay) overlay.classList.add("active");
  
  document.body.classList.add('no-scroll');
}

function hideLoader() {
  const overlay = document.getElementById("admin-loading-overlay");
  
  if (overlay) overlay.classList.remove("active");
  document.body.classList.remove('no-scroll');
}

// ==========================================
// EVENT TIMING & VISUAL INDICATOR MODULE
// ==========================================
function updateEventStatusIndicators(isLocked, eventName) {
  // Grab all possible timer/status containers for both student and admin views
  const studentTimer = document.getElementById("student-attendance-countdown-timer");
  const adminTimer = document.getElementById("attendance-countdown-timer") || document.getElementById("admin-attendance-countdown-timer");

  // Fetch the latest event name directly from the DOM if the parameter is empty/default
  const adminEventLabel = document.getElementById("current-event-label");
  if (adminEventLabel && (!eventName || eventName === "No Event Set")) {
    eventName = adminEventLabel.textContent.trim();
  }

  // Check if a valid event is actually selected
  const hasValidEvent = eventName && 
                        !eventName.includes("Loading") && 
                        !eventName.includes("No Event Set");

  // A session is only truly ongoing if there is a valid event AND it is unlocked
  const isOngoing = hasValidEvent && !isLocked;

  let statusText = "🔴 Status: Session Not Started / Locked";
  if (!hasValidEvent) {
    statusText = "🔴 Status: No Active Event Set";
  } else if (isOngoing) {
    statusText = `🟢 Status: On-going Session (${eventName})`;
  }

  const colorCode = isOngoing ? "#28a745" : "#dc3545";

  if (studentTimer) {
    studentTimer.textContent = statusText;
    studentTimer.style.color = colorCode;
  }

  if (adminTimer) {
    adminTimer.textContent = statusText;
    adminTimer.style.color = colorCode;
  }
}
// ==========================================
// LOCK / UNLOCK CONTROLS & UI SYNCHRONIZATION
// ==========================================
function toggleAttendanceLock() {
  const db = getDB();
  if (!db) {
    alert("Database connection error.");
    return;
  }

  const statusLabel = document.getElementById("lock-status-label");
  const isCurrentlyLocked = statusLabel ? statusLabel.getAttribute("data-locked") === "true" : false;
  const newLockState = !isCurrentlyLocked; 

  showLoader("Updating lock state...");
  
  db.ref("settings/isLocked").set(newLockState).then(() => {
    hideLoader();
    updateLockUI(newLockState);
  }).catch((error) => {
    hideLoader();
    alert("Failed to update lock status: " + error.message);
  });
}

function updateLockUI(isLocked) {
  const statusLabel = document.getElementById("lock-status-label");
  const toggleBtn = document.getElementById("btn-toggle-lock");
  const closedBanner = document.getElementById("student-attendance-banner");
  const studentForm = document.getElementById("attendance-form-container");
  const submitBtn = document.getElementById("btn-submit-attendance");
  
  if (statusLabel) {
    statusLabel.setAttribute("data-locked", isLocked ? "true" : "false");
  }

  if (isLocked) {
    if (statusLabel) {
      statusLabel.innerHTML = `<i class="fa-solid fa-lock" style="margin-right: 4px;"></i>LOCKED (Submissions Disabled)`;
      statusLabel.style.color = "#dc3545";
    }
    if (toggleBtn) {
      toggleBtn.innerHTML = `<i class="fa-solid fa-lock-open"></i> <span>Unlock Attendance</span>`;
      toggleBtn.className = "btn-success";
    }
    if (closedBanner) closedBanner.style.setProperty("display", "block", "important");
    if (studentForm) studentForm.style.setProperty("display", "none", "important");
    if (submitBtn) submitBtn.disabled = true;
  } else {
    if (statusLabel) {
      statusLabel.innerHTML = `<i class="fa-solid fa-circle-check" style="margin-right: 4px;"></i>OPEN (Accepting Submissions)`;
      statusLabel.style.color = "#28a745";
    }
    if (toggleBtn) {
      toggleBtn.innerHTML = `<i class="fa-solid fa-lock"></i> <span>Lock Attendance</span>`;
      toggleBtn.className = "btn-danger";
    }
    if (studentForm) studentForm.style.setProperty("display", "block", "important");
    if (submitBtn) submitBtn.disabled = false;
    if (closedBanner) closedBanner.style.setProperty("display", "none", "important");
  }

  // Look at admin event label first, fallback to student display or text input
  const activeEventEl = document.getElementById("current-event-label") || document.getElementById("student-active-event-display");
  let currentEvent = activeEventEl ? activeEventEl.textContent.trim() : "";
  
  if (!currentEvent || currentEvent.includes("Loading") || currentEvent.includes("No Event")) {
    const inputField = document.querySelector('input[type="text"]');
    if (inputField && inputField.value.trim()) {
      currentEvent = inputField.value.trim();
    } else {
      currentEvent = "No Event Set"; 
    }
  }

  updateEventStatusIndicators(isLocked, currentEvent);
}

function listenToLockState() {
  const db = getDB();
  if (!db) return;

  db.ref("settings/isLocked").on("value", (snapshot) => {
    const isLocked = snapshot.val() === true;
    updateLockUI(isLocked);
  });
}

// ==========================================
// ADMIN AUTHENTICATION MODULE
// ==========================================
function directAdminLogin() {
  console.log("-> directAdminLogin called!");
  const passInput = document.getElementById("adminPassKey");
  const errorMsg = document.getElementById("admin-auth-error");
  
  if (!passInput) {
    alert("Error: Password field (#adminPassKey) not found in DOM.");
    return;
  }

  const val = passInput.value.trim();
  
  if (val === "stcl2026") {
    if (errorMsg) errorMsg.style.display = "none";
    
    const overlay = document.getElementById("app-loading-overlay") || document.getElementById("admin-loading-overlay");
    if (overlay) {
      overlay.classList.add("active");
    } else {
      console.warn("Loading overlay element not found in DOM.");
    }

    setTimeout(() => {
      const loadingText = document.getElementById("loading-text");
      if (loadingText) loadingText.textContent = "Access Granted!";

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

      setTimeout(() => {
        if (overlay) overlay.classList.remove("active");
        
        const lockscreen = document.getElementById("admin-lockscreen");
        const dashboard = document.getElementById("admin-dashboard-content");
        
        const mainBanner = document.getElementById("app-main-banner");
        if (mainBanner) {
          mainBanner.style.setProperty("display", "none", "important");
        }

        const portalNavBar = document.getElementById("portal-nav-bar");
        if (portalNavBar) {
          portalNavBar.style.setProperty("display", "none", "important");
        }

        if (typeof switchTab === "function") {
          switchTab('admin-view');
        }

        if (lockscreen) {
          lockscreen.style.transition = "opacity 0.6s ease";
          lockscreen.style.opacity = "0";
          setTimeout(() => {
            lockscreen.style.setProperty("display", "none", "important");
            lockscreen.style.opacity = "1"; 
          }, 600);
        }

        if (dashboard) {
          dashboard.style.setProperty("display", "block", "important");
        } else {
          alert("Error: #admin-dashboard-content element is missing from your HTML!");
        }
        
        sessionStorage.setItem("stcl_admin_logged_in", "true");
        
        if (typeof loadAttendanceTimeWindows === "function") loadAttendanceTimeWindows();
        if (typeof loadLiveRecords === "function") loadLiveRecords();
        if (typeof loadArchivedEvents === "function") loadArchivedEvents();
      }, 1600); 

    }, 800); 

  } else {
    if (errorMsg) {
      errorMsg.textContent = "Incorrect Passphrase: e.g Tagum";
      errorMsg.style.display = "block";
      errorMsg.style.color = "#dc3545";
    } else {
      alert("Incorrect Passphrase.");
    }
  }
} 

// ==========================================
// ADMIN LOGOUT MODULE
// ==========================================
function handleAdminLogout() {
  console.log("-> handleAdminLogout called!");

  const mainBanner = document.getElementById("app-main-banner");
  if (mainBanner) {
    mainBanner.style.setProperty("display", "flex", "important");
  }

  const portalNavBar = document.getElementById("portal-nav-bar");
  if (portalNavBar) {
    portalNavBar.style.setProperty("display", "flex", "important");
  }

  const dashboard = document.getElementById("admin-dashboard-content");
  if (dashboard) {
    dashboard.style.setProperty("display", "none", "important");
  }

  const lockscreen = document.getElementById("admin-lockscreen");
  if (lockscreen) {
    lockscreen.style.transition = "none";
    lockscreen.style.setProperty("display", "block", "important");
    lockscreen.style.opacity = "1";
  }

  const passInput = document.getElementById("adminPassKey");
  if (passInput) {
    passInput.value = "";
  }
  sessionStorage.removeItem("stcl_admin_logged_in");

  const errorMsg = document.getElementById("admin-auth-error");
  if (errorMsg) {
    errorMsg.style.display = "none";
  }

  if (typeof switchTab === "function") {
    switchTab('student-view');
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const passKeyInput = document.getElementById("adminPassKey");
  if (passKeyInput) {
    passKeyInput.addEventListener("keydown", function(event) {
      if (event.key === "Enter") {
        event.preventDefault(); 
        directAdminLogin();
      }
    });
  }
});

// ==========================================
// PASSWORD VISIBILITY TOGGLE MODULE
// ==========================================
function togglePassVisibility() {
  const passInput = document.getElementById("adminPassKey");
  const eyeIcon = document.querySelector("#pass-eye-icon i");

  if (!passInput) return;

  if (passInput.type === "password") {
    passInput.type = "text";
    if (eyeIcon) {
      eyeIcon.classList.remove("fa-eye");
      eyeIcon.classList.add("fa-eye-slash");
    }
  } else {
    passInput.type = "password";
    if (eyeIcon) {
      eyeIcon.classList.remove("fa-eye-slash");
      eyeIcon.classList.add("fa-eye");
    }
  }
}

// ==========================================
// ATTENDANCE TIME WINDOWS (DEADLINES) MODULE
// ==========================================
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

function saveAttendanceTimeWindows() {
  const db = getDB();
  if (!db) {
    alert("Database connection error.");
    return;
  }

  const morningInDeadline = document.getElementById("adminMorningInDeadline").value;
  const morningOutDeadline = document.getElementById("adminMorningOutDeadline").value;
  const afternoonInDeadline = document.getElementById("adminAfternoonInDeadline").value;
  const afternoonOutDeadline = document.getElementById("adminAfternoonOutDeadline").value;

  showLoader("Saving Deadlines...");
  db.ref("settings/deadlines").set({
    morningInDeadline: morningInDeadline,
    morningOutDeadline: morningOutDeadline,
    afternoonInDeadline: afternoonInDeadline,
    afternoonOutDeadline: afternoonOutDeadline
  }).then(() => {
    hideLoader();
    alert("✅ Attendance cut-off deadlines successfully saved!");
  }).catch((error) => {
    hideLoader();
    alert("Error saving deadlines: " + error.message);
  });
}

// ==========================================
// DEADLINE CHECKER (CONTROLLED BACKGROUND CHECK)
// ==========================================
function checkAndUpdateAttendanceLockState() {
  const db = getDB();
  if (!db) return;

  db.ref("settings/isLocked").once("value", (lockSnap) => {
    if (lockSnap.val() === true) return; 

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

      function timeToMinutes(tStr) {
        const parts = tStr.split(":");
        if (parts.length < 2) return 0;
        return parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
      }

      const now = new Date();
      const currentMinutes = now.getHours() * 60 + now.getMinutes();
      const deadlineMinutes = timeToMinutes(deadlineTimeStr);

      if (deadlineMinutes > 0 && currentMinutes > deadlineMinutes) {
        db.ref("settings/isLocked").set(true);
      }
    });
  });
}

// ==========================================
// ADMIN EVENT MANAGEMENT MODULE
// ==========================================
function updateActiveEvent() {
  const eventSelect = document.getElementById("adminEventSelect");
  if (!eventSelect) return;

  const eventName = eventSelect.value;
  const db = getDB();
  if (!db) return;

  showLoader("Updating Active Event...");
  db.ref("settings/activeEvent").set({
    eventName: eventName,
    actionType: ""
  }).then(() => {
    return db.ref("settings").update({ isLocked: false });
  }).then(() => {
    hideLoader();
    updateEventStatusIndicators(false, eventName);
  }).catch((err) => {
    hideLoader();
    alert("Firebase Write Error: " + err.message);
  });
}

// ==========================================
// ARCHIVE EVENT MODULE
// ==========================================
function archiveActiveEvent() {
  const db = getDB();
  if (!db) return;

  const eventLabel = document.getElementById("current-event-label");
  const currentEventName = eventLabel ? eventLabel.innerText : "No Event Set";

  if (!currentEventName || currentEventName === "No Event Set" || currentEventName === "Loading active event...") {
    alert("⚠️ There is no active event selected to archive.");
    return;
  }

  if (confirm(`⚠️ Are you sure you want to archive "${currentEventName}" and clear its live logs?`)) {
    showLoader("Archiving Event & Logs...");
    
    const timestamp = getLocalDateString(); 
    
    db.ref("attendance").once("value", (snapshot) => {
      const allRecords = snapshot.val() || {};
      const matchedStudents = {};
      const updates = {};

      Object.keys(allRecords).forEach((key) => {
        const record = allRecords[key];
        const recordEvent = record.event || record.eventTitle || record.eventName || "";
        
        if (recordEvent.trim().toLowerCase() === currentEventName.trim().toLowerCase()) {
          matchedStudents[key] = record;
          updates[key] = null; 
        }
      });

      db.ref("archivedEvents").push({
        eventTitle: currentEventName,
        archivedDate: timestamp,
        students: matchedStudents
      }).then(() => {
        return db.ref("attendance").update(updates);
      }).then(() => {
        return db.ref("settings/activeEvent").set("No Event Set");
      }).then(() => {
        const loadingText = document.getElementById("loading-text");
        if (loadingText) loadingText.textContent = "Event Archived Successfully!";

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

        setTimeout(() => {
          hideLoader();
          
          if (typeof loadRecords === "function") loadRecords();
          if (typeof loadArchivedEvents === "function") loadArchivedEvents();
        }, 1200); 

      }).catch((error) => {
        hideLoader();
        alert("Error archiving event: " + error.message);
      });
    });
  }
}

function loadArchivedEvents() {
  const db = getDB();
  const tableBody = document.getElementById("archivedTableBody");
  if (!db || !tableBody) return;

  db.ref("archivedEvents").once("value", (snapshot) => {
    tableBody.innerHTML = "";
    if (!snapshot.exists()) {
      tableBody.innerHTML = `<tr><td colspan="3" style="text-align: center; color: #6c757d;">No archived events found.</td></tr>`;
      return;
    }

    snapshot.forEach((childSnapshot) => {
      const key = childSnapshot.key;
      const data = childSnapshot.val();
      
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${data.eventTitle || "Unnamed Event"}</td>
        <td>${data.archivedDate || "--"}</td>
        <td style="text-align: center; display: flex; gap: 6px; justify-content: center; align-items: center;">
          <button type="button" class="btn-view-students" onclick="openArchivedStudentsModalFromData('${key}')" style="background: var(--primary-color); color: white; border: none; padding: 6px 10px; border-radius: 4px; cursor: pointer;">
            <i class="fa-solid fa-user-graduate"></i> Students
          </button>
          <button type="button" onclick="deleteArchivedEvent('${key}')" style="background: #dc3545; color: white; border: none; padding: 6px 10px; border-radius: 4px; cursor: pointer;" title="Clear/Delete Archive">
            <i class="fa-solid fa-trash"></i>
          </button>
        </td>
      `;
      tableBody.appendChild(tr);
    });
  });
}

let currentArchivedStudentsData = {};

function openArchivedStudentsModalFromData(archiveKey) {
  const db = getDB();
  if (!db) return;

  db.ref(`archivedEvents/${archiveKey}`).once("value", (snapshot) => {
    const archiveData = snapshot.val();
    if (!archiveData) return;

    document.getElementById("modalEventTitle").innerText = `${archiveData.eventTitle} - Student Logs`;
    document.getElementById("modalEventDate").innerText = `Archived on: ${archiveData.archivedDate || "--"}`;

    const searchInput = document.getElementById("modalStudentSearch");
    if (searchInput) searchInput.value = "";

    currentArchivedStudentsData = archiveData.students || {};
    renderModalStudentRows(currentArchivedStudentsData);

    const modal = document.getElementById("archivedStudentsModal");
    modal.style.display = "flex";
    setTimeout(() => {
      modal.classList.add("show");
    }, 10);
  });
}

function renderModalStudentRows(studentsObj) {
  const tbody = document.getElementById("modalStudentTableBody");
  if (!tbody) return;
  tbody.innerHTML = "";

  const studentKeys = Object.keys(studentsObj);

  if (studentKeys.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; padding: 20px; color: var(--text-muted);">No student records found.</td></tr>`;
    return;
  }

  studentKeys.forEach((sKey) => {
    const student = studentsObj[sKey];
    const tr = document.createElement("tr");

    const fullName = student.fullName || student.name || "Unknown";
    const idNum = student.idNumber || student.studentId || "--";

    const mIn = student.morningIn || student.timeIn || student.mTimeIn || "--:--";
    const mOut = student.morningOut || student.mTimeOut || "--:--";
    const aIn = student.afternoonIn || student.aTimeIn || "--:--";
    const aOut = student.afternoonOut || student.aTimeOut || "--:--";

    const isCleared = 
      mIn !== "--:--" && mIn !== "--" && mIn &&
      mOut !== "--:--" && mOut !== "--" && mOut &&
      aIn !== "--:--" && aIn !== "--" && aIn &&
      aOut !== "--:--" && aOut !== "--" && aOut;

    tr.innerHTML = `
      <td style="padding: 10px; text-align: left;">${fullName}</td>
      <td style="padding: 10px;">${idNum}</td>
      <td style="padding: 10px;">${mIn}</td>
      <td style="padding: 10px;">${mOut}</td>
      <td style="padding: 10px;">${aIn}</td>
      <td style="padding: 10px;">${aOut}</td>
      
      <td style="padding: 10px; text-align: center;">
        ${isCleared 
          ? '<span style="background: rgba(40, 167, 69, 0.15); color: #28a745; padding: 4px 10px; border-radius: 20px; font-size: 11px; font-weight: bold; display: inline-flex; align-items: center; gap: 4px;"><i class="fa-solid fa-circle-check"></i> Cleared</span>'
          : '<span style="background: rgba(220, 53, 69, 0.15); color: #dc3545; padding: 4px 10px; border-radius: 20px; font-size: 11px; font-weight: bold; display: inline-flex; align-items: center; gap: 4px;"><i class="fa-solid fa-triangle-exclamation"></i> Sanctioned</span>'
        }
      </td>
    `;
    tbody.appendChild(tr);
  });
}

function filterArchivedStudentsModal() {
  const query = document.getElementById("modalStudentSearch").value.toLowerCase();
  const filtered = {};

  Object.keys(currentArchivedStudentsData).forEach((sKey) => {
    const student = currentArchivedStudentsData[sKey];
    const name = (student.fullName || student.name || "").toLowerCase();
    const id = (student.idNumber || student.studentId || "").toLowerCase();

    if (name.includes(query) || id.includes(query)) {
      filtered[sKey] = student;
    }
  });

  renderModalStudentRows(filtered);
}

function closeArchivedStudentsModal() {
  const modal = document.getElementById("archivedStudentsModal");
  if (modal) modal.style.display = "none";
}

function deleteArchivedEvent(archiveId) {
  if (confirm("Are you sure you want to delete this archive?")) {
    const db = getDB();
    if (!db) return;
    db.ref("archivedEvents/" + archiveId).remove().then(() => {
      loadArchivedEvents();
    });
  }
}

function toggleArchiveRegistry() {
  const container = document.getElementById("archived-registry-container");
  if (container) {
    container.style.display = (container.style.display === "none" || container.style.display === "") ? "block" : "none";
    if (container.style.display === "block") loadArchivedEvents();
  }
}

// ==========================================
// ADMIN: CLEAR LOGS & EXPORT CSV MODULE
// ==========================================
function clearLogs() {
  if (confirm("⚠️ Are you sure you want to permanently clear all current attendance logs?")) {
    const db = getDB();
    if (!db) return;

    showLoader("Clearing All Logs...");
    db.ref("attendance").remove().then(() => {
      hideLoader();
      alert("✅ All live attendance logs have been successfully cleared.");
    }).catch((err) => {
      hideLoader();
      alert("Error clearing logs: " + err.message);
    });
  }
}

function exportCSV() {
  const db = getDB();
  if (!db) return;

  showLoader("Generating CSV Export...");
  db.ref("attendance").once("value", (snapshot) => {
    hideLoader();

    if (!snapshot.exists()) {
      alert("⚠️ No attendance records available to export.");
      return;
    }

    let csvContent = "Event,Student ID,Full Name,Course,Morning Time In,Morning Time Out,Afternoon Time In,Afternoon Time Out,Location,Date\n";

    snapshot.forEach((childSnapshot) => {
      const data = childSnapshot.val();
      const event = `"${(data.eventName || "General").replace(/"/g, '""')}"`;
      const studentId = `"${(data.studentId || "").replace(/"/g, '""')}"`;
      const name = `"${(data.name || "").replace(/"/g, '""')}"`;
      const course = `"${(data.course || "").replace(/"/g, '""')}"`;
      const mTimeIn = `"${(data.mTimeIn || "--:--").replace(/"/g, '""')}"`;
      const mTimeOut = `"${(data.mTimeOut || "--:--").replace(/"/g, '""')}"`;
      const aTimeIn = `"${(data.aTimeIn || "--:--").replace(/"/g, '""')}"`;
      const aTimeOut = `"${(data.aTimeOut || "--:--").replace(/"/g, '""')}"`;
      const location = `"${(data.location || "STI College Tagum").replace(/"/g, '""')}"`;
      const date = `"${(data.date || "").replace(/"/g, '""')}"`;

      csvContent += `${event},${studentId},${name},${course},${mTimeIn},${mTimeOut},${aTimeIn},${aTimeOut},${location},${date}\n`;
    });

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const timestamp = new Date().toISOString().slice(0, 10);
    link.setAttribute("href", url);
    link.setAttribute("download", `attendance_records_${timestamp}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  });
}

// ==========================================
// UTILS & GLOBAL HOOKS
// ==========================================
function switchTab(tabId) {
  document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(el => el.classList.remove('active'));
  document.getElementById(tabId).classList.add('active');

  if (tabId === 'student-view') {
    document.getElementById('btn-student-view').classList.add('active');
  } else if (tabId === 'student-passport-tab') {
    document.getElementById('btn-passport-view').classList.add('active');
    if (typeof renderStudentPassport === 'function') {
      renderStudentPassport();
    }
  } else {
    document.getElementById('btn-admin-view').classList.add('active');
  }
}

function getDB() {
  return typeof database !== "undefined" ? database : firebase.database();
}

function startAdminLiveClock() {
  const clockElement = document.getElementById("adminLiveClock");
  if (!clockElement) return;
  setInterval(() => {
    clockElement.textContent = new Date().toLocaleTimeString();
  }, 1000);
}

document.addEventListener("DOMContentLoaded", () => {
  startAdminLiveClock();
  listenToLockState();
  loadAttendanceTimeWindows();

  function initThemeSync() {
    const db = getDB();
    if (!db) return;

    db.ref('settings/theme').on('value', (snapshot) => {
      const currentTheme = snapshot.val() || 'dark';
      const checkbox = document.getElementById('theme-toggle-checkbox');
      
      if (currentTheme === 'light') {
        document.body.classList.remove('dark-theme');
        document.body.classList.add('light-theme');
        if (checkbox) checkbox.checked = false; 
      } else {
        document.body.classList.remove('light-theme');
        document.body.classList.add('dark-theme');
        if (checkbox) checkbox.checked = true;  
      }
    });

    document.addEventListener('change', (e) => {
      if (e.target && e.target.id === 'theme-toggle-checkbox') {
        const newTheme = e.target.checked ? 'dark' : 'light';
        db.ref('settings/theme').set(newTheme).catch((error) => {
          console.error("Failed to update theme in Firebase:", error);
        });
      }
    });
  }

  initThemeSync();

  const unlockBtn = document.getElementById("btn-unlock-admin");
  if (unlockBtn) {
    unlockBtn.addEventListener("click", (e) => {
      e.preventDefault();
      directAdminLogin();
    });
  }

  const actionTypeSelect = document.getElementById("attendanceType");
  if (actionTypeSelect) {
    actionTypeSelect.addEventListener("change", checkAndUpdateAttendanceLockState);
  }

  setInterval(checkAndUpdateAttendanceLockState, 30000);

  const db = getDB();
  if (db) {
    db.ref("settings/activeEvent").on("value", (snapshot) => {
      const val = snapshot.val();
      let currentEventName = "No Event Set";
      if (typeof val === "object" && val !== null) {
        currentEventName = val.eventName || "No Event Set";
      } else if (typeof val === "string") {
        currentEventName = val;
      }

      const adminLabel = document.getElementById("current-event-label");
      const studentLabel = document.getElementById("student-active-event-display");
      const eventSelect = document.getElementById("adminEventSelect");

      if (adminLabel) adminLabel.textContent = currentEventName;
      if (studentLabel) studentLabel.textContent = currentEventName;
      if (eventSelect && currentEventName !== "No Event Set") {
        eventSelect.value = currentEventName;
      }
      
      db.ref("settings/isLocked").once("value", (lockSnap) => {
        updateEventStatusIndicators(lockSnap.val() === true, currentEventName);
      });
    });
  }
});

window.unlockAdminPanel = directAdminLogin;
window.handleAdminKeydown = function(event) {
  if (event.key === "Enter") {
    event.preventDefault();
    directAdminLogin();
  }
};

window.updateActiveEvent = updateActiveEvent;
window.toggleAttendanceLock = toggleAttendanceLock;
window.switchTab = switchTab;
window.saveAttendanceTimeWindows = saveAttendanceTimeWindows;
window.loadAttendanceTimeWindows = loadAttendanceTimeWindows;
window.checkAndUpdateAttendanceLockState = checkAndUpdateAttendanceLockState;
window.archiveActiveEvent = archiveActiveEvent;
window.loadArchivedEvents = loadArchivedEvents;
window.deleteArchivedEvent = deleteArchivedEvent;
window.toggleArchiveRegistry = toggleArchiveRegistry;
window.clearAllRecords = clearLogs;
window.exportToCSV = exportCSV;
window.openArchivedStudentsModalFromData = openArchivedStudentsModalFromData;
window.filterArchivedStudentsModal = filterArchivedStudentsModal;