// ==========================================
// STUDENT ID VALIDATION MODULE
// ==========================================
function validateStudentID(studentId) {
  // Regex: Checks if the string consists of exactly 6 digits
  const idPattern = /^\d{6}$/;
  return idPattern.test(studentId);
}

// Example usage inside your submit/save function:
function handleStudentSubmit() {
  const idInput = document.getElementById("studentIdInput");
  if (!idInput) return;

  const enteredId = idInput.value.trim();

  if (!validateStudentID(enteredId)) {
    alert("Please enter a valid Student ID (must be exactly 6 numbers).");
    return;
  }

  // Proceed with saving or logging data...
  console.log("Valid Student ID:", enteredId);
}


// Function to dynamically update the System Status card
function updateSystemStatus(status, message = "") {
  const statusText = document.getElementById("metricPeak");
  const statusCard = statusText ? statusText.closest(".metric-card") : null;

  if (!statusText) return;

  if (status === "optimal") {
    statusText.textContent = "Optimal";
    statusText.style.color = "#10b981"; // Green
    if (statusCard) statusCard.style.borderColor = "rgba(16, 185, 129, 0.3)";
  } else if (status === "warning") {
    statusText.textContent = message || "Degraded";
    statusText.style.color = "#f59e0b"; // Yellow/Orange
    if (statusCard) statusCard.style.borderColor = "rgba(245, 158, 11, 0.3)";
  } else if (status === "error") {
    statusText.textContent = message || "Offline";
    statusText.style.color = "#ef4444"; // Red
    if (statusCard) statusCard.style.borderColor = "rgba(239, 68, 68, 0.3)";
  }
}

// Automatically detect if the browser loses internet connection
window.addEventListener('offline', () => {
  updateSystemStatus("error", "No Connection");
});

window.addEventListener('online', () => {
  updateSystemStatus("optimal");
});

function saveAttendanceToStorage(attendanceData) {
  try {
    // Your current saving logic, for example:
    let existingLogs = JSON.parse(localStorage.getItem("attendanceLogs")) || [];
    existingLogs.push(attendanceData);
    localStorage.setItem("attendanceLogs", JSON.stringify(existingLogs));

    // If saving works successfully:
    updateSystemStatus("optimal");

  } catch (error) {
    console.error("Storage error:", error);
    
    // 👉 INSERT IT HERE: Runs if saving to storage fails
    updateSystemStatus("error", "Storage Full");
  }
}

