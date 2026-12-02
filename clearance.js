// ==========================================
// CLEARANCE MODULE
// ==========================================

function openClearanceModal() {
    const db = getDB();
    if (!db) {
      console.error("Database connection (getDB) returned null!");
      return;
    }

    const clearanceModal = document.getElementById("clearanceModal");
    const tableBody = document.getElementById("clearanceTableBody");
    
    if (!clearanceModal || !tableBody) {
      console.error("Modal or table body element missing from DOM!");
      return;
    }

    // Show loading state
    tableBody.innerHTML = `<tr><td colspan="4" style="text-align: center; padding: 20px;">Loading clearance records...</td></tr>`;
    
    clearanceModal.style.display = "flex";
    setTimeout(() => clearanceModal.classList.add("show"), 10);

    // Fetch both students and archives to combine data accurately
    Promise.all([
      db.ref("students").once("value"),
      db.ref("archivedEvents").once("value")
    ]).then(([studentsSnap, archivesSnap]) => {
      const students = studentsSnap.val() || {};

      tableBody.innerHTML = "";
      const studentIds = Object.keys(students);

      if (studentIds.length === 0) {
        tableBody.innerHTML = `<tr><td colspan="4" style="text-align: center; padding: 20px;">No students found in the database.</td></tr>`;
        return;
      }

      studentIds.forEach(id => {
        const student = students[id];
        const studentName = student.name || `Student ${id}`;
        const clearanceData = student.yearEndClearance || {};
        const permanentBadges = student.permanentBadges || {};
        const attendedCount = Object.keys(permanentBadges).length;

        const status = clearanceData.status || "PENDING";
        
        let statusBadge = "";
        let actionButtons = "";

        if (status === "CLEARED") {
          statusBadge = `<span style="background: rgba(16, 185, 129, 0.15); color: #10b981; padding: 4px 10px; border-radius: 9999px; font-weight: 600; font-size: 0.85rem; border: 1px solid #10b981;">CLEARED</span>`;
          actionButtons = `
            <button type="button" onclick="adminSetPendingClearance('${id}')" style="background: #eab308; color: white; border: none; padding: 6px 10px; border-radius: 4px; cursor: pointer; font-size: 11px; font-weight: 600;">⏳ Pending</button>
            <button type="button" onclick="revokeClearance('${id}')" style="background: #ef4444; color: white; border: none; padding: 6px 10px; border-radius: 4px; cursor: pointer; font-size: 11px; font-weight: 600;">↺ Revoke</button>
          `;
        } else if (status === "SANCTIONED") {
          statusBadge = `<span style="background: rgba(239, 68, 68, 0.15); color: #ef4444; padding: 4px 10px; border-radius: 9999px; font-weight: 600; font-size: 0.85rem; border: 1px solid #ef4444;" class="badge-sanctioned">SANCTIONED</span>`;
          actionButtons = `
            <button type="button" onclick="adminSetPendingClearance('${id}')" style="background: #eab308; color: white; border: none; padding: 6px 10px; border-radius: 4px; cursor: pointer; font-size: 11px; font-weight: 600;">⏳ Pending</button>
            <button type="button" onclick="grantStudentClearance('${id}')" style="background: #10b981; color: white; border: none; padding: 6px 10px; border-radius: 4px; cursor: pointer; font-size: 11px; font-weight: 600;">✓ Grant</button>
          `;
        } else {
          statusBadge = `<span style="background: rgba(234, 179, 8, 0.15); color: #eab308; padding: 4px 10px; border-radius: 9999px; font-weight: 600; font-size: 0.85rem; border: 1px solid #eab308;">PENDING</span>`;
          actionButtons = `
            <button type="button" onclick="grantStudentClearance('${id}')" style="background: #10b981; color: white; border: none; padding: 6px 10px; border-radius: 4px; cursor: pointer; font-size: 11px; font-weight: 600;">✓ Grant</button>
            <button type="button" onclick="revokeClearance('${id}')" style="background: #ef4444; color: white; border: none; padding: 6px 10px; border-radius: 4px; cursor: pointer; font-size: 11px; font-weight: 600;">✕ Sanction</button>
          `;
        }

        const row = document.createElement("tr");
        row.style.borderBottom = "1px solid var(--border-color, #334155)";
        row.innerHTML = `
          <td style="padding: 12px; color: var(--text-main);">${studentName}</td>
          <td style="padding: 12px; color: var(--text-muted);">${id}</td>
          <td style="padding: 12px; color: var(--text-main); font-weight: 600;">${attendedCount} Event(s) Earned</td>
          <td style="padding: 12px; text-align: center;">
            <div style="display: flex; gap: 6px; justify-content: center; align-items: center;">
              ${statusBadge}
              ${actionButtons}
            </div>
          </td>
        `;
        tableBody.appendChild(row);
      });
    }).catch((error) => {
      console.error("Firebase read failed:", error);
      tableBody.innerHTML = `<tr><td colspan="4" style="text-align: center; padding: 20px; color: #dc2626;">Error loading data. Check console.</td></tr>`;
    });
}

function closeClearanceModal() {
  const modal = document.getElementById("clearanceModal");
  if (!modal) return;
  modal.classList.remove("show");
  setTimeout(() => {
    modal.style.display = "none";
  }, 400);
}

function grantStudentClearance(studentId) {
  const db = getDB();
  db.ref(`students/${studentId}/yearEndClearance`).set({
    status: "CLEARED",
    clearedAt: new Date().toISOString()
  }).then(() => {
    openClearanceModal();
  });
}

function revokeClearance(studentId) {
  const db = getDB();
  db.ref(`students/${studentId}/yearEndClearance`).set({
    status: "SANCTIONED",
    revokedAt: new Date().toISOString()
  }).then(() => {
    openClearanceModal();
  });
}

function adminSetPendingClearance(studentId) {
  const db = getDB();
  db.ref(`students/${studentId}/yearEndClearance`).set({
    status: "PENDING",
    updatedAt: new Date().toISOString()
  }).then(() => {
    if (typeof openClearanceModal === 'function' && document.getElementById("clearanceModal")?.style.display === "flex") {
      openClearanceModal();
    } else if (typeof loadAllStudentsClearance === 'function') {
      loadAllStudentsClearance();
    }
  });
}

// Function to fetch and load overall clearance records directly from Firebase into the modal table
async function loadAllStudentsClearance() {
  const clearanceTableBody = document.getElementById("clearanceTableBody");
  if (!clearanceTableBody) return;

  const isLightMode = document.body.classList.contains("light-theme") || 
                      document.documentElement.classList.contains("light-theme") || 
                      !document.body.classList.contains("dark-mode");

  const textColor = isLightMode ? "#1e293b" : "#ffffff";
  const borderColor = isLightMode ? "#cbd5e1" : "#334155";

  clearanceTableBody.innerHTML = `<tr><td colspan="6" style="text-align: center; padding: 20px; opacity: 1; color: ${textColor};">Loading clearance data...</td></tr>`;

  const db = getDB();
  if (!db) {
    clearanceTableBody.innerHTML = `<tr><td colspan="6" style="text-align: center; padding: 20px; color: #ef4444;">Database connection error.</td></tr>`;
    return;
  }

  try {
    const [snapshot, archiveSnapshot, studentsSnap] = await Promise.all([
      db.ref("attendance").once("value"),
      db.ref("clearanceArchive").once("value"),
      db.ref("students").once("value")
    ]);

    const firebaseLogs = [];

    snapshot.forEach(child => {
      firebaseLogs.push(child.val());
    });

    archiveSnapshot.forEach(archiveGroup => {
      const groupVal = archiveGroup.val();
      if (groupVal && typeof groupVal === 'object') {
        Object.values(groupVal).forEach(log => {
          if (log) firebaseLogs.push(log);
        });
      }
    });

    const studentsMapData = studentsSnap.val() || {};
    const activeEvents = window.globalEventsList || [];
    const archivedEvents = window.archivedEventsList || [];
    const allEvents = [...activeEvents, ...archivedEvents];

    clearanceTableBody.innerHTML = ""; 

    const uniqueMap = new Map();
    firebaseLogs.forEach(log => {
      const sId = log.studentId || log.studId || log.student_id;
      const sName = log.name || log.studentName || log.fullName || 'Unknown Student';
      if (sId && !uniqueMap.has(sId)) {
        uniqueMap.set(sId, { id: sId, name: sName });
      }
    });
    
    const registeredStudents = window.allStudentsRegistered || [];
    if (Array.isArray(registeredStudents)) {
      registeredStudents.forEach(student => {
        if (student.id && !uniqueMap.has(student.id)) {
          uniqueMap.set(student.id, { id: student.id, name: student.name });
        }
      });
    }

    Object.keys(studentsMapData).forEach(sId => {
      if (!uniqueMap.has(sId)) {
        uniqueMap.set(sId, { id: sId, name: studentsMapData[sId].name || `Student ${sId}` });
      }
    });

    const students = Array.from(uniqueMap.values());

    if (students.length === 0) {
      clearanceTableBody.innerHTML = `<tr><td colspan="6" style="text-align: center; padding: 20px; opacity: 1; color: ${textColor};">No student attendance records found yet.</td></tr>`;
      return;
    }

    students.forEach(student => {
      const studentLogs = firebaseLogs.filter(log => log && (
        log.studentId === student.id || 
        log.studId === student.id || 
        log.student_id === student.id
      ));

      const studentDbRecord = studentsMapData[student.id] || {};
      const manualClearance = studentDbRecord.yearEndClearance || {};
      const manualStatus = manualClearance.status;

      if (allEvents.length === 0) {
        studentLogs.forEach(log => {
          const hasMorning = log.mTimeIn && log.mTimeIn !== '--:--' && log.mTimeIn !== '--' && 
                             log.mTimeOut && log.mTimeOut !== '--:--' && log.mTimeOut !== '--';
                         
          const hasAfternoon = log.aTimeIn && log.aTimeIn !== '--:--' && log.aTimeIn !== '--' && 
                               log.aTimeOut && log.aTimeOut !== '--:--' && log.aTimeOut !== '--';

          let status = manualStatus;
          if (!status) {
            status = (hasMorning && hasAfternoon) ? "CLEARED" : "PENDING";
          }

          let badgeBg = 'rgba(234, 179, 8, 0.15)';
          let badgeColor = '#eab308';
          if (status === 'CLEARED') { badgeBg = 'rgba(34, 197, 94, 0.15)'; badgeColor = '#22c55e'; }
          else if (status === 'SANCTIONED') { badgeBg = 'rgba(220, 38, 38, 0.15)'; badgeColor = '#ef4444'; }

          let actionButtons = "";
          if (status === 'CLEARED') {
            actionButtons = `
              <button type="button" onclick="adminSetPendingClearance('${student.id}')" style="background: #eab308; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer; font-size: 11px; font-weight: 600;">⏳ Pending</button>
              <button type="button" onclick="adminRevokeClearance('${student.id}')" style="background: #ef4444; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer; font-size: 11px; font-weight: 600;">↺ Revoke</button>
            `;
          } else if (status === 'SANCTIONED') {
            actionButtons = `
              <button type="button" onclick="adminSetPendingClearance('${student.id}')" style="background: #eab308; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer; font-size: 11px; font-weight: 600;">⏳ Pending</button>
              <button type="button" onclick="adminGrantClearance('${student.id}')" style="background: #10b981; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer; font-size: 11px; font-weight: 600;">✓ Grant</button>
            `;
          } else {
            actionButtons = `
              <button type="button" onclick="adminGrantClearance('${student.id}')" style="background: #10b981; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer; font-size: 11px; font-weight: 600;">✓ Grant</button>
              <button type="button" onclick="adminRevokeClearance('${student.id}')" style="background: #ef4444; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer; font-size: 11px; font-weight: 600;">✕ Sanction</button>
            `;
          }

          const row = document.createElement("tr");
          row.innerHTML = `
            <td style="padding: 10px; border-bottom: 1px solid ${borderColor}; color: ${textColor} !important;"><span style="color: ${textColor} !important;">${student.name}</span></td>
            <td style="padding: 10px; border-bottom: 1px solid ${borderColor}; color: ${textColor} !important;"><span style="color: ${textColor} !important;">${student.id}</span></td>
            <td style="padding: 10px; border-bottom: 1px solid ${borderColor}; color: ${textColor} !important;"><span style="color: ${textColor} !important;">${log.eventName || 'General'}</span></td>
            <td style="padding: 10px; border-bottom: 1px solid ${borderColor}; text-align: center; color: ${textColor} !important;"><span style="color: ${textColor} !important;">${log.mTimeIn || '--'} / ${log.mTimeOut || '--'}</span></td>
            <td style="padding: 10px; border-bottom: 1px solid ${borderColor}; text-align: center; color: ${textColor} !important;"><span style="color: ${textColor} !important;">${log.aTimeIn || '--'} / ${log.aTimeOut || '--'}</span></td>
            <td style="padding: 10px; border-bottom: 1px solid ${borderColor}; text-align: center;">
              <div style="display: flex; gap: 6px; justify-content: center; align-items: center;">
                <span style="padding: 4px 10px; border-radius: 4px; font-weight: 600; font-size: 12px; background: ${badgeBg}; color: ${badgeColor};">
                  ${status}
                </span>
                ${actionButtons}
              </div>
            </td>
          `;
          clearanceTableBody.appendChild(row);
        });
        return;
      }

      allEvents.forEach(event => {
        const eventLog = studentLogs.find(log => log.eventName === event.name);
        const hasAttended = !!eventLog;

        const hasMorning = hasAttended && 
                           eventLog.mTimeIn && eventLog.mTimeIn !== '--:--' && eventLog.mTimeIn !== '--' && 
                           eventLog.mTimeOut && eventLog.mTimeOut !== '--:--' && eventLog.mTimeOut !== '--';
                         
        const hasAfternoon = hasAttended && 
                             eventLog.aTimeIn && eventLog.aTimeIn !== '--:--' && eventLog.aTimeIn !== '--' && 
                             eventLog.aTimeOut && eventLog.aTimeOut !== '--:--' && eventLog.aTimeOut !== '--';

        let status = manualStatus;
        if (!status) {
          status = (hasMorning && hasAfternoon) ? "CLEARED" : "PENDING";
        }

        let badgeBg = 'rgba(234, 179, 8, 0.15)';
        let badgeColor = '#eab308';
        if (status === 'CLEARED') { badgeBg = 'rgba(34, 197, 94, 0.15)'; badgeColor = '#22c55e'; }
        else if (status === 'SANCTIONED') { badgeBg = 'rgba(220, 38, 38, 0.15)'; badgeColor = '#ef4444'; }

        let actionButtons = "";
        if (status === 'CLEARED') {
          actionButtons = `
            <button type="button" onclick="adminSetPendingClearance('${student.id}')" style="background: #eab308; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer; font-size: 11px; font-weight: 600;">⏳ Pending</button>
            <button type="button" onclick="adminRevokeClearance('${student.id}')" style="background: #ef4444; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer; font-size: 11px; font-weight: 600;">↺ Revoke</button>
          `;
        } else if (status === 'SANCTIONED') {
          actionButtons = `
            <button type="button" onclick="adminSetPendingClearance('${student.id}')" style="background: #eab308; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer; font-size: 11px; font-weight: 600;">⏳ Pending</button>
            <button type="button" onclick="adminGrantClearance('${student.id}')" style="background: #10b981; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer; font-size: 11px; font-weight: 600;">✓ Grant</button>
          `;
        } else {
          actionButtons = `
            <button type="button" onclick="adminGrantClearance('${student.id}')" style="background: #10b981; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer; font-size: 11px; font-weight: 600;">✓ Grant</button>
            <button type="button" onclick="adminRevokeClearance('${student.id}')" style="background: #ef4444; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer; font-size: 11px; font-weight: 600;">✕ Sanction</button>
          `;
        }

        const row = document.createElement("tr");
        row.style.setProperty("color", textColor, "important");
        row.innerHTML = `
          <td style="padding: 10px; border-bottom: 1px solid ${borderColor}; color: ${textColor} !important;">${student.name}</td>
          <td style="padding: 10px; border-bottom: 1px solid ${borderColor}; color: ${textColor} !important;">${student.id}</td>
          <td style="padding: 10px; border-bottom: 1px solid ${borderColor}; color: ${textColor} !important;">${event.name || 'General'}</td>
          <td style="padding: 10px; border-bottom: 1px solid ${borderColor}; text-align: center; color: ${textColor} !important;">${hasAttended ? (eventLog.mTimeIn || '--') : '--'} / ${hasAttended ? (eventLog.mTimeOut || '--') : '--'}</td>
          <td style="padding: 10px; border-bottom: 1px solid ${borderColor}; text-align: center; color: ${textColor} !important;">${hasAttended ? (eventLog.aTimeIn || '--') : '--'} / ${hasAttended ? (eventLog.aTimeOut || '--') : '--'}</td>
          <td style="padding: 10px; border-bottom: 1px solid ${borderColor}; text-align: center;">
            <div style="display: flex; gap: 6px; justify-content: center; align-items: center;">
              <span style="padding: 4px 10px; border-radius: 4px; font-weight: 600; font-size: 12px; background: ${badgeBg}; color: ${badgeColor};">
                ${status}
              </span>
              ${actionButtons}
            </div>
          </td>
        `;
        clearanceTableBody.appendChild(row);
      });
    });

  } catch (err) {
    console.error("Error loading clearance from database:", err);
    clearanceTableBody.innerHTML = `<tr><td colspan="6" style="text-align: center; padding: 20px; color: #ef4444;">Failed to load records.</td></tr>`;
  }
}

function adminGrantClearance(studentId) {
  const db = getDB();
  db.ref(`students/${studentId}/yearEndClearance`).set({
    status: "CLEARED",
    clearedAt: new Date().toISOString()
  }).then(() => {
    loadAllStudentsClearance();
  });
}

function adminRevokeClearance(studentId) {
  const db = getDB();
  db.ref(`students/${studentId}/yearEndClearance`).set({
    status: "SANCTIONED",
    revokedAt: new Date().toISOString()
  }).then(() => {
    loadAllStudentsClearance();
  });
}

// ==========================================
// CLEARANCE SEARCH FILTER MODULE
// ==========================================
document.addEventListener("DOMContentLoaded", () => {
  const clearanceSearchInput = document.getElementById("clearanceSearchInput");
  
  if (clearanceSearchInput) {
    clearanceSearchInput.addEventListener("keyup", function() {
      const filter = this.value.toLowerCase().trim();
      const clearanceTableBody = document.getElementById("clearanceTableBody");
      if (!clearanceTableBody) return;

      const rows = clearanceTableBody.querySelectorAll("tr");
      let visibleCount = 0;

      rows.forEach(row => {
        if (row.cells.length < 2) return;

        const nameText = row.cells[0] ? row.cells[0].textContent.toLowerCase() : "";
        const idText = row.cells[1] ? row.cells[1].textContent.toLowerCase() : "";

        if (nameText.includes(filter) || idText.includes(filter)) {
          row.style.display = "";
          visibleCount++;
        } else {
          row.style.display = "none";
        }
      });

      let noResultRow = document.getElementById("noSearchMatchRow");

      if (visibleCount === 0 && filter !== "") {
        if (!noResultRow) {
          noResultRow = document.createElement("tr");
          noResultRow.id = "noSearchMatchRow";
          noResultRow.innerHTML = `
            <td colspan="6" style="text-align: center; padding: 20px; color: var(--text-muted, #94a3b8); font-style: italic;">
              No students found matching "${this.value}"
            </td>
          `;
          clearanceTableBody.appendChild(noResultRow);
        } else {
          noResultRow.style.display = "";
          noResultRow.cells[0].textContent = `No students found matching "${this.value}"`;
        }
      } else if (noResultRow) {
        noResultRow.style.display = "none";
      }
    });
  }
});

// ==========================================
// SCHOOL YEAR CLEARANCE ARCHIVE MODULE
// ==========================================
function archiveCurrentSchoolYear() {
  const schoolYearInput = prompt("Enter the School Year to archive (e.g., 2025-2026):", "2025-2026");
  if (!schoolYearInput) return;

  if (confirm(`⚠️ Are you sure you want to archive all clearance records for School Year ${schoolYearInput}? This will store a historical snapshot and reset the live clearance registry.`)) {
    showLoader("Archiving School Year...");
    
    const db = getDB();
    if (!db) {
      hideLoader();
      alert("Database connection error.");
      return;
    }

    const rows = document.querySelectorAll("#clearanceTableBody tr");
    const clearanceDataSnapshot = {};
    let validRowsFound = 0;

    rows.forEach((row, index) => {
      if (row.cells.length < 4) return; 

      const studentName = row.cells[0].textContent.trim();
      const studentId = row.cells[1].textContent.trim();
      const eventsAttended = row.cells[2].textContent.trim();
      const status = row.cells[3].textContent.trim();

      clearanceDataSnapshot[`student_${index}`] = {
        name: studentName,
        id: studentId,
        eventsAttended: eventsAttended,
        status: status
      };
      validRowsFound++;
    });

    if (validRowsFound === 0) {
      hideLoader();
      alert("⚠️ No student clearance records found to archive.");
      return;
    }

    const archiveKey = schoolYearInput.replace(/[/\\#$\[\]]/g, "-");
    const timestamp = new Date().toLocaleDateString();

    db.ref(`schoolYearArchives/${archiveKey}`).set({
      schoolYear: schoolYearInput,
      archivedDate: timestamp,
      records: clearanceDataSnapshot
    })
    .then(() => {
      return db.ref("clearanceRecords").remove();
    })
    .then(() => {
      const loadingText = document.getElementById("loading-text");
      if (loadingText) loadingText.textContent = "Archived Successfully!";

      const spinner = document.querySelector("#admin-loading-overlay .spinner");
      if (spinner) {
        spinner.outerHTML = `
          <div style="width: 60px; height: 60px; border-radius: 50%; border: 3px solid #22c55e; display: flex; align-items: center; justify-content: center;">
            <span style="color: #22c55e; font-size: 24px;">✓</span>
          </div>
        `;
      }
      
      setTimeout(() => {
        hideLoader();
        const tbody = document.getElementById("clearanceTableBody");
        if (tbody) {
          tbody.innerHTML = `<tr><td colspan="4" style="text-align: center; padding: 20px; opacity: 0.7;">No clearance records found.</td></tr>`;
        }
        closeClearanceModal();
      }, 1600); 
    })
    .catch((error) => {
      hideLoader();
      alert("Failed to archive school year: " + error.message);
    });
  }
}

// ==========================================
// ARCHIVE VIEWER MODULE
// ==========================================
function openArchiveViewerModal() {
  const modal = document.getElementById("archiveViewerModal");
  if (modal) {
    modal.style.display = "flex";
    populateArchiveDropdown();
  }
}

async function populateArchiveDropdown() {
  const select = document.getElementById("archiveYearSelect");
  if (!select) return;

  select.innerHTML = `<option value="">Loading archive options...</option>`;

  const db = getDB();
  if (!db) {
    select.innerHTML = `<option value="">Database connection error</option>`;
    return;
  }

  try {
    const snapshot = await db.ref("schoolYearArchives").once("value");
    select.innerHTML = `<option value="">-- Choose School Year --</option>`;

    if (!snapshot.exists()) {
      select.innerHTML = `<option value="">No past school year archives found</option>`;
      return;
    }

    snapshot.forEach(childSnapshot => {
      const schoolYearKey = childSnapshot.key;
      const archiveData = childSnapshot.val();
      const displayLabel = archiveData.schoolYear ? `${archiveData.schoolYear} (Archived: ${archiveData.archivedDate || 'N/A'})` : schoolYearKey;

      const option = document.createElement("option");
      option.value = schoolYearKey;
      option.textContent = displayLabel;
      select.appendChild(option);
    });

  } catch (error) {
    select.innerHTML = `<option value="">Failed to load archives</option>`;
  }
}

async function loadArchivedYearData(schoolYearKey) {
  const tbody = document.getElementById("archiveTableBody");
  if (!tbody) return;

  if (!schoolYearKey) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align: center; padding: 20px; opacity: 0.7;">Select a school year above to view logs.</td></tr>`;
    return;
  }

  tbody.innerHTML = `<tr><td colspan="4" style="text-align: center; padding: 20px;">Loading archive logs...</td></tr>`;

  const db = getDB();
  if (!db) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align: center; padding: 20px; color: #ef4444;">Database connection error.</td></tr>`;
    return;
  }

  try {
    const snapshot = await db.ref(`schoolYearArchives/${schoolYearKey}/records`).once("value");
    tbody.innerHTML = "";

    if (!snapshot.exists()) {
      tbody.innerHTML = `<tr><td colspan="4" style="text-align: center; padding: 20px; opacity: 0.7;">No records found for this school year.</td></tr>`;
      return;
    }

    snapshot.forEach(recordSnap => {
      const record = recordSnap.val();
      if (!record) return;

      const isCleared = record.status === 'Cleared' || record.status === 'CLEARED';
      const isPending = record.status === 'Pending' || record.status === 'PENDING';
      
      let statusColor = '#ef4444';
      let statusBg = 'rgba(220, 38, 38, 0.15)';
      if (isCleared) {
        statusColor = '#22c55e';
        statusBg = 'rgba(34, 197, 94, 0.15)';
      } else if (isPending) {
        statusColor = '#eab308';
        statusBg = 'rgba(234, 179, 8, 0.15)';
      }

      const row = document.createElement("tr");
      row.innerHTML = `
        <td style="padding: 10px; border-bottom: 1px solid var(--border-color, #334155);">${record.name || 'Unknown'}</td>
        <td style="padding: 10px; border-bottom: 1px solid var(--border-color, #334155);">${record.id || 'N/A'}</td>
        <td style="padding: 10px; border-bottom: 1px solid var(--border-color, #334155);">${record.eventsAttended || 'General'}</td>
        <td style="padding: 10px; border-bottom: 1px solid var(--border-color, #334155); text-align: center;">
          <span style="padding: 4px 10px; border-radius: 4px; font-weight: 600; font-size: 12px; background: ${statusBg}; color: ${statusColor};">
            ${record.status || 'Sanctioned'}
          </span>
        </td>
      `;
      tbody.appendChild(row);
    });

  } catch (error) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align: center; padding: 20px; color: #ef4444;">Failed to load archive data.</td></tr>`;
  }
}

function handleViewPastArchives() {
  closeClearanceModal();
  const modal = document.getElementById("archiveViewerModal");
  modal.style.display = "flex";
  setTimeout(() => modal.classList.add("show"), 10);
  populateArchiveDropdown();
}

function closeArchiveViewerModal() {
  const modal = document.getElementById("archiveViewerModal");
  if (!modal) return;
  modal.classList.remove("show");
  setTimeout(() => {
    modal.style.display = "none";
  }, 400);
}

// Global Window Exports
window.openClearanceModal = openClearanceModal;
window.closeClearanceModal = closeClearanceModal;
window.loadAllStudentsClearance = loadAllStudentsClearance;
window.archiveCurrentSchoolYear = archiveCurrentSchoolYear;
window.openArchiveViewerModal = openArchiveViewerModal;
window.closeArchiveViewerModal = closeArchiveViewerModal;
window.loadArchivedYearData = loadArchivedYearData;
window.handleViewPastArchives = handleViewPastArchives;
window.adminSetPendingClearance = adminSetPendingClearance;