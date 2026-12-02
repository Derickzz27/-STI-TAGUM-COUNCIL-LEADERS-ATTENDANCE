// ==========================================
// THEME TOGGLE MODULE
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
  const toggleCheckbox = document.querySelector('#theme-toggle-checkbox');
  const currentTheme = localStorage.getItem('theme');

  // Apply saved theme on initial load
  if (currentTheme === 'dark') {
    document.body.classList.add('dark-theme');
    document.body.classList.remove('light-theme');
    if (toggleCheckbox) toggleCheckbox.checked = true;
  } else {
    document.body.classList.remove('dark-theme');
    document.body.classList.add('light-theme');
    if (toggleCheckbox) toggleCheckbox.checked = false;
  }

  // Listen for changes on the toggle switch
  if (toggleCheckbox) {
    toggleCheckbox.addEventListener('change', function(e) {
      if (e.target.checked) {
        document.body.classList.add('dark-theme');
        document.body.classList.remove('light-theme');
        localStorage.setItem('theme', 'dark');
      } else {
        document.body.classList.remove('dark-theme');
        document.body.classList.add('light-theme');
        localStorage.setItem('theme', 'light');
      }
    });
  }

  // Auto-lock and select attendance stage listener on Student ID input
  const studentIdInput = document.getElementById("studentIdInput");
  if (studentIdInput) {
    studentIdInput.addEventListener("input", function() {
      const studentId = this.value.trim();
      if (studentId.length === 6 && /^\d{6}$/.test(studentId)) {
        checkAndLockAttendanceStage(studentId);
      }
    });
  }
});

// ==========================================
// AUTO-LOCK & SELECT ATTENDANCE STAGES
// ==========================================
function checkAndLockAttendanceStage(studentId) {
  const db = getDB();
  if (!db) return;

  // FIXED: Use the consistent YYYY-MM-DD generator
  const todayDateString = getLocalDateString();
  const activeEventEl = document.getElementById("student-active-event-display");
  const currentEventName = activeEventEl ? activeEventEl.textContent.trim() : "General Assembly";

  db.ref("attendance").once("value", (snapshot) => {
    let existingRecord = null;

    snapshot.forEach((childSnapshot) => {
      const data = childSnapshot.val();
      const recordDate = (data.date && data.date.length === 10) ? data.date : todayDateString;
      if (
        recordDate === todayDateString &&
        data.studentId && data.studentId.toLowerCase() === studentId.toLowerCase() &&
        data.eventName && data.eventName.toLowerCase() === currentEventName.toLowerCase()
      ) {
        existingRecord = data;
      }
    });

    const dropdown = document.getElementById("attendanceType");
    if (!dropdown) return;

    const options = dropdown.options;

    const mInDone = existingRecord?.mTimeIn && existingRecord.mTimeIn !== "--:--";
    const mOutDone = existingRecord?.mTimeOut && existingRecord.mTimeOut !== "--:--";
    const aInDone = existingRecord?.aTimeIn && existingRecord.aTimeIn !== "--:--";
    const aOutDone = existingRecord?.aTimeOut && existingRecord.aTimeOut !== "--:--";

    for (let i = 0; i < options.length; i++) {
      const optVal = options[i].value;
      options[i].disabled = false;

      if (optVal === "Morning Time In") {
        if (mInDone) options[i].disabled = true;
      } else if (optVal === "Morning Time Out") {
        if (!mInDone || mOutDone) options[i].disabled = true;
      } else if (optVal === "Afternoon Time In") {
        if (!mOutDone || aInDone) options[i].disabled = true;
      } else if (optVal === "Afternoon Time Out") {
        if (!aInDone || aOutDone) options[i].disabled = true;
      }
    }
  });
}

// ==========================================
// STUDENT VERIFICATION & ATTENDANCE MODULE
// ==========================================
async function verifyLocation() {
  if (isOtpCooldown) return;

  const activeEventEl = document.getElementById("student-active-event-display");
  const currentEventName = activeEventEl ? activeEventEl.textContent.trim() : "No Event Set";

  if (currentEventName === "No Event Set" || currentEventName.includes("Loading")) {
    alert("⚠️ Error: The administrator has not set an active event session yet.");
    return;
  }

  const studentId = document.getElementById("studentIdInput").value.trim();
  const studentName = document.getElementById("studentName").value.trim();
  const statusEl = document.getElementById("location-status");

  if (!studentId || studentId.length !== 6 || !/^\d{6}$/.test(studentId)) {
    alert("⚠️ Warning: Please enter a valid 6-digit Student ID.");
    if (statusEl) {
      statusEl.style.color = "red";
      statusEl.textContent = "❌ Invalid Student ID.";
    }
    return;
  }

  if (!studentName) {
    alert("⚠️ Warning: Please enter your Full Name.");
    if (statusEl) {
      statusEl.style.color = "red";
      statusEl.textContent = "❌ Missing Full Name.";
    }
    return;
  }

  if (!navigator.geolocation) {
    alert("Geolocation is not supported by your browser.");
    return;
  }

  if (statusEl) {
    statusEl.style.color = "#007bff";
    statusEl.textContent = "⏳ Acquiring accurate GPS location...";
  }

  showLoader("Acquiring GPS Location...");

  try {
    const position = await acquireAccuratePosition({
      desiredAccuracy: 35,
      maxAcceptableAccuracy: 250,
      sampleWindowMs: 8000,
      onProgress: (bestPos) => {
        if (statusEl && bestPos?.coords?.accuracy != null) {
          statusEl.textContent = `⏳ Refining GPS signal... (accuracy: ±${Math.round(bestPos.coords.accuracy)}m)`;
        }
      }
    });

    hideLoader();
    const userLat = position.coords.latitude;
    const userLng = position.coords.longitude;
    const gpsAccuracy = Math.round(position.coords.accuracy || 0);
    const distance = calculateDistanceMeters(userLat, userLng, CAMPUS_LAT, CAMPUS_LNG);
    userCoordinates = { lat: userLat, lng: userLng, distance: Math.round(distance) };

    if (distance <= ALLOWED_RADIUS_METERS) {
      if (statusEl) {
        statusEl.style.color = "green";
        statusEl.textContent = `📍 Location Verified (${Math.round(distance)}m from campus, GPS ±${gpsAccuracy}m)`;
      }
      generatedOTP = Math.floor(100000 + Math.random() * 900000).toString();
      const otpText = document.getElementById("generated-otp-text");
      if (otpText) otpText.textContent = generatedOTP;

      startOtpCooldownTimer();
    } else {
      if (statusEl) {
        statusEl.style.color = "red";
        statusEl.textContent = `❌ Access Denied: You are ${Math.round(distance)}m away from campus (GPS ±${gpsAccuracy}m).`;
      }
      alert(`Location Verification Failed: You are ${Math.round(distance)} meters away (GPS ±${gpsAccuracy}m).`);
    }
  } catch (error) {
    hideLoader();
    if (statusEl) {
      statusEl.style.color = error.code === "LOW_ACCURACY" ? "#e67e22" : "red";
      statusEl.textContent = error.code === "LOW_ACCURACY"
        ? `⚠️ ${error.message}`
        : "❌ Location error or permission denied.";
    }
    alert(error.code === "LOW_ACCURACY"
      ? `⚠️ ${error.message}`
      : "Please allow location access on your browser: " + error.message);
  }
}

function startOtpCooldownTimer() {
  isOtpCooldown = true;
  const otpBtn = document.getElementById("btn-send-otp");
  let timeLeft = 30;
  if (otpBtn) otpBtn.disabled = true;
  
  const cooldownInterval = setInterval(() => {
    if (otpBtn) otpBtn.textContent = `Please wait ${timeLeft}s...`;
    timeLeft--;
    if (timeLeft < 0) {
      clearInterval(cooldownInterval);
      isOtpCooldown = false;
      if (otpBtn) {
        otpBtn.disabled = false;
        otpBtn.innerHTML = `<i class="fa-solid fa-location-crosshairs" style="margin-right: 8px;"></i>Verify Location & Get OTP`;
      }
    }
  }, 1000);
}

// ==========================================
// UPDATED SUBMIT ATTENDANCE WITH LOCK & CUTOFF GUARD
// ==========================================
function getLocalDateString() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

async function submitAttendance() {
  const db = getDB();
  if (!db) {
    alert("Database connection error.");
    return;
  }

  try {
    const settingsSnapshot = await db.ref("settings").once("value");
    const settings = settingsSnapshot.val() || {};

    if (settings.isLocked === true) {
      alert("⚠️ Attendance submission blocked: The system is currently locked by the administrator.");
      return;
    }

    if (settings.cutOffTimestamp && Date.now() > settings.cutOffTimestamp) {
      alert("⏰ The submission window cut-off time has expired. Attendance is closed.");
      return;
    }
  } catch (err) {
    console.error("Error validating lock/cut-off state:", err);
  }

  const enteredCode = document.getElementById("studentOtpCode")?.value.trim();
  if (!enteredCode || enteredCode !== generatedOTP) {
    alert("Incorrect or missing verification code.");
    return;
  }

  if (userCoordinates.distance === null || userCoordinates.distance > ALLOWED_RADIUS_METERS) {
    alert("⚠️ Attendance submission blocked: You must verify that you are within the campus radius first.");
    return;
  }

  const activeEventEl = document.getElementById("student-active-event-display");
  const currentEventName = activeEventEl ? activeEventEl.textContent.trim() : "General Assembly";
  const studentId = document.getElementById("studentIdInput")?.value.trim() || "";
  const studentName = document.getElementById("studentName")?.value.trim() || "";
  const studentCourse = document.getElementById("studentCourse")?.value.trim() || "";
  const attendanceAction = document.getElementById("attendanceType")?.value || "Morning Time In";
  
  const now = new Date();
  const todayDateString = getLocalDateString(); 
  const timeString = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const locationString = userCoordinates.distance !== null 
    ? `${userCoordinates.distance}m from STI College Tagum` 
    : "STI College Tagum";

  showLoader("Submitting Attendance...");

  db.ref("attendance").once("value", (snapshot) => {
    let existingKey = null;
    let existingRecord = null;

    snapshot.forEach((childSnapshot) => {
      const data = childSnapshot.val();
      const recordDate = (data.date && data.date.length === 10) ? data.date : todayDateString; 
      
      if (
        recordDate === todayDateString && 
        data.studentId && data.studentId.toLowerCase() === studentId.toLowerCase() &&
        data.eventName && data.eventName.toLowerCase() === currentEventName.toLowerCase()
      ) {
        existingKey = childSnapshot.key;
        existingRecord = data;
      }
    });

    // 🌟 SAVE STUDENT ID TO LOCALSTORAGE FOR PASSPORT TRACKING
    if (studentId) {
      localStorage.setItem('currentStudentId', studentId);
      const cleanId = studentId.replace(/[^0-9]/g, '');
      db.ref(`students/${cleanId}/name`).set(studentName);
      db.ref(`students/${cleanId}/studentId`).set(studentId);
      
      const eventKeySlug = currentEventName.toLowerCase().replace(/[^a-z0-9]/g, '_');
      db.ref(`students/${cleanId}/attendedEvents/${eventKeySlug}`).set(true);
    }

    if (attendanceAction === "Morning Time In") {
      const payload = {
        date: todayDateString,
        eventName: currentEventName,
        studentId: studentId,
        name: studentName,
        course: studentCourse,
        mTimeIn: timeString,
        mTimeOut: existingRecord?.mTimeOut || "--:--",
        aTimeIn: existingRecord?.aTimeIn || "--:--",
        aTimeOut: existingRecord?.aTimeOut || "--:--",
        location: locationString
      };

      const promise = existingKey 
        ? db.ref("attendance/" + existingKey).update(payload)
        : db.ref("attendance").push().set(payload);

      promise.then(() => {
        hideLoader();
        showAttendanceReceipt({
          eventName: currentEventName,
          name: studentName,
          studentId: studentId,
          course: studentCourse,
          action: attendanceAction,
          time: timeString,
          location: locationString
        });
        resetStudentForm();
      }).catch(err => { hideLoader(); alert("Error: " + err.message); });

    } else {
      const updates = {};
      if (attendanceAction === "Morning Time Out") updates.mTimeOut = timeString;
      if (attendanceAction === "Afternoon Time In") updates.aTimeIn = timeString;
      if (attendanceAction === "Afternoon Time Out") updates.aTimeOut = timeString;
      updates.location = locationString;
      updates.date = todayDateString;

      const promise = existingKey 
        ? db.ref("attendance/" + existingKey).update(updates)
        : db.ref("attendance").push().set({
            date: todayDateString,
            eventName: currentEventName,
            studentId: studentId,
            name: studentName,
            course: studentCourse,
            mTimeIn: "--:--",
            mTimeOut: updates.mTimeOut || "--:--",
            aTimeIn: updates.aTimeIn || "--:--",
            aTimeOut: updates.aTimeOut || "--:--",
            location: locationString
          });

      promise.then(() => {
        hideLoader();
        showAttendanceReceipt({
          eventName: currentEventName,
          name: studentName,
          studentId: studentId,
          course: studentCourse,
          action: attendanceAction,
          time: timeString,
          location: locationString
        });
        resetStudentForm();
      }).catch(err => { hideLoader(); alert("Error: " + err.message); });
    }
  });
}

// 🌟 LISTEN TO TYPING OUTSIDE THE FUNCTION SO IT CAPTURES ID INSTANTLY
document.getElementById('studentIdInput').addEventListener('input', (e) => {
  const enteredId = e.target.value.trim();
  if (enteredId.length > 0) {
    localStorage.setItem('currentStudentId', enteredId);
  }
});

function resetStudentForm() {
  const ids = ["studentIdInput", "studentName", "studentCourse", "studentOtpCode"];
  ids.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });
  const statusEl = document.getElementById("location-status");
  if (statusEl) statusEl.textContent = "";
  const otpText = document.getElementById("generated-otp-text");
  if (otpText) otpText.textContent = "";
  userCoordinates = { lat: null, lng: null, distance: null };
  generatedOTP = null;
}

// ==========================================
// RECEIPT MODAL & IMAGE EXPORT HELPERS
// ==========================================
function showAttendanceReceipt(details) {
  const eventEl = document.getElementById("receipt-event");
  const nameEl = document.getElementById("receipt-name");
  const idEl = document.getElementById("receipt-id");
  const courseEl = document.getElementById("receipt-course");
  const actionEl = document.getElementById("receipt-action");
  const timeEl = document.getElementById("receipt-time");
  const locationEl = document.getElementById("receipt-location");
  const modalEl = document.getElementById("receiptModal");

  if (eventEl) eventEl.textContent = details.eventName;
  if (nameEl) nameEl.textContent = details.name;
  if (idEl) idEl.textContent = details.studentId;
  if (courseEl) courseEl.textContent = details.course || "N/A";
  if (actionEl) actionEl.textContent = details.action;
  if (timeEl) timeEl.textContent = details.time;
  if (locationEl) locationEl.textContent = details.location;

  if (modalEl) modalEl.style.setProperty("display", "block", "important");
}

function closeReceiptModal() {
  const modalEl = document.getElementById("receiptModal");
  if (modalEl) {
    modalEl.style.setProperty("display", "none", "important");
  }
}

function downloadReceiptImage() {
  const receiptElement = document.querySelector("#receiptModal .modal-content");
  if (!receiptElement) return;

  const actionButtons = receiptElement.querySelector("div[style*='display: flex']");
  if (actionButtons) actionButtons.style.display = "none";

  if (typeof html2canvas === "function") {
    html2canvas(receiptElement, { 
      scale: 2, 
      useCORS: true, 
      allowTaint: true 
    }).then((canvas) => {
      if (actionButtons) actionButtons.style.display = "flex";

      const imageURL = canvas.toDataURL("image/png");
      const downloadLink = document.createElement("a");
      downloadLink.href = imageURL;
      downloadLink.download = "Attendance-Receipt.png";
      document.body.appendChild(downloadLink);
      downloadLink.click();
      document.body.removeChild(downloadLink);
    }).catch((err) => {
      if (actionButtons) actionButtons.style.display = "flex";
      alert("Failed to save receipt image: " + err.message);
    });
  } else {
    if (actionButtons) actionButtons.style.display = "flex";
    alert("html2canvas library is not loaded.");
  }
}

// Global window exposure
window.verifyLocation = verifyLocation;
window.submitAttendance = submitAttendance;
window.showAttendanceReceipt = showAttendanceReceipt;
window.closeReceiptModal = closeReceiptModal;
window.downloadReceiptImage = downloadReceiptImage;