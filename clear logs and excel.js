// ==========================================
// CLEAR LOGS AND EXCEL EXPORT FUNCTIONALITY
// ==========================================

// Function to clear the live registry and safely archive records to the Clearance Registry
function clearAndArchiveLiveRegistry() {
  if (!confirm("Are you sure you want to clear the live registry? Current records will be safely archived to the Clearance Registry.")) return;

  const db = getDB();
  if (!db) {
    alert("Database connection error.");
    return;
  }

  // 1. Fetch current live attendance data
  db.ref("attendance").once("value", (snapshot) => {
    const liveData = snapshot.val();
    if (!liveData) {
      alert("No active attendance records to archive.");
      return;
    }

    // 2. Push/Save these records to a permanent clearance/archive node in Firebase
    db.ref("clearanceArchive").push(liveData)
      .then(() => {
        // 3. Once safely archived, clear the active live attendance table/node
        return db.ref("attendance").remove();
      })
      .then(() => {
        // 4. Update the UI table instantly
        const liveTableBody = document.getElementById("attendanceTable"); // Matches your attendanceTable ID in HTML
        if (liveTableBody) {
          liveTableBody.innerHTML = `<tr><td colspan="10" style="text-align: center; padding: 20px; opacity: 0.7;">No active attendance records.</td></tr>`;
        }
        
        // Reset metrics counter visually if available
        const metricTotal = document.getElementById("metricTotal");
        if (metricTotal) metricTotal.textContent = "0";

        alert("✅ Live registry cleared! Records have been successfully moved to the Clearance Registry.");
      })
      .catch((error) => {
        console.error("Error archiving records:", error);
        alert("Failed to archive records: " + error.message);
      });
  });
}

// Fallback old clear function just in case it's called elsewhere
function clearLogs() {
  clearAndArchiveLiveRegistry();
}

// Function to export live table data to CSV/Excel
function exportCSV() {
  const db = getDB();
  if (!db) {
    alert("Database connection error.");
    return;
  }

  db.ref("attendance").once("value", (snapshot) => {
    const data = snapshot.val();
    if (!data) {
      alert("No records available to export.");
      return;
    }

    let csvContent = "Event,Student ID,Full Name,Program,Morning Time In,Morning Time Out,Afternoon Time In,Afternoon Time Out,Location\r\n";

    Object.values(data).forEach(log => {
      const event = `"${(log.eventName || 'General').replace(/"/g, '""')}"`;
      const id = `"${(log.studentId || log.studId || log.student_id || '').replace(/"/g, '""')}"`;
      const name = `"${(log.name || log.studentName || log.fullName || '').replace(/"/g, '""')}"`;
      const program = `"${(log.course || log.program || '').replace(/"/g, '""')}"`;
      const mIn = `"${(log.mTimeIn || '--').replace(/"/g, '""')}"`;
      const mOut = `"${(log.mTimeOut || '--').replace(/"/g, '""')}"`;
      const aIn = `"${(log.aTimeIn || '--').replace(/"/g, '""')}"`;
      const aOut = `"${(log.aTimeOut || '--').replace(/"/g, '""')}"`;
      const loc = `"${(log.location || '').replace(/"/g, '""')}"`;

      csvContent += `${event},${id},${name},${program},${mIn},${mOut},${aIn},${aOut},${loc}\r\n`;
    });

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `Live_Attendance_Registry_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  });
}