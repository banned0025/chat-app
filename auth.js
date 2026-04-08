// ==========================================
// AUTHENTICATION MODULE
// ==========================================

class AuthManager {
    constructor() {
        this.currentUser = null;
        this.setupAuthListener();
    }

    /**
     * Setup Firebase Auth listener
     */
    setupAuthListener() {
        auth.onAuthStateChanged((user) => {
            if (user) {
                this.currentUser = user;
                this.loadUserProfile();
            } else {
                this.currentUser = null;
                this.showAuthScreen();
            }
        });
    }

    /**
     * Sign up with email and password
     */
    async signup(email, password) {
        try {
            const result = await auth.createUserWithEmailAndPassword(email, password);
            const user = result.user;

            // Create user profile in Firestore
            await db.collection('users').doc(user.uid).set({
                email: email,
                username: email.split('@')[0],
                displayName: email.split('@')[0],
                avatar: this.getDefaultAvatar(email),
                bio: '',
                status: 'online',
                lastSeen: new Date(),
                notificationsEnabled: true,
                createdAt: new Date(),
                preferences: {
                    theme: 'light',
                    soundEnabled: true,
                    desktopNotifications: true
                }
            });

            return user;
        } catch (error) {
            throw new Error(this.getErrorMessage(error.code));
        }
    }

    /**
     * Login with email and password
     */
    async login(email, password) {
        try {
            const result = await auth.signInWithEmailAndPassword(email, password);
            
            // Update user status to online
            await db.collection('users').doc(result.user.uid).update({
                status: 'online',
                lastSeen: new Date()
            });

            return result.user;
        } catch (error) {
            throw new Error(this.getErrorMessage(error.code));
        }
    }

    /**
     * Logout
     */
    async logout() {
        try {
            if (this.currentUser) {
                // Update user status to offline
                await db.collection('users').doc(this.currentUser.uid).update({
                    status: 'offline',
                    lastSeen: new Date()
                });
            }
            await auth.signOut();
        } catch (error) {
            console.error('Logout error:', error);
        }
    }

    /**
     * Load user profile from Firestore
     */
    async loadUserProfile() {
        try {
            const doc = await db.collection('users').doc(this.currentUser.uid).get();
            if (doc.exists) {
                return doc.data();
            }
        } catch (error) {
            console.error('Error loading profile:', error);
        }
    }

    /**
     * Update user profile
     */
    async updateProfile(updates) {
        try {
            await db.collection('users').doc(this.currentUser.uid).update(updates);
        } catch (error) {
            console.error('Error updating profile:', error);
            throw error;
        }
    }

    /**
     * Change password
     */
    async changePassword(newPassword) {
        try {
            await this.currentUser.updatePassword(newPassword);
        } catch (error) {
            throw new Error(this.getErrorMessage(error.code));
        }
    }

    /**
     * Upload avatar
     */
    async uploadAvatar(file) {
        try {
            const filename = `avatars/${this.currentUser.uid}/${Date.now()}_${file.name}`;
            const ref = storage.ref(filename);
            await ref.put(file);
            const url = await ref.getDownloadURL();
            
            await this.updateProfile({ avatar: url });
            return url;
        } catch (error) {
            console.error('Error uploading avatar:', error);
            throw error;
        }
    }

    /**
     * Get default avatar
     */
    getDefaultAvatar(email) {
        return `https://ui-avatars.com/api/?name=${encodeURIComponent(email)}&background=random`;
    }

    /**
     * Get user-friendly error messages
     */
    getErrorMessage(code) {
        const messages = {
            'auth/email-already-in-use': 'Email already registered',
            'auth/weak-password': 'Password must be at least 6 characters',
            'auth/invalid-email': 'Invalid email address',
            'auth/user-not-found': 'User not found',
            'auth/wrong-password': 'Incorrect password',
            'auth/too-many-login-attempts': 'Too many login attempts. Try again later.'
        };
        return messages[code] || 'An error occurred. Please try again.';
    }

    /**
     * Show auth screen
     */
    showAuthScreen() {
        document.getElementById('auth-container').style.display = 'flex';
        document.getElementById('app-container').style.display = 'none';
    }

    /**
     * Show app screen
     */
    showAppScreen() {
        document.getElementById('auth-container').style.display = 'none';
        document.getElementById('app-container').style.display = 'flex';
    }
}

// Create global instance
const authManager = new AuthManager();

// ==========================================
// AUTH UI EVENT LISTENERS
// ==========================================

const loginButton = document.getElementById('login-button');
const signupButton = document.getElementById('signup-button');
const authEmail = document.getElementById('auth-email');
const authPassword = document.getElementById('auth-password');
const authError = document.getElementById('auth-error');

loginButton.addEventListener('click', async () => {
    const email = authEmail.value.trim();
    const password = authPassword.value.trim();

    if (!email || !password) {
        authError.textContent = 'Please fill in all fields';
        return;
    }

    try {
        loginButton.disabled = true;
        await authManager.login(email, password);
        authEmail.value = '';
        authPassword.value = '';
        authError.textContent = '';
    } catch (error) {
        authError.textContent = error.message;
    } finally {
        loginButton.disabled = false;
    }
});

signupButton.addEventListener('click', async () => {
    const email = authEmail.value.trim();
    const password = authPassword.value.trim();

    if (!email || !password) {
        authError.textContent = 'Please fill in all fields';
        return;
    }

    try {
        signupButton.disabled = true;
        await authManager.signup(email, password);
        authEmail.value = '';
        authPassword.value = '';
        authError.textContent = 'Account created! Please log in.';
        setTimeout(() => authError.textContent = '', 3000);
    } catch (error) {
        authError.textContent = error.message;
    } finally {
        signupButton.disabled = false;
    }
});

// Enter key to login
authEmail.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') loginButton.click();
});

authPassword.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') loginButton.click();
});