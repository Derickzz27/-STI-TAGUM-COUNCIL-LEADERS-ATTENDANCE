// ==========================================
// LOCK / UNLOCK CONTROLS
// ==========================================
function toggleAttendanceLock() {
  const db = getDB();
  if (!db) {
    alert("Database connection error.");
    return;
  }

  const statusLabel = document.getElementById("lock-status-label");
  if (!statusLabel) return;

  const isCurrentlyLocked = statusLabel.textContent.includes("LOCKED");
  const newLockState = !isCurrentlyLocked; 

  db.ref("settings/isLocked").set(newLockState).then(() => {
    updateLockUI(newLockState);
  }).catch((error) => {
    alert("Failed to update lock status: " + error.message);
  });
}

function updateLockUI(isLocked) {
  const statusLabel = document.getElementById("lock-status-label");
  const toggleBtn = document.getElementById("btn-toggle-lock");
  const closedBanner = document.getElementById("attendance-closed-banner");
  const studentForm = document.getElementById("attendance-form-container");

  if (isLocked) {
    if (statusLabel) {
      statusLabel.innerHTML = `<i class="fa-solid fa-lock" style="margin-right: 4px;"></i>LOCKED (Submissions Disabled)`;
      statusLabel.style.color = "#dc3545";
      statusLabel.classList.add("status-locked-pulse");
    }
    if (toggleBtn) {
      toggleBtn.innerHTML = `<i class="fa-solid fa-lock-open"></i> <span>Unlock Attendance</span>`;
      toggleBtn.className = "btn-success";
    }
    // Forcefully hide form and show banner using setProperty with "important"
    if (closedBanner) closedBanner.style.setProperty("display", "block", "important");
    if (studentForm) studentForm.style.setProperty("display", "none", "important");
  } else {
    if (statusLabel) {
      statusLabel.innerHTML = `<i class="fa-solid fa-circle-check" style="margin-right: 10px;"></i>OPEN (Accepting Submissions)`;
      statusLabel.style.color = "#28a745";
      statusLabel.classList.remove("status-locked-pulse");
    }
    if (toggleBtn) {
      toggleBtn.innerHTML = `<i class="fa-solid fa-lock"></i> <span>Lock Attendance</span>`;
      toggleBtn.className = "btn-danger";
    }
    // Forcefully show form and hide banner
    if (closedBanner) closedBanner.style.setProperty("display", "none", "important");
    if (studentForm) studentForm.style.setProperty("display", "block", "important");
  }
}

// Also allow pressing 'Enter' on the password field to trigger login
function handleAdminKeydown(event) {
  if (event.key === "Enter") {
    event.preventDefault();
    unlockAdminPanel();
  }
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
// STUDENT VERIFICATION & ATTENDANCE MODULE
// ==========================================
async function verifyLocation() {
  if (!navigator.geolocation) {
    alert("Geolocation is not supported by your browser.");
    return;
  }

  const locationStatus = document.getElementById("location-status");
  const otpBtn = document.getElementById("btn-send-otp");

  if (locationStatus) {
    locationStatus.innerHTML = `⏳ Acquiring accurate GPS location...`;
    locationStatus.style.color = "#007bff";
  }

  if (otpBtn) {
    otpBtn.disabled = true;
    otpBtn.style.opacity = "0.6";
  }

  showLoader("Acquiring GPS Location...");

  try {
    const position = await acquireAccuratePosition({
      desiredAccuracy: 35,
      maxAcceptableAccuracy: 250,
      sampleWindowMs: 8000,
      onProgress: (bestPos) => {
        if (locationStatus && bestPos?.coords?.accuracy != null) {
          locationStatus.innerHTML = `⏳ Refining GPS signal... (accuracy: ±${Math.round(bestPos.coords.accuracy)}m)`;
        }
      }
    });

    hideLoader();
    userCoordinates.lat = position.coords.latitude;
    userCoordinates.lng = position.coords.longitude;
    const gpsAccuracy = Math.round(position.coords.accuracy || 0);

    const distance = calculateDistanceMeters(
      userCoordinates.lat,
      userCoordinates.lng,
      CAMPUS_LAT,
      CAMPUS_LNG
    );
    userCoordinates.distance = distance;

    if (locationStatus) {
      if (distance <= ALLOWED_RADIUS_METERS) {
        locationStatus.innerHTML = `✅ Within campus bounds (${Math.round(distance)}m, GPS ±${gpsAccuracy}m)`;
        locationStatus.style.color = "#28a745";

        if (otpBtn) {
          otpBtn.disabled = false;
          otpBtn.style.opacity = "1";
        }
        generateOTPCode();
      } else {
        locationStatus.innerHTML = `❌ Out of bounds! You are ${Math.round(distance)}m away (Max: ${ALLOWED_RADIUS_METERS}m, GPS ±${gpsAccuracy}m)`;
        locationStatus.style.color = "#dc3545";

        if (otpBtn) {
          otpBtn.disabled = false;
          otpBtn.style.opacity = "1";
        }
        alert(`❌ Verification Failed: You are outside the allowed campus radius (${Math.round(distance)}m away, GPS ±${gpsAccuracy}m).`);
      }
    }
  } catch (error) {
    hideLoader();
    if (locationStatus) {
      locationStatus.innerHTML = error.code === "LOW_ACCURACY"
        ? `⚠️ ${error.message}`
        : `❌ Location access denied or failed.`;
      locationStatus.style.color = error.code === "LOW_ACCURACY" ? "#e67e22" : "#dc3545";
    }
    if (otpBtn) {
      otpBtn.disabled = false;
      otpBtn.style.opacity = "1";
    }
    alert(error.code === "LOW_ACCURACY" ? `⚠️ ${error.message}` : "Error retrieving location: " + error.message);
  }
}

function generateOTPCode() {
  if (isOtpCooldown) return;
  
  generatedOTP = Math.floor(100000 + Math.random() * 900000).toString();
  
  const otpTextSpan = document.getElementById("generated-otp-text");
  if (otpTextSpan) {
    otpTextSpan.textContent = generatedOTP;
  }
  
  isOtpCooldown = true;
  let cooldownTime = 30;
  const otpBtn = document.getElementById("btn-send-otp");
  
  if (otpBtn) {
    otpBtn.disabled = true;
    otpBtn.style.opacity = "0.6";
  }

  const cooldownInterval = setInterval(() => {
    cooldownTime--;
    if (otpBtn) {
      otpBtn.innerHTML = `<i class="fa-solid fa-location-crosshairs" style="margin-right: 8px;"></i>Resend OTP (${cooldownTime}s)`;
    }
    
    if (cooldownTime <= 0) {
      clearInterval(cooldownInterval);
      isOtpCooldown = false;
      if (otpBtn) {
        otpBtn.disabled = false;
        otpBtn.style.opacity = "1";
        otpBtn.innerHTML = `<i class="fa-solid fa-location-crosshairs" style="margin-right: 8px;"></i>Verify Location & Get OTP`;
      }
    }
  }, 1000);
}

function verifyOTPInput() {
  const userOtpInput = document.getElementById("studentOtpCode");
  if (!userOtpInput) return false;

  if (!generatedOTP) {
    alert("Please verify your location first to generate an OTP.");
    return false;
  }

  if (userOtpInput.value.trim() === generatedOTP) {
    return true;
  } else {
    alert("❌ Invalid Verification Code. Please check your code and try again.");
    return false;
  }
}

async function submitAttendance() {
  const db = getDB();
  if (!db) {
    alert("Database connection error.");
    return;
  }

  const actionType = document.getElementById("attendanceType")?.value || "Time In";
}
  // === TIME WINDOW VALIDATION CHECK ===
  showLoader("Validating time window...");
  const isWithinWindow = await validateAttendanceTimeWindow(actionType);
  if (!isWithinWindow) {
    hideLoader();
    return;
  }
  // ===================================

  if (userCoordinates.distance === null || userCoordinates.distance > ALLOWED_RADIUS_METERS) {
    hideLoader();
    alert("⚠️ Attendance submission blocked: You must verify that you are within the campus radius first.");
    return;
  }

  if (!verifyOTPInput()) {
    return;
  }
  
  const studentId = document.getElementById("studentIdInput")?.value.trim();
  const name = document.getElementById("studentName")?.value.trim();
  const course = document.getElementById("studentCourse")?.value.trim();
  const actionType = document.getElementById("attendanceType")?.value || "Time In";

  if (!studentId || !name || !course) {
    alert("Please fill in all required student details fields.");
    return;
  }

  // FIXED: Now uses the robust YYYY-MM-DD generator instead of locale strings
  const todayDateString = getLocalDateString();

  const lastAttendanceDate = localStorage.getItem("stcl_last_attendance_date");
  if (lastAttendanceDate !== todayDateString) {
    localStorage.setItem("stcl_last_attendance_date", todayDateString);
    localStorage.setItem("stcl_device_morning_in_completed", "false");
    localStorage.setItem("stcl_device_morning_out_completed", "false");
    localStorage.setItem("stcl_device_afternoon_in_completed", "false");
    localStorage.setItem("stcl_device_afternoon_out_completed", "false");
  }
  
  const activeEventEl = document.getElementById("current-event-label");
  const eventName = activeEventEl ? activeEventEl.textContent.trim() : "General";
  const timeString = new Date().toLocaleTimeString();
  const locationString = "STI College Tagum";

  showLoader("Submitting Attendance...");

  db.ref("attendance").once("value", (snapshot) => {
    let existingRecordKey = null;
    let existingRecordData = null;

    snapshot.forEach((childSnapshot) => {
      const data = childSnapshot.val();
      const recordEvent = data.eventName || "General";
      const recordStudentId = data.studentId || "";
      const recordDate = data.date || todayDateString;

      if (
        recordStudentId.toLowerCase() === studentId.toLowerCase() &&
        recordEvent.toLowerCase() === eventName.toLowerCase() &&
        recordDate === todayDateString
      ) {
        existingRecordKey = childSnapshot.key;
        existingRecordData = data;
      }
    });

    if (actionType === "Morning Time In") {
      if (localStorage.getItem("stcl_device_morning_in_completed") === "true") {
        hideLoader();
        alert("⚠️ Device Security Restriction: This device has already been used for Morning Time In today.");
        return;
      }
    }

    if (actionType === "Afternoon Time In") {
      if (localStorage.getItem("stcl_device_afternoon_in_completed") === "true") {
        hideLoader();
        alert("⚠️ Device Security Restriction: This device has already been used for Afternoon Time In today.");
        return;
      }
    }

    if (actionType.includes("In") || actionType === "Time In") {
      const payload = {
        eventName: eventName,
        studentId: studentId,
        name: name,
        course: course,
        date: todayDateString,
        location: locationString,
        mTimeIn: actionType === "Morning Time In" ? timeString : (existingRecordData?.mTimeIn || "--:--"),
        mTimeOut: existingRecordData ? (existingRecordData.mTimeOut || "--:--") : "--:--",
        aTimeIn: actionType === "Afternoon Time In" ? timeString : (existingRecordData?.aTimeIn || "--:--"),
        aTimeOut: existingRecordData ? (existingRecordData.aTimeOut || "--:--") : "--:--"
      };

      const writePromise = existingRecordKey 
        ? db.ref("attendance/" + existingRecordKey).update(payload)
        : db.ref("attendance").push().set(payload);

      writePromise.then(() => {
        hideLoader();
        localStorage.setItem("stcl_last_attendance_date", todayDateString);
        
        if (actionType === "Morning Time In") {
          localStorage.setItem("stcl_device_morning_in_completed", "true");
        } else if (actionType === "Afternoon Time In") {
          localStorage.setItem("stcl_device_afternoon_in_completed", "true");
        }

        showAttendanceReceipt({
          eventName: eventName,
          name: name,
          studentId: studentId,
          course: course,
          action: actionType,
          time: timeString,
          location: locationString
        });

        alert(`✅ Attendance (${actionType}) successfully recorded!`);
        resetStudentForm();
      }).catch((err) => {
        hideLoader();
        alert("Submission Error: " + err.message);
      });

    } else {
      if (!existingRecordKey || !existingRecordData) {
        hideLoader();
        alert("⚠️ You cannot proceed to time out because you do not have a corresponding time in recorded for today.");
        return;
      }

      const updates = {};
      if (actionType === "Morning Time Out") {
        if (localStorage.getItem("stcl_device_morning_out_completed") === "true") {
          hideLoader();
          alert("⚠️ Device Security Restriction: This device has already been used for Morning Time Out today.");
          return;
        }
        updates.mTimeOut = timeString;
      } else {
        if (localStorage.getItem("stcl_device_afternoon_out_completed") === "true") {
          hideLoader();
          alert("⚠️ Device Security Restriction: This device has already been used for Afternoon Time Out today.");
          return;
        }
        updates.aTimeOut = timeString;
      }
      updates.location = locationString;

      db.ref("attendance/" + existingRecordKey).update(updates).then(() => {
        hideLoader();

        if (actionType === "Morning Time Out") {
          localStorage.setItem("stcl_device_morning_out_completed", "true");
        } else {
          localStorage.setItem("stcl_device_afternoon_out_completed", "true");
        }

        showAttendanceReceipt({
          eventName: eventName,
          name: existingRecordData.name,
          studentId: studentId,
          course: existingRecordData.course,
          action: actionType,
          time: timeString,
          location: locationString
        });

        alert(`✅ Attendance (${actionType}) successfully recorded!`);
        resetStudentForm();
      }).catch((err) => {
        hideLoader();
        alert("Submission Error: " + err.message);
      });
    }
  });


function resetStudentForm() {
  const studentIdInput = document.getElementById("studentIdInput");
  const studentNameInput = document.getElementById("studentName");
  const studentCourseInput = document.getElementById("studentCourse");
  const studentOtpCodeInput = document.getElementById("studentOtpCode");
  const generatedOtpText = document.getElementById("generated-otp-text");
  const locationStatus = document.getElementById("location-status");

  if (studentIdInput) studentIdInput.value = "";
  if (studentNameInput) studentNameInput.value = "";
  if (studentCourseInput) studentCourseInput.value = "";
  if (studentOtpCodeInput) studentOtpCodeInput.value = "";
  if (generatedOtpText) generatedOtpText.textContent = "";
  if (locationStatus) locationStatus.innerHTML = "";

  userCoordinates = { lat: null, lng: null, distance: null };
  generatedOTP = null;
}

function startAdminLiveClock() {
  const clockElement = document.getElementById("adminLiveClock");
  if (!clockElement) return;

  setInterval(() => {
    const now = new Date();
    clockElement.textContent = now.toLocaleTimeString();
  }, 1000);
}

// ==========================================
// GLOBAL EXPORTS & INITIAL LOAD LISTENERS
// ==========================================
window.updateActiveEvent = updateActiveEvent;
window.clearActiveEvent = clearActiveEvent;
window.archiveActiveEvent = archiveActiveEvent;
window.deleteArchivedEvent = deleteArchivedEvent;
window.editArchive = editArchive;
window.toggleArchiveRegistry = toggleArchiveRegistry;
window.toggleArchiveDropdown = toggleArchiveDropdown;
window.toggleAttendanceLock = toggleAttendanceLock;
window.verifyLocation = verifyLocation;
window.generateOTPCode = generateOTPCode;
window.verifyOTPInput = verifyOTPInput;
window.submitAttendance = submitAttendance;
window.showAttendanceReceipt = showAttendanceReceipt;
window.closeReceiptModal = closeReceiptModal;
window.downloadReceiptImage = downloadReceiptImage;
window.unlockAdminPanel = unlockAdminPanel;

document.addEventListener("DOMContentLoaded", () => {
  startAdminLiveClock();
  listenToLockState();

  // FIX: Direct event listener added to ensure Access Dashboard button works reliably
  const unlockBtn = document.getElementById("btn-unlock-admin");
  if (unlockBtn) {
    unlockBtn.addEventListener("click", (e) => {
      e.preventDefault();
      unlockAdminPanel();
    });
  }

  const db = getDB();
  if (db) {
    db.ref("settings/isLocked").once("value", (snapshot) => {
      const isLocked = snapshot.val() === true;
      updateLockUI(isLocked);
    });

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
        const isLocked = lockSnap.val() === true;
        updateEventStatusIndicators(isLocked, currentEventName);
      });
    });

    loadArchivedRecords();
  }
});