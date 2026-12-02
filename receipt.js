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

  if (modalEl) {
    // Append to body so it spans the entire document root
    document.body.appendChild(modalEl);

    // Make it absolute and match the full scrollable height of your page
    modalEl.style.position = "absolute";
    modalEl.style.top = "0";
    modalEl.style.left = "0";
    modalEl.style.width = "100%";
    
    const fullHeight = Math.max(
      document.body.scrollHeight, 
      document.documentElement.scrollHeight, 
      window.innerHeight
    );
    modalEl.style.height = fullHeight + "px";
    
    modalEl.style.display = "flex";
  }
}

// Function to download the receipt as an image using html2canvas
// Function to download the receipt as an image using html2canvas
function downloadReceiptImage() {
  const receiptContent = document.querySelector("#receiptModal .modal-content");
  const actionButtons = receiptContent.querySelectorAll("button");

  if (window.html2canvas && receiptContent) {
    actionButtons.forEach(btn => btn.style.display = "none");

    const logoImg = receiptContent.querySelector("img");
    const parentContainer = logoImg ? logoImg.parentNode : null;
    const nextSibling = logoImg ? logoImg.nextSibling : null;
    if (logoImg) logoImg.remove();

    // INJECT A TEMPORARY STYLE SHEET TO FORCE WORD SPACING IN HTML2CANVAS
    const styleTag = document.createElement("style");
    styleTag.id = "html2canvas-fix-style";
    styleTag.innerHTML = `
      #receiptModal h3, #receiptModal p, #receiptModal strong, #receiptModal span, #receiptModal div {
        letter-spacing: 0.5px !important;
      }
    `;
    document.head.appendChild(styleTag);

    // Swap text contents explicitly with protected non-breaking spaces
    const headerTitle = receiptContent.querySelector("h3");
    const headerSub = receiptContent.querySelector("p");
    const labels = receiptContent.querySelectorAll("strong");
    const values = receiptContent.querySelectorAll("span");
    const verifiedBox = receiptContent.querySelector("div[style*='background: rgba']");

    const origTitle = headerTitle ? headerTitle.innerHTML : "";
    const origSub = headerSub ? headerSub.innerHTML : "";
    
    const origLabels = [];
    labels.forEach(l => origLabels.push(l.innerHTML));

    const origValues = [];
    values.forEach(v => origValues.push(v.innerHTML));

    const origVerified = verifiedBox ? verifiedBox.innerHTML : "";

    if (headerTitle) headerTitle.innerText = "STI TAGUM COUNCIL LEADERS";
    if (headerSub) headerSub.innerText = "Official Event Attendance Receipt";

    labels.forEach(l => {
      let t = l.innerText.replace(/\s+/g, "").trim();
      if (t.includes("Student") && t.includes("Name")) l.innerText = "Student Name";
      else if (t.includes("Student") && t.includes("ID")) l.innerText = "Student ID";
      else if (t.includes("Program") || t.includes("Strand")) l.innerText = "Program / Strand";
      else if (t.includes("Action") && t.includes("Logged")) l.innerText = "Action Logged";
      else if (t.includes("Location") && t.includes("Status")) l.innerText = "Location Status";
    });

    values.forEach(v => {
      let text = v.innerText;
      if (text.includes("Tech Seminar & Workshop") || text.includes("TechSeminar")) v.innerText = "Tech Seminar & Workshop";
      if (text.includes("Morning Time In") || text.includes("MorningTimeIn")) v.innerText = "Morning Time In";
      if (text.includes("Morning Time Out") || text.includes("MorningTimeOut")) v.innerText = "Morning Time Out";
      if (text.includes("Afternoon Time In") || text.includes("AfternoonTimeIn")) v.innerText = "Afternoon Time In";
      if (text.includes("Afternoon Time Out") || text.includes("AfternoonTimeOut")) v.innerText = "Afternoon Time Out";
    });

    if (verifiedBox) {
      verifiedBox.innerText = "✓ Verified via Geofence & OTP Security";
    }

    html2canvas(receiptContent, { 
      scale: 2, 
      backgroundColor: "#101827",
      useCORS: true       
    }).then(canvas => {
      // Clean up injected style and restore original HTML
      const injectedStyle = document.getElementById("html2canvas-fix-style");
      if (injectedStyle) injectedStyle.remove();

      if (headerTitle) headerTitle.innerHTML = origTitle;
      if (headerSub) headerSub.innerHTML = origSub;
      labels.forEach((l, i) => l.innerHTML = origLabels[i]);
      values.forEach((v, i) => v.innerHTML = origValues[i]);
      if (verifiedBox) verifiedBox.innerHTML = origVerified;

      if (logoImg && parentContainer) {
        parentContainer.insertBefore(logoImg, nextSibling);
      }
      actionButtons.forEach(btn => btn.style.display = "");
      
      const link = document.createElement("a");
      link.download = 'Attendance-Receipt.png';
      link.href = canvas.toDataURL("image/png");
      link.click();
    }).catch(err => {
      const injectedStyle = document.getElementById("html2canvas-fix-style");
      if (injectedStyle) injectedStyle.remove();

      if (headerTitle) headerTitle.innerHTML = origTitle;
      if (headerSub) headerSub.innerHTML = origSub;
      labels.forEach((l, i) => l.innerHTML = origLabels[i]);
      values.forEach((v, i) => v.innerHTML = origValues[i]);
      if (verifiedBox) verifiedBox.innerHTML = origVerified;

      if (logoImg && parentContainer) {
        parentContainer.insertBefore(logoImg, nextSibling);
      }
      actionButtons.forEach(btn => btn.style.display = "");
      console.error("Image download failed:", err);
    });
  } else {
    alert("html2canvas library is missing.");
  }
}