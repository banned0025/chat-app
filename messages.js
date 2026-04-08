// ==========================================
// MESSAGE MANAGEMENT MODULE
// ==========================================

class MessageManager {
    constructor() {
        this.messages = [];
        this.typingUsers = {};
        this.setupUI();
    }

    /**
     * Setup message input UI
     */
    setupUI() {
        const messageInput = document.getElementById('message-input');
        const sendButton = document.getElementById('send-button');
        const emojiButton = document.getElementById('emoji-button');
        const fileButton = document.getElementById('file-button');
        const voiceButton = document.getElementById('voice-button');

        sendButton.addEventListener('click', () => this.sendMessage());
        messageInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                this.sendMessage();
            }
        });

        messageInput.addEventListener('input', () => this.handleTyping());

        emojiButton.addEventListener('click', () => this.toggleEmojiPicker());
        fileButton.addEventListener('click', () => this.showFileUpload());
        voiceButton.addEventListener('click', () => this.showVoiceRecorder());

        // Emoji picker
        document.querySelector('emoji-picker').addEventListener('emoji-click', (e) => {
            const input = document.getElementById('message-input');
            input.value += e.detail.unicode;
            input.focus();
        });

        // Setup dropzone for files
        this.setupDropzone();
    }

    /**
     * Load messages for a room
     */
    async loadMessages(roomId) {
        try {
            const snapshot = await db.collection('messages')
                .where('roomId', '==', roomId)
                .where('deletedAt', '==', null)
                .orderBy('createdAt', 'asc')
                .limit(50)
                .get();

            this.messages = [];
            const messagesBox = document.getElementById('messages-box');
            messagesBox.innerHTML = '';

            snapshot.forEach((doc) => {
                const message = { id: doc.id, ...doc.data() };
                this.messages.push(message);
                this.displayMessage(message);
            });

            this.scrollToBottom();

            // Set up real-time listener for new messages
            this.setupMessageListener(roomId);
        } catch (error) {
            console.error('Error loading messages:', error);
        }
    }

    /**
     * Load direct messages
     */
    async loadDMMessages(conversationId) {
        try {
            const snapshot = await db.collection('messages')
                .where('conversationId', '==', conversationId)
                .where('deletedAt', '==', null)
                .orderBy('createdAt', 'asc')
                .limit(50)
                .get();

            this.messages = [];
            const messagesBox = document.getElementById('messages-box');
            messagesBox.innerHTML = '';

            snapshot.forEach((doc) => {
                const message = { id: doc.id, ...doc.data() };
                this.messages.push(message);
                this.displayMessage(message);
            });

            this.scrollToBottom();

            // Set up real-time listener
            this.setupDMListener(conversationId);
        } catch (error) {
            console.error('Error loading DM messages:', error);
        }
    }

    /**
     * Setup real-time message listener
     */
    setupMessageListener(roomId) {
        // Remove previous listener
        if (this.unsubscribe) {
            this.unsubscribe();
        }

        this.unsubscribe = db.collection('messages')
            .where('roomId', '==', roomId)
            .where('deletedAt', '==', null)
            .orderBy('createdAt', 'asc')
            .onSnapshot((snapshot) => {
                snapshot.docChanges().forEach((change) => {
                    if (change.type === 'added') {
                        const message = { id: change.doc.id, ...change.doc.data() };
                        if (!this.messages.find(m => m.id === message.id)) {
                            this.messages.push(message);
                            this.displayMessage(message);
                            this.scrollToBottom();
                        }
                    } else if (change.type === 'modified') {
                        const message = { id: change.doc.id, ...change.doc.data() };
                        const index = this.messages.findIndex(m => m.id === message.id);
                        if (index > -1) {
                            this.messages[index] = message;
                            this.updateMessageDisplay(message);
                        }
                    }
                });
            });
    }

    /**
     * Setup DM listener
     */
    setupDMListener(conversationId) {
        if (this.unsubscribe) {
            this.unsubscribe();
        }

        this.unsubscribe = db.collection('messages')
            .where('conversationId', '==', conversationId)
            .where('deletedAt', '==', null)
            .orderBy('createdAt', 'asc')
            .onSnapshot((snapshot) => {
                snapshot.docChanges().forEach((change) => {
                    if (change.type === 'added') {
                        const message = { id: change.doc.id, ...change.doc.data() };
                        if (!this.messages.find(m => m.id === message.id)) {
                            this.messages.push(message);
                            this.displayMessage(message);
                            this.scrollToBottom();
                        }
                    }
                });
            });
    }

    /**
     * Send a message
     */
    async sendMessage() {
        const input = document.getElementById('message-input');
        const text = input.value.trim();

        if (!text) return;

        try {
            // Determine if it's a room or DM message
            let messageData = {
                senderId: authManager.currentUser.uid,
                senderName: (await authManager.loadUserProfile()).displayName,
                senderAvatar: (await authManager.loadUserProfile()).avatar,
                text: text,
                type: 'text',
                reactions: {},
                createdAt: new Date(),
                edited: false
            };

            if (chatManager.currentChatType === 'room') {
                messageData.roomId = chatManager.currentRoom.id;
            } else if (chatManager.currentChatType === 'dm') {
                messageData.conversationId = chatManager.currentDM.id;
            }

            // Add to Firestore
            await db.collection('messages').add(messageData);

            // Update DM last message
            if (chatManager.currentChatType === 'dm') {
                await db.collection('directMessages').doc(chatManager.currentDM.id).update({
                    lastMessage: text,
                    lastMessageTime: new Date()
                });
            }

            // Clear input and stop typing
            input.value = '';
            await this.stopTyping();

            // Create notification for mentions
            this.checkForMentions(text);
        } catch (error) {
            console.error('Error sending message:', error);
        }
    }

    /**
     * Send file/image message
     */
    async sendFileMessage(file) {
        try {
            const filename = `messages/${Date.now()}_${file.name}`;
            const ref = storage.ref(filename);
            await ref.put(file);
            const url = await ref.getDownloadURL();

            const fileType = file.type.startsWith('image/') ? 'image' : 'file';

            const messageData = {
                senderId: authManager.currentUser.uid,
                senderName: (await authManager.loadUserProfile()).displayName,
                senderAvatar: (await authManager.loadUserProfile()).avatar,
                text: file.name,
                type: fileType,
                fileUrl: url,
                reactions: {},
                createdAt: new Date()
            };

            if (chatManager.currentChatType === 'room') {
                messageData.roomId = chatManager.currentRoom.id;
            } else {
                messageData.conversationId = chatManager.currentDM.id;
            }

            await db.collection('messages').add(messageData);
        } catch (error) {
            console.error('Error sending file:', error);
        }
    }

    /**
     * Send voice message
     */
    async sendVoiceMessage(audioBlob) {
        try {
            const filename = `messages/voice/${Date.now()}.webm`;
            const ref = storage.ref(filename);
            await ref.put(audioBlob);
            const url = await ref.getDownloadURL();

            const messageData = {
                senderId: authManager.currentUser.uid,
                senderName: (await authManager.loadUserProfile()).displayName,
                senderAvatar: (await authManager.loadUserProfile()).avatar,
                text: 'Voice message',
                type: 'voice',
                fileUrl: url,
                reactions: {},
                createdAt: new Date()
            };

            if (chatManager.currentChatType === 'room') {
                messageData.roomId = chatManager.currentRoom.id;
            } else {
                messageData.conversationId = chatManager.currentDM.id;
            }

            await db.collection('messages').add(messageData);
        } catch (error) {
            console.error('Error sending voice:', error);
        }
    }

    /**
     * Display a message in chat
     */
    displayMessage(message) {
        const messagesBox = document.getElementById('messages-box');
        const messageDiv = document.createElement('div');
        const isOwnMessage = message.senderId === authManager.currentUser.uid;

        messageDiv.className = `message ${isOwnMessage ? 'own' : 'other'}`;
        messageDiv.id = `msg-${message.id}`;
        messageDiv.dataset.messageId = message.id;

        let contentHTML = '';

        if (message.type === 'text') {
            contentHTML = `<div class="message-text">${escapeHtml(message.text)}</div>`;
        } else if (message.type === 'image') {
            contentHTML = `
                <img src="${message.fileUrl}" alt="Shared image" class="message-image">
                <p class="message-filename">${escapeHtml(message.text)}</p>
            `;
        } else if (message.type === 'file') {
            contentHTML = `
                <a href="${message.fileUrl}" target="_blank" class="message-file">
                    📎 ${escapeHtml(message.text)}
                </a>
            `;
        } else if (message.type === 'voice') {
            contentHTML = `
                <audio controls class="message-voice">
                    <source src="${message.fileUrl}" type="audio/webm">
                </audio>
            `;
        }

        const time = new Date(message.createdAt.toDate()).toLocaleTimeString();

        messageDiv.innerHTML = `
            <div class="message-header">
                <img src="${message.senderAvatar}" alt="${message.senderName}" class="message-avatar">
                <span class="message-username">${escapeHtml(message.senderName)}</span>
                <span class="message-time">${time}</span>
                ${message.edited ? '<span class="message-edited">(edited)</span>' : ''}
            </div>
            <div class="message-content">
                ${contentHTML}
            </div>
            <div class="message-reactions" id="reactions-${message.id}">
                ${this.renderReactions(message)}
            </div>
            <div class="message-actions">
                <button class="reaction-button" onclick="messageManager.showReactions('${message.id}')">😊</button>
                ${isOwnMessage ? `
                    <button class="edit-button" onclick="messageManager.editMessage('${message.id}')">Edit</button>
                    <button class="delete-button" onclick="messageManager.deleteMessage('${message.id}')">Delete</button>
                ` : ''}
            </div>
        `;

        messagesBox.appendChild(messageDiv);
    }

    /**
     * Update message display for edits
     */
    updateMessageDisplay(message) {
        const messageDiv = document.querySelector(`#msg-${message.id}`);
        if (messageDiv) {
            // Re-render the message
            messageDiv.remove();
            this.displayMessage(message);
        }
    }

    /**
     * Edit message
     */
    async editMessage(messageId) {
        const message = this.messages.find(m => m.id === messageId);
        if (!message) return;

        const newText = prompt('Edit message:', message.text);
        if (newText && newText !== message.text) {
            try {
                await db.collection('messages').doc(messageId).update({
                    text: newText,
                    edited: true,
                    editedAt: new Date()
                });
            } catch (error) {
                console.error('Error editing message:', error);
            }
        }
    }

    /**
     * Delete message (soft delete)
     */
    async deleteMessage(messageId) {
        if (confirm('Delete this message?')) {
            try {
                await db.collection('messages').doc(messageId).update({
                    deletedAt: new Date()
                });

                // Remove from display
                document.querySelector(`#msg-${messageId}`).remove();
            } catch (error) {
                console.error('Error deleting message:', error);
            }
        }
    }

    /**
     * Add emoji reaction to message
     */
    async addReaction(messageId, emoji) {
        try {
            const message = this.messages.find(m => m.id === messageId);
            if (!message) return;

            const reactions = message.reactions || {};
            const userId = authManager.currentUser.uid;

            if (!reactions[emoji]) {
                reactions[emoji] = [];
            }

            if (!reactions[emoji].includes(userId)) {
                reactions[emoji].push(userId);
            }

            await db.collection('messages').doc(messageId).update({
                reactions: reactions
            });
        } catch (error) {
            console.error('Error adding reaction:', error);
        }
    }

    /**
     * Render reactions for a message
     */
    renderReactions(message) {
        if (!message.reactions || Object.keys(message.reactions).length === 0) {
            return '';
        }

        let reactionsHTML = '';
        for (const [emoji, userIds] of Object.entries(message.reactions)) {
            reactionsHTML += `
                <span class="reaction" onclick="messageManager.addReaction('${message.id}', '${emoji}')">
                    ${emoji} ${userIds.length}
                </span>
            `;
        }
        return reactionsHTML;
    }

    /**
     * Show emoji reactions menu
     */
    showReactions(messageId) {
        const emojis = ['👍', '❤️', '😂', '😮', '😢', '🔥'];
        const menu = document.createElement('div');
        menu.className = 'reactions-menu';

        emojis.forEach((emoji) => {
            const btn = document.createElement('button');
            btn.textContent = emoji;
            btn.addEventListener('click', () => {
                this.addReaction(messageId, emoji);
                menu.remove();
            });
            menu.appendChild(btn);
        });

        document.body.appendChild(menu);
        setTimeout(() => menu.remove(), 5000);
    }

    /**
     * Handle typing indicator
     */
    async handleTyping() {
        if (!chatManager.currentRoom && !chatManager.currentDM) return;

        const typingPath = chatManager.currentChatType === 'room'
            ? `rooms/${chatManager.currentRoom.id}/typing/${authManager.currentUser.uid}`
            : `directMessages/${chatManager.currentDM.id}/typing/${authManager.currentUser.uid}`;

        if (!this.typingTimeout) {
            try {
                // Start typing
                const collectionPath = chatManager.currentChatType === 'room' ? 'rooms' : 'directMessages';
                const docId = chatManager.currentChatType === 'room' ? chatManager.currentRoom.id : chatManager.currentDM.id;

                await db.collection(collectionPath).doc(docId).update({
                    [`typing.${authManager.currentUser.uid}`]: new Date()
                });
            } catch (error) {
                console.error('Error updating typing:', error);
            }
        }

        clearTimeout(this.typingTimeout);
        this.typingTimeout = setTimeout(() => this.stopTyping(), 3000);
    }

    /**
     * Stop typing indicator
     */
    async stopTyping() {
        if (!chatManager.currentRoom && !chatManager.currentDM) return;

        try {
            const collectionPath = chatManager.currentChatType === 'room' ? 'rooms' : 'directMessages';
            const docId = chatManager.currentChatType === 'room' ? chatManager.currentRoom.id : chatManager.currentDM.id;

            await db.collection(collectionPath).doc(docId).update({
                [`typing.${authManager.currentUser.uid}`]: firebase.firestore.FieldValue.delete()
            });
        } catch (error) {
            console.error('Error stopping typing:', error);
        }

        this.typingTimeout = null;
    }

    /**
     * Listen for typing indicators
     */
    async listenForTyping(roomId) {
        if (this.typingUnsubscribe) {
            this.typingUnsubscribe();
        }

        this.typingUnsubscribe = db.collection('rooms').doc(roomId).onSnapshot((doc) => {
            const typing = doc.data()?.typing || {};
            const typingUserNames = Object.entries(typing)
                .filter(([userId]) => userId !== authManager.currentUser.uid)
                .map(([userId]) => {
                    const user = this.getUserName(userId);
                    return user;
                });

            const typingIndicator = document.getElementById('typing-indicator');
            const typingUsers = document.getElementById('typing-users');

            if (typingUserNames.length > 0) {
                typingUsers.textContent = `${typingUserNames.join(', ')} ${typingUserNames.length === 1 ? 'is' : 'are'} typing...`;
                typingIndicator.style.display = 'flex';
            } else {
                typingIndicator.style.display = 'none';
            }
        });
    }

    /**
     * Get user name by ID
     */
    async getUserName(userId) {
        try {
            const doc = await db.collection('users').doc(userId).get();
            return doc.data()?.displayName || 'Unknown';
        } catch {
            return 'Unknown';
        }
    }

    /**
     * Check for mentions in text
     */
    checkForMentions(text) {
        const mentions = text.match(/@\w+/g) || [];
        mentions.forEach((mention) => {
            const username = mention.substring(1);
            // Create notification for mentioned user
            notificationManager.createNotification({
                type: 'mention',
                title: 'You were mentioned',
                message: `${(authManager.loadUserProfile()).displayName} mentioned you`,
                relatedUserId: authManager.currentUser.uid
            });
        });
    }

    /**
     * Toggle emoji picker
     */
    toggleEmojiPicker() {
        const picker = document.getElementById('emoji-picker-container');
        picker.style.display = picker.style.display === 'none' ? 'block' : 'none';
    }

    /**
     * Show file upload
     */
    showFileUpload() {
        document.getElementById('file-upload').style.display = 'block';
    }

    /**
     * Show voice recorder
     */
    showVoiceRecorder() {
        document.getElementById('voice-recorder').style.display = 'block';
    }

    /**
     * Setup dropzone
     */
    setupDropzone() {
        if (typeof Dropzone !== 'undefined') {
            Dropzone.autoDiscover = false;
            const dropzone = new Dropzone('#file-upload', {
                url: '#',
                autoProcessQueue: false,
                maxFilesize: 50,
                accept: (file, done) => {
                    this.sendFileMessage(file);
                    done();
                }
            });
        }
    }

    /**
     * Scroll to bottom
     */
    scrollToBottom() {
        setTimeout(() => {
            const messagesBox = document.getElementById('messages-box');
            messagesBox.scrollTop = messagesBox.scrollHeight;
        }, 0);
    }
}

// Create global instance
const messageManager = new MessageManager();

// Utility function
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}