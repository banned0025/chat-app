// ==========================================
// CHAT MANAGEMENT MODULE
// ==========================================

class ChatManager {
    constructor() {
        this.currentRoom = null;
        this.currentDM = null;
        this.currentChatType = null; // 'room' or 'dm'
        this.rooms = [];
        this.directMessages = [];
        this.setupUI();
    }

    /**
     * Setup UI event listeners
     */
    setupUI() {
        const createRoomBtn = document.getElementById('create-room-btn');
        const newDmBtn = document.getElementById('new-dm-btn');
        const roomSettingsBtn = document.getElementById('room-settings-btn');
        const logoutButton = document.getElementById('logout-button');

        createRoomBtn.addEventListener('click', () => this.showCreateRoomModal());
        newDmBtn.addEventListener('click', () => this.showNewDMModal());
        roomSettingsBtn.addEventListener('click', () => this.showRoomSettingsModal());
        logoutButton.addEventListener('click', () => authManager.logout());
    }

    /**
     * Load all rooms for user
     */
    async loadRooms() {
        try {
            const snapshot = await db.collection('rooms')
                .where('members', 'array-contains', authManager.currentUser.uid)
                .orderBy('createdAt', 'desc')
                .get();

            this.rooms = [];
            const roomsList = document.getElementById('rooms-list');
            roomsList.innerHTML = '';

            snapshot.forEach((doc) => {
                const room = { id: doc.id, ...doc.data() };
                this.rooms.push(room);
                this.addRoomToUI(room);
            });
        } catch (error) {
            console.error('Error loading rooms:', error);
        }
    }

    /**
     * Add room to UI
     */
    addRoomToUI(room) {
        const roomsList = document.getElementById('rooms-list');
        const roomButton = document.createElement('button');
        roomButton.className = 'list-item';
        roomButton.textContent = `# ${room.name}`;
        roomButton.addEventListener('click', () => this.selectRoom(room));
        roomsList.appendChild(roomButton);
    }

    /**
     * Select a room
     */
    async selectRoom(room) {
        this.currentRoom = room;
        this.currentDM = null;
        this.currentChatType = 'room';

        document.getElementById('chat-title').textContent = `# ${room.name}`;
        document.getElementById('chat-subtitle').textContent = room.description || '';
        document.getElementById('room-settings-btn').style.display = 'inline-block';

        // Clear messages
        const messagesBox = document.getElementById('messages-box');
        messagesBox.innerHTML = '<div class="loading">Loading messages...</div>';

        // Load messages
        await messageManager.loadMessages(room.id);

        // Load typing indicators
        await messageManager.listenForTyping(room.id);
    }

    /**
     * Create a new room
     */
    async createRoom(roomData) {
        try {
            const roomRef = await db.collection('rooms').add({
                ...roomData,
                createdBy: authManager.currentUser.uid,
                createdAt: new Date(),
                members: [authManager.currentUser.uid],
                typing: {}
            });

            const newRoom = { id: roomRef.id, ...roomData };
            this.rooms.push(newRoom);
            this.addRoomToUI(newRoom);

            // Create notification
            notificationManager.createNotification({
                type: 'room-created',
                title: 'Room Created',
                message: `You created room "${roomData.name}"`,
                relatedRoomId: roomRef.id
            });

            return roomRef.id;
        } catch (error) {
            console.error('Error creating room:', error);
            throw error;
        }
    }

    /**
     * Update room settings
     */
    async updateRoomSettings(roomId, updates) {
        try {
            await db.collection('rooms').doc(roomId).update(updates);
        } catch (error) {
            console.error('Error updating room:', error);
            throw error;
        }
    }

    /**
     * Delete room (only creator)
     */
    async deleteRoom(roomId) {
        try {
            // Check if current user is creator
            const room = this.rooms.find(r => r.id === roomId);
            if (room.createdBy !== authManager.currentUser.uid) {
                throw new Error('Only room creator can delete');
            }

            // Delete all messages in room
            const messagesSnapshot = await db.collection('messages')
                .where('roomId', '==', roomId)
                .get();

            const batch = db.batch();
            messagesSnapshot.forEach(doc => {
                batch.delete(doc.ref);
            });

            // Delete room
            batch.delete(db.collection('rooms').doc(roomId));
            await batch.commit();

            // Update UI
            this.rooms = this.rooms.filter(r => r.id !== roomId);
            this.loadRooms();
            this.currentRoom = null;
        } catch (error) {
            console.error('Error deleting room:', error);
            throw error;
        }
    }

    /**
     * Add member to room (for private rooms)
     */
    async addMemberToRoom(roomId, userId) {
        try {
            await db.collection('rooms').doc(roomId).update({
                members: firebase.firestore.FieldValue.arrayUnion(userId)
            });
        } catch (error) {
            console.error('Error adding member:', error);
            throw error;
        }
    }

    /**
     * Remove member from room
     */
    async removeMemberFromRoom(roomId, userId) {
        try {
            await db.collection('rooms').doc(roomId).update({
                members: firebase.firestore.FieldValue.arrayRemove(userId)
            });
        } catch (error) {
            console.error('Error removing member:', error);
            throw error;
        }
    }

    /**
     * Load direct messages
     */
    async loadDirectMessages() {
        try {
            const snapshot = await db.collection('directMessages')
                .where('participants', 'array-contains', authManager.currentUser.uid)
                .orderBy('lastMessageTime', 'desc')
                .get();

            this.directMessages = [];
            const dmList = document.getElementById('dm-list');
            dmList.innerHTML = '';

            for (const doc of snapshot.docs) {
                const dm = { id: doc.id, ...doc.data() };
                this.directMessages.push(dm);

                // Get other participant info
                const otherUserId = dm.participants.find(id => id !== authManager.currentUser.uid);
                const userDoc = await db.collection('users').doc(otherUserId).get();
                const userData = userDoc.data();

                this.addDMToUI(dm, userData, otherUserId);
            }
        } catch (error) {
            console.error('Error loading direct messages:', error);
        }
    }

    /**
     * Add DM to UI
     */
    addDMToUI(dm, userData, userId) {
        const dmList = document.getElementById('dm-list');
        const dmButton = document.createElement('button');
        dmButton.className = 'list-item';
        dmButton.innerHTML = `
            <img src="${userData.avatar}" alt="${userData.displayName}" class="dm-avatar">
            <div class="dm-info">
                <span class="dm-name">${userData.displayName}</span>
                <span class="dm-status ${userData.status}">${userData.status === 'online' ? '●' : '○'}</span>
            </div>
        `;
        dmButton.addEventListener('click', () => this.selectDM(dm, userData));
        dmList.appendChild(dmButton);
    }

    /**
     * Select a direct message conversation
     */
    async selectDM(dm, userData) {
        this.currentDM = dm;
        this.currentRoom = null;
        this.currentChatType = 'dm';

        document.getElementById('chat-title').textContent = userData.displayName;
        document.getElementById('chat-subtitle').textContent = `${userData.status === 'online' ? '● Online' : '● Offline'}`;
        document.getElementById('room-settings-btn').style.display = 'none';

        // Clear messages
        const messagesBox = document.getElementById('messages-box');
        messagesBox.innerHTML = '<div class="loading">Loading messages...</div>';

        // Load messages
        await messageManager.loadDMMessages(dm.id);
    }

    /**
     * Start new DM with user
     */
    async startDM(userId) {
        try {
            const participants = [authManager.currentUser.uid, userId].sort();
            const conversationId = participants.join('_');

            // Check if conversation exists
            const existingDoc = await db.collection('directMessages').doc(conversationId).get();

            if (existingDoc.exists) {
                // Load existing conversation
                const dm = { id: conversationId, ...existingDoc.data() };
                const userDoc = await db.collection('users').doc(userId).get();
                await this.selectDM(dm, userDoc.data());
            } else {
                // Create new conversation
                await db.collection('directMessages').doc(conversationId).set({
                    participants: participants,
                    lastMessage: '',
                    lastMessageTime: new Date(),
                    unreadCount: {}
                });

                const dm = {
                    id: conversationId,
                    participants: participants,
                    lastMessage: '',
                    lastMessageTime: new Date()
                };

                const userDoc = await db.collection('users').doc(userId).get();
                const userData = userDoc.data();
                this.addDMToUI(dm, userData, userId);
                await this.selectDM(dm, userData);
            }
        } catch (error) {
            console.error('Error starting DM:', error);
            throw error;
        }
    }

    /**
     * Show create room modal
     */
    showCreateRoomModal() {
        document.getElementById('create-room-modal').style.display = 'block';
    }

    /**
     * Show new DM modal
     */
    async showNewDMModal() {
        const modal = document.getElementById('new-dm-modal');
        const select = document.getElementById('dm-user-select');

        // Load all users
        const snapshot = await db.collection('users')
            .where('__name__', '!=', authManager.currentUser.uid)
            .get();

        select.innerHTML = '<option value="">Choose a user...</option>';
        snapshot.forEach((doc) => {
            const user = doc.data();
            const option = document.createElement('option');
            option.value = doc.id;
            option.textContent = user.displayName;
            select.appendChild(option);
        });

        modal.style.display = 'block';
    }

    /**
     * Show room settings modal
     */
    async showRoomSettingsModal() {
        if (!this.currentRoom) return;

        const modal = document.getElementById('room-settings-modal');
        document.getElementById('room-name-input').value = this.currentRoom.name;
        document.getElementById('room-description-input').value = this.currentRoom.description || '';
        document.getElementById('room-private-toggle').checked = this.currentRoom.isPrivate || false;

        // Load members
        const membersList = document.getElementById('room-members-list');
        membersList.innerHTML = '';

        for (const memberId of this.currentRoom.members) {
            const userDoc = await db.collection('users').doc(memberId).get();
            const user = userDoc.data();
            const memberDiv = document.createElement('div');
            memberDiv.className = 'member-item';
            memberDiv.innerHTML = `
                <span>${user.displayName}</span>
                ${this.currentRoom.createdBy === authManager.currentUser.uid && memberId !== authManager.currentUser.uid ? 
                    `<button class="btn-remove" onclick="chatManager.removeMemberFromRoom('${this.currentRoom.id}', '${memberId}')">Remove</button>` 
                    : ''}
            `;
            membersList.appendChild(memberDiv);
        }

        modal.style.display = 'block';
    }
}

// Create global instance
const chatManager = new ChatManager();

// ==========================================
// MODAL EVENT LISTENERS
// ==========================================

function setupModalListeners() {
    const modals = document.querySelectorAll('.modal');
    const closeButtons = document.querySelectorAll('.close');

    closeButtons.forEach((btn) => {
        btn.addEventListener('click', (e) => {
            e.target.closest('.modal').style.display = 'none';
        });
    });

    window.addEventListener('click', (e) => {
        if (e.target.classList.contains('modal')) {
            e.target.style.display = 'none';
        }
    });
}

// Create Room Modal
document.getElementById('create-room-confirm-btn').addEventListener('click', async () => {
    const name = document.getElementById('new-room-name').value.trim();
    const description = document.getElementById('new-room-description').value.trim();
    const isPrivate = document.getElementById('new-room-private').checked;

    if (!name) {
        alert('Please enter a room name');
        return;
    }

    try {
        await chatManager.createRoom({
            name,
            description,
            isPrivate
        });

        // Clear inputs and close modal
        document.getElementById('new-room-name').value = '';
        document.getElementById('new-room-description').value = '';
        document.getElementById('new-room-private').checked = false;
        document.getElementById('create-room-modal').style.display = 'none';
    } catch (error) {
        alert('Error creating room: ' + error.message);
    }
});

// Save Room Settings
document.getElementById('save-room-settings-btn').addEventListener('click', async () => {
    if (!chatManager.currentRoom) return;

    const name = document.getElementById('room-name-input').value.trim();
    const description = document.getElementById('room-description-input').value.trim();
    const isPrivate = document.getElementById('room-private-toggle').checked;

    try {
        await chatManager.updateRoomSettings(chatManager.currentRoom.id, {
            name,
            description,
            isPrivate
        });

        document.getElementById('room-settings-modal').style.display = 'none';
        await chatManager.loadRooms();
    } catch (error) {
        alert('Error updating room: ' + error.message);
    }
});

// Delete Room
document.getElementById('delete-room-btn').addEventListener('click', async () => {
    if (!chatManager.currentRoom) return;

    if (confirm(`Are you sure you want to delete "${chatManager.currentRoom.name}"?`)) {
        try {
            await chatManager.deleteRoom(chatManager.currentRoom.id);
            document.getElementById('room-settings-modal').style.display = 'none';
        } catch (error) {
            alert('Error deleting room: ' + error.message);
        }
    }
});

// Start DM
document.getElementById('start-dm-btn').addEventListener('click', async () => {
    const userId = document.getElementById('dm-user-select').value;
    if (!userId) {
        alert('Please select a user');
        return;
    }

    try {
        await chatManager.startDM(userId);
        document.getElementById('new-dm-modal').style.display = 'none';
    } catch (error) {
        alert('Error starting DM: ' + error.message);
    }
});