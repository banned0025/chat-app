// ==========================================
// STATE MANAGEMENT
// ==========================================

let currentUser = null;
let currentRoom = null;
let typingTimeout = null;
let isTyping = false;
const activeRooms = {};
const activeUsers = {};

// ==========================================
// DOM ELEMENTS
// ==========================================

const loginContainer = document.getElementById('login-container');
const mainContainer = document.getElementById('main-container');
const usernameInput = document.getElementById('username-input');
const joinButton = document.getElementById('join-button');
const errorMessage = document.getElementById('error-message');
const logoutButton = document.getElementById('logout-button');
const currentUsername = document.getElementById('current-username');
const roomsList = document.getElementById('rooms-list');
const usersList = document.getElementById('users-list');
const messagesBox = document.getElementById('messages-box');
const messageInput = document.getElementById('message-input');
const sendButton = document.getElementById('send-button');
const roomTitle = document.getElementById('room-title');
const roomInfo = document.getElementById('room-info');
const typingIndicator = document.getElementById('typing-indicator');
const typingUsers = document.getElementById('typing-users');
const userCount = document.getElementById('user-count');
const newRoomInput = document.getElementById('new-room-input');
const createRoomButton = document.getElementById('create-room-button');
const connectionStatus = document.getElementById('connection-status');

// ==========================================
// EVENT LISTENERS
// ==========================================

// Login
joinButton.addEventListener('click', joinChat);
usernameInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') joinChat();
});

// Logout
logoutButton.addEventListener('click', logout);

// Send message
sendButton.addEventListener('click', sendMessage);
messageInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
    }
});

// Typing indicator
messageInput.addEventListener('input', handleTyping);

// Create room
createRoomButton.addEventListener('click', createRoom);
newRoomInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') createRoom();
});

// Monitor connection
database.ref('.info/connected').on('value', (snapshot) => {
    if (snapshot.val() === true) {
        connectionStatus.textContent = '● Online';
        connectionStatus.classList.add('online');
        connectionStatus.classList.remove('offline');
    } else {
        connectionStatus.textContent = '● Offline';
        connectionStatus.classList.remove('online');
        connectionStatus.classList.add('offline');
    }
});

// ==========================================
// AUTHENTICATION
// ==========================================

/**
 * Join the chat room with a username
 */
async function joinChat() {
    const username = usernameInput.value.trim();

    // Validation
    if (username === '') {
        showError('Please enter a username');
        return;
    }

    if (username.length < 2) {
        showError('Username must be at least 2 characters');
        return;
    }

    if (username.length > 20) {
        showError('Username must be 20 characters or less');
        return;
    }

    if (!/^[a-zA-Z0-9_-]+$/.test(username)) {
        showError('Username can only contain letters, numbers, _ and -');
        return;
    }

    try {
        // Set current user
        currentUser = username;
        errorMessage.textContent = '';

        // Register user as online
        const userRef = database.ref(`users/${encodeUsername(currentUser)}`);
        await userRef.set({
            username: currentUser,
            joinedAt: new Date().toISOString(),
            status: 'online'
        });

        // Set up presence - remove user when disconnected
        userRef.onDisconnect().remove();

        // Show chat, hide login
        loginContainer.style.display = 'none';
        mainContainer.style.display = 'flex';
        currentUsername.textContent = `👤 ${currentUser}`;

        // Load rooms and users
        loadRooms();
        loadOnlineUsers();

        // Auto-select first room
        setTimeout(() => {
            const firstRoomButton = roomsList.querySelector('.room-button');
            if (firstRoomButton) {
                firstRoomButton.click();
            }
        }, 500);

        messageInput.focus();
    } catch (error) {
        showError('Failed to join chat: ' + error.message);
    }
}

/**
 * Logout from chat
 */
async function logout() {
    try {
        if (currentUser) {
            // Remove user from online list
            await database.ref(`users/${encodeUsername(currentUser)}`).remove();

            // Remove typing indicator
            if (currentRoom) {
                await database.ref(`rooms/${currentRoom}/typing/${encodeUsername(currentUser)}`).remove();
            }
        }

        // Reset state
        currentUser = null;
        currentRoom = null;
        messagesBox.innerHTML = '';
        messageInput.value = '';
        usernameInput.value = '';

        // Show login, hide chat
        loginContainer.style.display = 'flex';
        mainContainer.style.display = 'none';
        errorMessage.textContent = '';

        usernameInput.focus();
    } catch (error) {
        console.error('Logout error:', error);
    }
}

// ==========================================
// ROOM MANAGEMENT
// ==========================================

/**
 * Load all available rooms
 */
function loadRooms() {
    database.ref('rooms').on('value', (snapshot) => {
        roomsList.innerHTML = '';

        if (!snapshot.exists()) {
            roomsList.innerHTML = '<p class="no-rooms">No rooms available</p>';
            return;
        }

        const rooms = snapshot.val();
        Object.keys(rooms).forEach((roomId) => {
            const room = rooms[roomId];
            const button = document.createElement('button');
            button.className = `room-button ${currentRoom === roomId ? 'active' : ''}`;
            button.textContent = `# ${room.name}`;
            button.addEventListener('click', () => selectRoom(roomId, room.name));
            roomsList.appendChild(button);
        });
    });
}

/**
 * Select a room and load its messages
 */
async function selectRoom(roomId, roomName) {
    try {
        // Stop typing in previous room
        if (currentRoom) {
            await database.ref(`rooms/${currentRoom}/typing/${encodeUsername(currentUser)}`).remove();
        }

        currentRoom = roomId;

        // Update UI
        document.querySelectorAll('.room-button').forEach(btn => {
            btn.classList.remove('active');
        });
        event.target.classList.add('active');

        roomTitle.textContent = `# ${roomName}`;
        messagesBox.innerHTML = '<div class="loading">Loading messages...</div>';
        typingIndicator.style.display = 'none';

        // Load messages for this room
        loadMessages();

        // Count users in room
        updateRoomInfo();

        messageInput.focus();
    } catch (error) {
        console.error('Error selecting room:', error);
    }
}

/**
 * Update room info (message count, etc)
 */
function updateRoomInfo() {
    database.ref(`rooms/${currentRoom}/messages`).once('value', (snapshot) => {
        const messageCount = snapshot.exists() ? Object.keys(snapshot.val()).length : 0;
        roomInfo.textContent = `${messageCount} messages`;
    });
}

/**
 * Create a new room
 */
async function createRoom() {
    const roomName = newRoomInput.value.trim();

    if (roomName === '') {
        alert('Please enter a room name');
        return;
    }

    if (roomName.length < 2 || roomName.length > 20) {
        alert('Room name must be 2-20 characters');
        return;
    }

    try {
        const roomId = roomName.toLowerCase().replace(/\s+/g, '-');
        const roomRef = database.ref(`rooms/${roomId}`);

        await roomRef.set({
            name: roomName,
            createdAt: new Date().toISOString(),
            createdBy: currentUser,
            description: `Room created by ${currentUser}`
        });

        newRoomInput.value = '';
        alert(`✅ Room "${roomName}" created!`);
    } catch (error) {
        alert('Error creating room: ' + error.message);
    }
}

// ==========================================
// MESSAGE MANAGEMENT
// ==========================================

/**
 * Load messages for the current room
 */
function loadMessages() {
    if (!currentRoom) return;

    const messagesRef = database.ref(`rooms/${currentRoom}/messages`);

    // Remove previous listener
    messagesRef.off('child_added');

    messagesRef.on('child_added', (snapshot) => {
        const message = snapshot.val();
        displayMessage(message, snapshot.key);
    });

    // Load initial messages
    messagesRef.once('value', (snapshot) => {
        messagesBox.innerHTML = '';

        if (!snapshot.exists()) {
            messagesBox.innerHTML = '<div class="no-messages">No messages yet. Start the conversation!</div>';
            return;
        }

        const messages = snapshot.val();
        Object.keys(messages).forEach((key) => {
            displayMessage(messages[key], key);
        });

        scrollToBottom();
    });

    // Listen for typing indicators
    listenForTyping();
}

/**
 * Send a message to the current room
 */
async function sendMessage() {
    const messageText = messageInput.value.trim();

    if (!messageText || !currentRoom) {
        return;
    }

    try {
        // Stop typing indicator
        await database.ref(`rooms/${currentRoom}/typing/${encodeUsername(currentUser)}`).remove();
        isTyping = false;

        const messageData = {
            username: currentUser,
            text: messageText,
            timestamp: new Date().toISOString(),
            uid: encodeUsername(currentUser)
        };

        // Push message to Firebase
        await database.ref(`rooms/${currentRoom}/messages`).push(messageData);

        // Clear input
        messageInput.value = '';
        messageInput.focus();
        scrollToBottom();
    } catch (error) {
        console.error('Error sending message:', error);
    }
}

/**
 * Display a message in the chat box
 */
function displayMessage(message, messageId) {
    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${message.username === currentUser ? 'own' : 'other'}`;
    messageDiv.id = `msg-${messageId}`;

    const time = formatTime(new Date(message.timestamp));

    messageDiv.innerHTML = `
        <div class="message-username">${escapeHtml(message.username)}</div>
        <div class="message-text">${escapeHtml(message.text)}</div>
        <div class="message-time">${time}</div>
    `;

    messagesBox.appendChild(messageDiv);
    scrollToBottom();
}

/**
 * Auto-scroll to the bottom of messages
 */
function scrollToBottom() {
    setTimeout(() => {
        messagesBox.scrollTop = messagesBox.scrollHeight;
    }, 0);
}

/**
 * Format timestamp
 */
function formatTime(date) {
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${hours}:${minutes}`;
}

// ==========================================
// TYPING INDICATOR
// ==========================================

/**
 * Handle typing indicator
 */
async function handleTyping() {
    if (!currentRoom) return;

    if (!isTyping) {
        isTyping = true;
        // Broadcast that user is typing
        await database.ref(`rooms/${currentRoom}/typing/${encodeUsername(currentUser)}`).set({
            username: currentUser,
            timestamp: new Date().toISOString()
        });
    }

    // Clear previous timeout
    clearTimeout(typingTimeout);

    // Stop typing after 3 seconds of inactivity
    typingTimeout = setTimeout(async () => {
        isTyping = false;
        try {
            await database.ref(`rooms/${currentRoom}/typing/${encodeUsername(currentUser)}`).remove();
        } catch (error) {
            console.error('Error removing typing indicator:', error);
        }
    }, 3000);
}

/**
 * Listen for typing indicators from other users
 */
function listenForTyping() {
    if (!currentRoom) return;

    const typingRef = database.ref(`rooms/${currentRoom}/typing`);

    typingRef.off('value');
    typingRef.on('value', (snapshot) => {
        if (!snapshot.exists()) {
            typingIndicator.style.display = 'none';
            return;
        }

        const typingUsers_list = snapshot.val();
        const typingUserNames = Object.keys(typingUsers_list)
            .map(key => typingUsers_list[key].username)
            .filter(name => name !== currentUser);

        if (typingUserNames.length === 0) {
            typingIndicator.style.display = 'none';
        } else {
            typingUsers.textContent = `${typingUserNames.join(', ')} ${typingUserNames.length === 1 ? 'is' : 'are'} typing...`;
            typingIndicator.style.display = 'flex';
        }
    });
}

// ==========================================
// ONLINE USERS
// ==========================================

/**
 * Load and monitor online users
 */
function loadOnlineUsers() {
    database.ref('users').on('value', (snapshot) => {
        usersList.innerHTML = '';

        if (!snapshot.exists()) {
            usersList.innerHTML = '<p class="no-users">No users online</p>';
            userCount.textContent = '0 online';
            return;
        }

        const users = snapshot.val();
        const usersArray = Object.keys(users)
            .map(key => users[key])
            .sort((a, b) => new Date(b.joinedAt) - new Date(a.joinedAt));

        userCount.textContent = `${usersArray.length} online`;

        usersArray.forEach((user) => {
            const userDiv = document.createElement('div');
            userDiv.className = 'user-item';
            userDiv.innerHTML = `
                <span class="user-status">●</span>
                <span class="user-name">${escapeHtml(user.username)}</span>
                ${user.username === currentUser ? '<span class="user-badge">You</span>' : ''}
            `;
            usersList.appendChild(userDiv);
        });
    });
}

// ==========================================
// UTILITIES
// ==========================================

/**
 * Encode username for Firebase (remove special chars)
 */
function encodeUsername(username) {
    return username.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
}

/**
 * Escape HTML to prevent XSS
 */
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

/**
 * Show error message
 */
function showError(message) {
    errorMessage.textContent = message;
    usernameInput.focus();
}

// ==========================================
// INITIALIZATION
// ==========================================

window.addEventListener('load', () => {
    usernameInput.focus();
});