function toggleArchiveDropdown(key) {
  const detailsEl = document.getElementById(`archive-details-${key}`);
  const btnEl = document.getElementById(`btn-toggle-${key}`);
  if (!detailsEl || !btnEl) return;

  if (detailsEl.style.display === "none" || detailsEl.style.display === "") {
    detailsEl.style.display = "block";
    btnEl.innerHTML = `<i class="fa-solid fa-chevron-up" style="margin-right: 2px;"></i>Hide`;
  } else {
    detailsEl.style.display = "none";
    btnEl.innerHTML = `<i class="fa-solid fa-chevron-down" style="margin-right: 2px;"></i>View`;
  }
}

function deleteRecord(key) {
  const db = getDB();
  if (db && confirm("Delete this log?")) db.ref("attendance/" + key).remove();
}

function clearAllRecords() {
  const db = getDB();
  if (db && confirm("Clear ALL records?")) db.ref("attendance").remove();
}

function filterTable() {
  const searchInput = document.getElementById("adminSearch");
  const rows = document.querySelectorAll("#attendanceTable tr");
  if (!searchInput) return;
  const filter = searchInput.value.toUpperCase();
  rows.forEach(row => {
    row.style.display = row.textContent.toUpperCase().includes(filter) ? "" : "none";
  });
}

function exportToCSV() {
  const db = getDB();
  if (!db) return;

  showLoader("Exporting CSV Report...");

  db.ref("attendance").once("value", (snapshot) => {
    hideLoader();
    let csvContent = "data:text/csv;charset=utf-8,Event Name,Student ID,Student Name,Course / Track,Date,Time In,Time Out,Location\n";
    snapshot.forEach((childSnapshot) => {
      const data = childSnapshot.val();
      csvContent += `"${data.eventName || "General"}","${data.studentId || "N/A"}","${data.name}","${data.course}","${data.date || "N/A"}","${data.timeIn || "--:--"}","${data.timeOut || "--:--"}","${(data.location || "STI College Tagum").replace(/,/g, " ")}"\n`;
    });
    const link = document.createElement("a");
    link.setAttribute("href", encodeURI(csvContent));
    link.setAttribute("download", `STI_Tagum_Attendance.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  });
}

function toggleAttendanceLock() {
  const db = getDB();
  if (!db) return;
  
  db.ref("settings/isLocked").once("value", (snapshot) => {
    const currentState = snapshot.val() === true;
    const nextState = !currentState;
    
    db.ref("settings").update({ isLocked: nextState }).then(() => {
      console.log("Attendance lock state successfully toggled to:", nextState);
    }).catch((err) => {
      alert("Error updating lock state: " + err.message);
    });
  });
}

// ==========================================
// BULLETPROOF LIVE RECORDS & LOCATION LOADER
// ==========================================
function loadLiveRecords() {
  const db = getDB();
  if (!db) return;

  const tableBody = document.getElementById("attendanceTable");
  const metricTotal = document.getElementById("metricTotal");
  const metricCourses = document.getElementById("metricCourses");

  db.ref("attendance").on("value", (snapshot) => {
    if (tableBody) tableBody.innerHTML = "";

    if (!snapshot.exists()) {
      if (tableBody) {
        tableBody.innerHTML = `<tr><td colspan="9" style="text-align: center; padding: 20px; color: #6c757d;">No attendance records found.</td></tr>`;
      }
      if (metricTotal) metricTotal.textContent = "0";
      if (metricCourses) metricCourses.textContent = "0";
      return;
    }

    let totalEntries = 0;
    const uniqueCourses = new Set();

    snapshot.forEach((childSnapshot) => {
      const data = childSnapshot.val();
      totalEntries++;

      if (data.course) {
        uniqueCourses.add(data.course.trim().toUpperCase());
      }

      if (tableBody) {
        const eventName = data.eventName || "General";
        const studentId = data.studentId || "N/A";
        const name = data.name || "Unknown";
        const course = data.course || "N/A";
        const mTimeIn = data.mTimeIn || "--:--";
        const mTimeOut = data.mTimeOut || "--:--";
        const aTimeIn = data.aTimeIn || "--:--";
        const aTimeOut = data.aTimeOut || "--:--";
        
        // Comprehensive check for any location variant saved in database
        const locationText = data.location || data.locationString || data.loc || "STI College Tagum";


        const row = document.createElement("tr");
        row.innerHTML = `
          <td>${eventName}</td>
          <td>${studentId}</td>
          <td>${name}</td>
          <td>${course}</td>
          <td>${mTimeIn}</td>
          <td>${mTimeOut}</td>
          <td>${aTimeIn}</td>
          <td>${aTimeOut}</td>
          <td style="color: #000000 inherit !important; font-weight: bold !important; visibility: visible !important; display: table-cell !important;">${locationText}</td>
        `;
        tableBody.appendChild(row);
      }
    });

    if (metricTotal) metricTotal.textContent = totalEntries;
    if (metricCourses) metricCourses.textContent = uniqueCourses.size;
  });
}

document.addEventListener("DOMContentLoaded", () => {
  loadLiveRecords();
});

window.loadLiveRecords = loadLiveRecords;


