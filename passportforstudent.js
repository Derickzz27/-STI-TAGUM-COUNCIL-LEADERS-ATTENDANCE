function adminClearPassportEvents() {
  if (confirm("Are you sure you want to clear and reset all digital passbook events and records for the end of the year? This will wipe existing stamps and reset clearances globally.")) {
    const db = getDB();

    // Set a global year-end reset timestamp to archive/ignore previous attendance logs
    const clearTimestamp = Date.now();
    
    Promise.all([
      db.ref('events').remove(),
      db.ref('settings/passbookClearedAt').set(clearTimestamp),
      db.ref('settings/academicYearEndedAt').set(clearTimestamp)
    ]).then(() => {
      db.ref('students').once('value', (snapshot) => {
        const studentsData = snapshot.val();
        if (studentsData) {
          const studentUpdates = {};
          Object.keys(studentsData).forEach(studentId => {
            // Completely wipe permanent badges and reset clearance status for the new year
            studentUpdates[`${studentId}/permanentBadges`] = null;
            studentUpdates[`${studentId}/yearEndClearance/status`] = "PENDING";
          });
          db.ref('students').update(studentUpdates);
        }
      });

      localStorage.removeItem('currentStudentId');
      const inputField = document.getElementById('studentIdInput');
      if (inputField) inputField.value = '';

      if (typeof renderStudentPassport === 'function') {
        renderStudentPassport();
      }
      alert("Year-end reset complete! All student digital passbooks and stamps have been cleared for the new cycle.");
    }).catch(err => {
      console.error("Failed to execute year-end passport reset:", err);
      alert("Error resetting database records. Please check your Firebase permissions.");
    });
  }
}

// Global references to prevent duplicate event listeners building up
let eventsRef = null;
let studentRef = null;
let attendanceRef = null;
let settingsRef = null;

function renderStudentPassport() {
  const inputFieldVal = document.getElementById('studentIdInput')?.value.trim();
  const activeStudentId = localStorage.getItem('currentStudentId') || inputFieldVal;
  const container = document.getElementById('student-badges-container');
  
  if (!container) return; 
  container.innerHTML = '';

  // Clean up previous listeners if switching students or re-rendering
  const db = getDB();
  if (eventsRef) eventsRef.off();
  if (studentRef) studentRef.off();
  if (attendanceRef) attendanceRef.off();
  if (settingsRef) settingsRef.off();

  if (!activeStudentId) {
    const nameEl = document.getElementById('passport-student-name');
    const idEl = document.getElementById('passport-student-id');
    const countEl = document.getElementById('passport-attended-count');
    const progressBar = document.getElementById('passport-progress-bar');
    
    if (nameEl) nameEl.textContent = "Guest Student";
    if (idEl) idEl.textContent = "ID: Not Entered";
    
    const avatarEl = document.getElementById('passport-initials');
    const removeBtn = document.getElementById('passport-remove-photo');
    if (avatarEl) {
      avatarEl.style.backgroundImage = "none";
      avatarEl.innerHTML = "GS";
      avatarEl.style.cursor = "default";
    }
    if (removeBtn) removeBtn.style.display = "none";

    if (countEl) countEl.textContent = "0 Attended";
    if (progressBar) progressBar.style.width = "0%";
    
    let clearanceBadgeEl = document.getElementById('passport-clearance-status');
    if (clearanceBadgeEl) clearanceBadgeEl.remove();
    
    container.innerHTML = `
      <div style="grid-column: 1 / -1; text-align: center; padding: 30px; color: var(--text-muted);">
        <i class="fa-solid fa-id-card" style="font-size: 32px; margin-bottom: 10px;"></i>
        <p>Please enter your Student ID in the attendance form first to view your personal badge passport.</p>
      </div>
    `;
    return;
  }

  const cleanId = activeStudentId.toString().trim();

  // Attach real-time listeners (.on)
  eventsRef = db.ref('events');
  studentRef = db.ref(`students/${cleanId}`);
  attendanceRef = db.ref('attendance');
  settingsRef = db.ref('settings/passbookClearedAt');

  eventsRef.on('value', (eventsSnap) => {
    studentRef.on('value', (studentSnap) => {
      attendanceRef.on('value', (attendanceSnap) => {
        settingsRef.on('value', (settingsSnap) => {
        
          const events = eventsSnap.val() || {};
          const studentData = studentSnap.val() || {};
          const permanentBadges = studentData.permanentBadges || {};
          const clearanceData = studentData.yearEndClearance || {};
          const allAttendance = attendanceSnap.val() || {};
          const clearedAtTimestamp = settingsSnap.val() || 0;

          let eventList = [];
          
          if (Object.keys(events).length > 0) {
            Object.keys(events).forEach(id => {
              eventList.push({ id, ...events[id] });
            });
          }

          const attendanceArray = Object.values(allAttendance);
          const discoveredEventsMap = {};

          attendanceArray.forEach(record => {
            const recordTime = record.timestamp || record.createdAt || 0;
            if (clearedAtTimestamp && recordTime > 0 && recordTime < clearedAtTimestamp) {
              return; 
            }

            const recordStudentId = record.studentId ? record.studentId.toString().trim() : "";
            if (recordStudentId === cleanId) {
              const title = (record.eventName || record.event || record.title || "UNKNOWN").trim();
              const slug = title.toLowerCase().replace(/[^a-z0-9]/g, '_');
              if (!discoveredEventsMap[slug]) {
                discoveredEventsMap[slug] = {
                  id: slug,
                  title: title.toUpperCase(),
                  date: record.date || new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
                  category: record.category || "General"
                };
              }
            }
          });

          if (Object.keys(events).length === 0) {
            eventList = Object.values(discoveredEventsMap);
          } else {
            Object.values(discoveredEventsMap).forEach(discEvent => {
              if (!eventList.some(e => e.id === discEvent.id || (e.title && e.title.toUpperCase() === discEvent.title))) {
                eventList.push(discEvent);
              }
            });
          }

          let totalEvents = eventList.length;
          let attendedCount = 0;
          let processedEvents = [];

          eventList.forEach((event) => {
            const eventSlug = event.id || event.title.toLowerCase().replace(/[^a-z0-9]/g, '_');
            let isCompleted = false;
            let recordDetails = { mIn: false, mOut: false, aIn: false, aOut: false };

            attendanceArray.forEach(record => {
              const matchesStudent = record.studentId && record.studentId.toString().trim() === cleanId;
              const recordEventName = (record.eventName || record.event || record.title || "").toString().trim().toUpperCase();
              const matchesEvent = !event.title || recordEventName === event.title.toUpperCase() || recordEventName.includes(event.title.toUpperCase());

              if (matchesStudent && matchesEvent) {
                if (record.mTimeIn && record.mTimeIn !== "--:--" && record.mTimeIn !== "") recordDetails.mIn = true;
                if (record.mTimeOut && record.mTimeOut !== "--:--" && record.mTimeOut !== "") recordDetails.mOut = true;
                if (record.aTimeIn && record.aTimeIn !== "--:--" && record.aTimeIn !== "") recordDetails.aIn = true;
                if (record.aTimeOut && record.aTimeOut !== "--:--" && record.aTimeOut !== "") recordDetails.aOut = true;

                if (recordDetails.mIn && recordDetails.mOut && recordDetails.aIn && recordDetails.aOut) {
                  isCompleted = true;
                }
              }
            });

            if (permanentBadges[eventSlug] === true) {
              isCompleted = true;
              recordDetails = { mIn: true, mOut: true, aIn: true, aOut: true };
            }

            if (isCompleted) {
              attendedCount++;
            }

            processedEvents.push({ ...event, isCompleted, recordDetails });
          });

          let passportWrapper = container.parentElement;
          let filterContainer = document.getElementById('passport-controls-wrapper');
          
          if (filterContainer) {
            filterContainer.remove();
          }

          if (passportWrapper && totalEvents > 0) {
            filterContainer = document.createElement('div');
            filterContainer.id = 'passport-controls-wrapper';
            filterContainer.style.cssText = "margin-bottom: 20px; display: flex; justify-content: flex-end; align-items: center; gap: 10px; flex-wrap: wrap;";
            
            const filterSelect = document.createElement('select');
            filterSelect.id = 'passport-filter-dropdown';
            filterSelect.className = 'passport-filter-dropdown';
            filterSelect.style.cssText = `
              background: var(--s6-card-bg, var(--card-bg)); 
              border: 1px solid var(--s6-border-color, var(--border-color)); 
              color: var(--s6-text-main, var(--text-main)); 
              padding: 8px 14px; 
              border-radius: 8px; 
              font-size: 13px; 
              font-weight: 600; 
              cursor: pointer; 
              outline: none;
            `;
            
            filterSelect.innerHTML = `
              <option value="all">All Events (${totalEvents})</option>
              <option value="earned">Earned (${attendedCount})</option>
              <option value="locked">Locked (${totalEvents - attendedCount})</option>
            `;

            filterSelect.addEventListener('change', (e) => {
              renderBadgeCards(e.target.value);
            });

            filterContainer.appendChild(filterSelect);
            passportWrapper.insertBefore(filterContainer, container);
          }

          function renderBadgeCards(filter = 'all') {
            container.innerHTML = '';

            if (processedEvents.length === 0) {
              container.innerHTML = `
                <div style="grid-column: 1 / -1; text-align: center; padding: 30px; color: var(--text-muted);">
                  <i class="fa-solid fa-folder-open" style="font-size: 28px; margin-bottom: 8px;"></i>
                  <p>No active events or badges available right now.</p>
                </div>
              `;
              return;
            }
            
            const filteredEvents = processedEvents.filter(ev => {
              if (filter === 'earned') return ev.isCompleted;
              if (filter === 'locked') return !ev.isCompleted;
              return true;
            });

            if (filteredEvents.length === 0) {
              container.innerHTML = `
                <div style="grid-column: 1 / -1; text-align: center; padding: 30px; color: var(--text-muted);">
                  <i class="fa-solid fa-folder-open" style="font-size: 28px; margin-bottom: 8px;"></i>
                  <p>No badges found for this filter category.</p>
                </div>
              `;
              return;
            }

            filteredEvents.forEach((event, index) => {
              const rd = event.recordDetails || { mIn: false, mOut: false, aIn: false, aOut: false };
              
              const badgeCard = document.createElement('div');
              badgeCard.style.cssText = `
                background: ${event.isCompleted ? 'var(--card-bg)' : 'transparent'}; 
                border: 1px solid ${event.isCompleted ? 'var(--border-color)' : 'rgba(128, 128, 128, 0.2)'}; 
                border-radius: 10px; 
                padding: 15px; 
                text-align: center; 
                opacity: ${event.isCompleted ? '1' : '0.7'}; 
                transform: translateY(15px);
                animation: smoothSlideIn 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards;
                animation-delay: ${index * 0.05}s;
                transition: transform 0.2s ease, box-shadow 0.2s ease;
              `;

              badgeCard.onmouseenter = () => {
                badgeCard.style.transform = 'translateY(-3px)';
              };
              badgeCard.onmouseleave = () => {
                badgeCard.style.transform = 'translateY(0)';
              };

              badgeCard.innerHTML = `
                <div style="width: 50px; height: 50px; margin: 0 auto 8px auto; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: ${event.isCompleted ? '#10b981' : 'rgba(13, 40, 87, 0.2)'}; color: ${event.isCompleted ? '#fff' : 'var(--text-muted)'}; font-size: 20px;">
                  <i class="fa-solid ${event.isCompleted ? 'fa-stamp' : 'fa-lock'}"></i>
                </div>
                <h4 style="color: var(--text-main); font-size: 14px; margin: 5px 0;">${event.title || 'Event'}</h4>
                <p style="font-size: 11px; color: var(--text-muted); margin: 2px 0 8px 0;">${event.date ? event.date + ' • ' : ''}${event.category || 'General'}</p>
                
                <!-- Colored Time Pillar Indicator Box -->
                <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px; text-align: left; margin-bottom: 8px; font-size: 10px; font-weight: 600;">
                  <div style="background: ${rd.mIn ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.1)'}; color: ${rd.mIn ? '#10b981' : '#ef4444'}; padding: 4px 6px; border-radius: 4px; display: flex; align-items: center; gap: 4px; border: 1px solid ${rd.mIn ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.2)'};">
                    <i class="fa-solid ${rd.mIn ? 'fa-check-circle' : 'fa-circle-xmark'}"></i> M-In
                  </div>
                  <div style="background: ${rd.mOut ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.1)'}; color: ${rd.mOut ? '#10b981' : '#ef4444'}; padding: 4px 6px; border-radius: 4px; display: flex; align-items: center; gap: 4px; border: 1px solid ${rd.mOut ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.2)'};">
                    <i class="fa-solid ${rd.mOut ? 'fa-check-circle' : 'fa-circle-xmark'}"></i> M-Out
                  </div>
                  <div style="background: ${rd.aIn ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.1)'}; color: ${rd.aIn ? '#10b981' : '#ef4444'}; padding: 4px 6px; border-radius: 4px; display: flex; align-items: center; gap: 4px; border: 1px solid ${rd.aIn ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.2)'};">
                    <i class="fa-solid ${rd.aIn ? 'fa-check-circle' : 'fa-circle-xmark'}"></i> A-In
                  </div>
                  <div style="background: ${rd.aOut ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.1)'}; color: ${rd.aOut ? '#10b981' : '#ef4444'}; padding: 4px 6px; border-radius: 4px; display: flex; align-items: center; gap: 4px; border: 1px solid ${rd.aOut ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.2)'};">
                    <i class="fa-solid ${rd.aOut ? 'fa-check-circle' : 'fa-circle-xmark'}"></i> A-Out
                  </div>
                </div>

                <p style="font-size: 11px; color: ${event.isCompleted ? '#10b981' : '#eab308'}; font-weight: bold; margin: 0;">
                  ${event.isCompleted ? '✅ Stamp Earned' : '⏳ Incomplete Logs'}
                </p>
              `;
              container.appendChild(badgeCard);
            });
          }

          const currentFilterSelect = document.getElementById('passport-filter-dropdown');
          renderBadgeCards(currentFilterSelect ? currentFilterSelect.value : 'all');

          const studentName = studentData.name || "Student " + activeStudentId;
          const countEl = document.getElementById('passport-attended-count');
          const nameEl = document.getElementById('passport-student-name');
          const idEl = document.getElementById('passport-student-id');
          
          if (countEl) countEl.textContent = `${attendedCount} Attended`;
          if (nameEl) nameEl.textContent = studentName;
          if (idEl) idEl.textContent = `ID: ${activeStudentId}`;
          
          const initials = studentName.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
          const avatarEl = document.getElementById('passport-initials');
          const fileInput = document.getElementById('passport-file-input');
          const removeBtn = document.getElementById('passport-remove-photo');
          
          if (avatarEl) {
            if (studentData.photoUrl) {
              avatarEl.innerHTML = "";
              avatarEl.style.backgroundImage = `url('${studentData.photoUrl}')`;
              if (removeBtn) removeBtn.style.display = "block";
            } else {
              avatarEl.style.backgroundImage = "none";
              avatarEl.innerHTML = initials;
              if (removeBtn) removeBtn.style.display = "none";
            }

            avatarEl.onclick = function() {
              if (fileInput) fileInput.click();
            };
          }

          if (fileInput) {
            fileInput.onchange = function(e) {
              const file = e.target.files[0];
              if (!file || !file.type.startsWith('image/')) {
                alert('Please select a valid image file.');
                return;
              }

              const reader = new FileReader();
              reader.onload = function(uploadEvent) {
                const base64Image = uploadEvent.target.result;

                db.ref(`students/${cleanId}/photoUrl`).set(base64Image).then(() => {
                  if (avatarEl) {
                    avatarEl.innerHTML = "";
                    avatarEl.style.backgroundImage = `url('${base64Image}')`;
                  }
                  if (removeBtn) removeBtn.style.display = "block";
                }).catch(err => {
                  console.error("Failed to save image:", err);
                });
              };
              reader.readAsDataURL(file);
            };
          }

          if (removeBtn) {
            removeBtn.onclick = function() {
              db.ref(`students/${cleanId}/photoUrl`).remove().then(() => {
                if (avatarEl) {
                  avatarEl.style.backgroundImage = "none";
                  avatarEl.innerHTML = initials;
                }
                removeBtn.style.display = "none";
                if (fileInput) fileInput.value = "";
              }).catch(err => {
                console.error("Failed to remove image:", err);
              });
            };
          }

          const progressBar = document.getElementById('passport-progress-bar');
          const targetEvents = 4;
          const percentage = Math.min(100, (attendedCount / targetEvents) * 100);
          if (progressBar) progressBar.style.width = `${percentage}%`;

          let clearanceBadgeEl = document.getElementById('passport-clearance-status');
          if (!clearanceBadgeEl) {
            clearanceBadgeEl = document.createElement('div');
            clearanceBadgeEl.id = 'passport-clearance-status';
            clearanceBadgeEl.style.cssText = "margin-top: 15px; padding: 8px; border-radius: 6px; text-align: center; font-weight: bold; font-size: 13px;";
            
            const progressBarContainer = progressBar?.parentElement?.parentElement;
            if (progressBarContainer) {
              progressBarContainer.appendChild(clearanceBadgeEl);
            }
          }

          let status = clearanceData.status;
          if (!status) {
            status = (attendedCount >= 4) ? "CLEARED" : "PENDING";
          }

          if (status === "CLEARED") {
            clearanceBadgeEl.style.background = "rgba(16, 185, 129, 0.15)";
            clearanceBadgeEl.style.color = "#10b981";
            clearanceBadgeEl.style.border = "1px solid #10b981";
            clearanceBadgeEl.innerHTML = `<i class="fa-solid fa-circle-check"></i> Clearance: CLEARED`;
          } else if (status === "PENDING") {
            clearanceBadgeEl.style.background = "rgba(234, 179, 8, 0.15)";
            clearanceBadgeEl.style.color = "#eab308";
            clearanceBadgeEl.style.border = "1px solid #eab308";
            clearanceBadgeEl.innerHTML = `<i class="fa-solid fa-hourglass-half"></i> Clearance: Pending`;
          } else {
            clearanceBadgeEl.style.background = "rgba(239, 68, 68, 0.15)";
            clearanceBadgeEl.style.color = "#ef4444";
            clearanceBadgeEl.style.border = "1px solid #ef4444";
            clearanceBadgeEl.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> Clearance: Sanctioned`;
          }
        });
      });
    });
  });

  const existingDashboard = document.getElementById('admin-event-management-container');
  if (existingDashboard) {
    existingDashboard.remove();
  }
}