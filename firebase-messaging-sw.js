// Import Firebase scripts into the service worker
importScripts('https://www.gstatic.com/firebasejs/9.22.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/9.22.0/firebase-messaging-compat.js');

// Initialize Firebase safely in the background worker
if (!firebase.apps.length) {
  firebase.initializeApp({
    apiKey: "AIzaSyAuIxgS4RzXfTKJMiPYvBMqWUYlkzHMJuM",
    authDomain: "stcl-attendance.firebaseapp.com",
    databaseURL: "https://stcl-attendance-default-rtdb.firebaseio.com",
    projectId: "stcl-attendance",
    storageBucket: "stcl-attendance.firebasestorage.app",
    messagingSenderId: "1035492960080",
    appId: "1:1035492960080:web:f357bc7b211eeefaaa2e55"
  });
}

const messaging = firebase.messaging();

// Handle background notifications when the app is closed or phone is locked
messaging.onBackgroundMessage((payload) => {
  console.log('[firebase-messaging-sw.js] Received background message ', payload);
  const notificationTitle = payload.notification?.title || "New Announcement";
  
  // Customizing notification options with your school logo/icon
  const notificationOptions = {
    body: payload.notification?.body || "Check the student portal for updates.",
    icon: '/assets/images/logo.png',
    badge: '/assets/images/logo.png',
    tag: 'school-announcement'
  };

  self.registration.showNotification(notificationTitle, notificationOptions);
});


