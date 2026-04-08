// ==========================================
// FIREBASE CONFIGURATION
// ==========================================

// Replace with your Firebase project credentials
const firebaseConfig = {
    apiKey: "YOUR_API_KEY",
    authDomain: "YOUR_PROJECT.firebaseapp.com",
    databaseURL: "https://YOUR_PROJECT.firebaseio.com",
    projectId: "YOUR_PROJECT_ID",
    storageBucket: "YOUR_PROJECT.appspot.com",
    messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
    appId: "YOUR_APP_ID"
};

// Initialize Firebase
firebase.initializeApp(firebaseConfig);
const database = firebase.database();

// ==========================================
// HELPER: Create sample data on first load
// ==========================================

function initializeSampleData() {
    const roomsRef = database.ref('rooms');
    
    roomsRef.once('value', (snapshot) => {
        if (!snapshot.exists()) {
            // Create default rooms
            const defaultRooms = {
                'general': {
                    name: 'General',
                    createdAt: new Date().toISOString(),
                    description: 'General discussion'
                },
                'random': {
                    name: 'Random',
                    createdAt: new Date().toISOString(),
                    description: 'Random topics'
                },
                'help': {
                    name: 'Help',
                    createdAt: new Date().toISOString(),
                    description: 'Get help here'
                }
            };

            roomsRef.set(defaultRooms);
            console.log('✅ Sample rooms created');
        }
    });
}

// Initialize on load
window.addEventListener('load', () => {
    initializeSampleData();
});