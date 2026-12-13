// Firebase Login Handler with Enhanced UI and Loading Animation
class LoginHandler {
    constructor() {
        this.form = document.getElementById('loginForm');
        this.submitBtn = this.form.querySelector('button[type="submit"]');
        this.googleBtn = document.getElementById('googleSignInBtn');
        this.messageDiv = document.getElementById('loginMessage');
        this.isSubmitting = false;

        this.init();
    }

    init() {
        this.addEventListeners();
        if (!window.firebase?.auth) {
            this.showMessage('Firebase sign-in is unavailable. Check your connection.', 'error');
            return;
        }
        this.setupGoogleSignIn();
        this.checkAuthState();
        this.createLoadingOverlay();
    }

    createLoadingOverlay() {
        const overlay = document.createElement('div');
        overlay.id = 'loadingOverlay';
        overlay.className = 'auth-loading-overlay';
        overlay.setAttribute('role', 'status');
        overlay.setAttribute('aria-label', 'Signing in');

        const spinner = document.createElement('div');
        spinner.className = 'auth-loading-spinner';

        const label = document.createElement('span');
        label.className = 'auth-loading-text';
        label.textContent = 'Preparing your dashboard...';

        overlay.appendChild(spinner);
        overlay.appendChild(label);
        document.body.appendChild(overlay);
    }

    showLoadingAnimation() {
        const overlay = document.getElementById('loadingOverlay');

        overlay.style.display = 'flex';
        setTimeout(() => {
            overlay.style.opacity = '1';
        }, 10);

    }

    addEventListeners() {
        this.form.addEventListener('submit', (e) => this.handleSubmit(e));
        this.googleBtn.addEventListener('click', (e) => this.handleGoogleSignIn(e));
        document.getElementById('forgotPassword').addEventListener('click', event => this.resetPassword(event));
    }

    async resetPassword(event) {
        event.preventDefault();
        const email = document.getElementById('loginEmail');
        if (!email.value.trim() || !email.reportValidity()) {
            this.showMessage('Enter your email address to reset your password.', 'error');
            email.focus();
            return;
        }
        try {
            await firebase.auth().sendPasswordResetEmail(email.value.trim());
            this.showMessage('If an account exists, a password reset email has been sent.', 'success');
        } catch (error) {
            if (error.code === 'auth/user-not-found') {
                this.showMessage('If an account exists, a password reset email has been sent.', 'success');
            } else {
                this.showMessage('Could not request a password reset. Try again.', 'error');
            }
        }
    }

    setupGoogleSignIn() {
        this.provider = new firebase.auth.GoogleAuthProvider();
    }

    checkAuthState() {
        // Check if user is already logged in
        firebase.auth().onAuthStateChanged((user) => {
            if (user && !this.isSubmitting) {
                // User is signed in, redirect to main page
                window.location.href = '../index.html';
            }
        });
    }

    async handleSubmit(e) {
        e.preventDefault();
        if (!window.firebase?.auth) {
            this.showMessage('Firebase sign-in is unavailable. Check your connection.', 'error');
            return;
        }
        if (this.isSubmitting) return;

        const email = document.getElementById('loginEmail').value;
        const password = document.getElementById('loginPassword').value;

        if (!email || !password) {
            this.showMessage('Please fill in all fields', 'error');
            return;
        }

        this.isSubmitting = true;
        this.setLoading(true);

        try {
            const remember = document.getElementById('rememberMe')?.checked ?? true;
            if (firebase.auth.Auth?.Persistence) {
                const mode = remember
                    ? firebase.auth.Auth.Persistence.LOCAL
                    : firebase.auth.Auth.Persistence.SESSION;
                await firebase.auth().setPersistence(mode);
            }
            await firebase.auth().signInWithEmailAndPassword(email, password);
            this.showMessage('Login successful!', 'success');

            // Show loading animation
            this.showLoadingAnimation();

            // Redirect after a delay to show the animation
            setTimeout(() => {
                window.location.href = '../index.html';
            }, 1500);
        } catch (error) {
            console.error('Login error:', error);
            this.showMessage(this.getErrorMessage(error.code), 'error');
            this.isSubmitting = false;
            this.setLoading(false);
        }
    }

    async handleGoogleSignIn(e) {
        e.preventDefault();
        if (!window.firebase?.auth) {
            this.showMessage('Firebase sign-in is unavailable. Check your connection.', 'error');
            return;
        }
        this.setLoading(true, this.googleBtn);

        try {
            await firebase.auth().signInWithPopup(this.provider);
            this.showMessage('Google sign-in successful!', 'success');

            // Show loading animation
            this.showLoadingAnimation();

            // Redirect after a delay to show the animation
            setTimeout(() => {
                window.location.href = '../index.html';
            }, 2000);
        } catch (error) {
            console.error('Google sign-in error:', error);
            this.showMessage(this.getErrorMessage(error.code), 'error');
            this.setLoading(false, this.googleBtn);
        }
    }

    setLoading(loading, btn = this.submitBtn) {
        const label = btn.querySelector('.btn-text');
        if (loading) {
            btn.disabled = true;
            btn.classList.add('loading');
            if (label) {
                label.textContent = btn === this.submitBtn ? 'Signing in...' : 'Connecting...';
            }
        } else {
            btn.disabled = false;
            btn.classList.remove('loading');
            if (label) {
                label.textContent = btn === this.submitBtn ? 'Sign In' : 'Continue with Google';
            }
        }
    }

    showMessage(message, type) {
        this.messageDiv.textContent = message;
        this.messageDiv.className = `message ${type}`;
        this.messageDiv.style.display = 'block';

        setTimeout(() => {
            this.messageDiv.style.display = 'none';
        }, 5000);
    }

    getErrorMessage(code) {
        switch (code) {
            case 'auth/user-not-found':
                return 'No account found with this email.';
            case 'auth/wrong-password':
                return 'Incorrect password.';
            case 'auth/invalid-email':
                return 'Invalid email address.';
            case 'auth/user-disabled':
                return 'This account has been disabled.';
            case 'auth/too-many-requests':
                return 'Too many failed attempts. Please try again later.';
            case 'auth/popup-closed-by-user':
                return 'Sign-in popup was closed.';
            case 'auth/cancelled-popup-request':
                return 'Sign-in was cancelled.';
            case 'auth/invalid-credential':
                return 'Invalid email or password.';
            default:
                return 'An error occurred. Please try again.';
        }
    }
}

// Initialize when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    new LoginHandler();
});