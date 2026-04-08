// ==========================================
// USER MANAGEMENT MODULE
// ==========================================

class UserManager {
    constructor() {
        this.users = [];
        this.setupUI();
    }

    /**
     * Setup user profile UI
     */
    setupUI() {
        const userMenuButton = document.getElementById('user-menu-button');
        const profileModal = document.getElementById('profile-modal');
        const closeButtons = document.querySelectorAll('.close');
        const logoutButton = document.getElementById('logout-button');
        const saveProfileBtn = document.getElementById('save-profile-btn');
        const changeAvatarBtn = document.getElementById('change-avatar-btn');
        const avatarUpload = document.getElementById('avatar-upload');

        userMenuButton.addEventListener('click', () => this.showProfileModal());
        
        saveProfileBtn.addEventListener('click', () => this.saveProfile());
        
        changeAvatarBtn.addEventListener('click', () => avatarUpload.click());
        
        avatarUpload.addEventListener('change', (e) => this.uploadAvatar(e.target.files[0]));

        logoutButton.addEventListener('click', async () => {
            await authManager.logout();
        });

        closeButtons.forEach((btn) => {
            btn.addEventListener('click', (e) => {
                e.target.closest('.modal').style.display = 'none';
            });
        });
    }

    /**
     * Load all online users
     */
    async loadOnlineUsers() {
        try {
            const snapshot = await db.collection('users')
                .where('status', '==', 'online')
                .get();

            this.users = [];
            const usersList = document.getElementById('users-list');
            usersList.innerHTML = '';

            snapshot.forEach((doc) => {
                if (doc.id !== authManager.currentUser.uid) {
                    const user = { id: doc.id, ...doc.data() };
                    this.users.push(user);
                    this.addUserToUI(user);
                }
            });

            document.getElementById('user-count').textContent = `${this.users.length} online`;

            // Set up real-time listener
            this.setupUserListener();
        } catch (error) {
            console.error('Error loading users:', error);
        }
    }

    /**
     * Setup real-time user listener
     */
    setupUserListener() {
        if (this.unsubscribe) {
            this.unsubscribe();
        }

        this.unsubscribe = db.collection('users')
            .where('status', '==', 'online')
            