// Firebase Authentication for Signup
// Handles email/password signup and Google signup

class SignupForm {
    constructor() {
        this.form = document.getElementById('signupForm');
        this.submitBtn = this.form.querySelector('button[type="submit"]');
        this.googleBtn = document.getElementById('googleSignUpBtn');
        this.messageDiv = document.getElementById('signupMessage');
        this.isSubmitting = false;

        this.init();
    }

    init() {
        this.addEventListeners();
        if (!window.firebase?.auth) {
            this.showMessage('Firebase sign-up is unavailable. Check your connection.', 'error');
            return;
        }
        this.setupGoogleSignUp();
        this.checkAuthState();
        this.createLoadingOverlay();
    }

    createLoadingOverlay() {
        const overlay = document.createElement('div');
        overlay.id = 'loadingOverlay';
        overlay.className = 'auth-loading-overlay';
        overlay.setAttribute('role', 'status');
        overlay.setAttribute('aria-label', 'Creating workspace');

        const spinner = document.createElement('div');
        spinner.className = 'auth-loading-spinner';

        const label = document.createElement('span');
        label.className = 'auth-loading-text';
        label.textContent = 'Setting up your dashboard...';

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

    checkAuthState() {
        // Check if user is already logged in
        firebase.auth().onAuthStateChanged((user) => {
            if (user && !this.isSubmitting) {
                // User is signed in, redirect to main page
                window.location.href = '../index.html';
            }
        });
    }

    addEventListeners() {
        this.form.addEventListener('submit', (e) => this.handleSubmit(e));
        this.googleBtn.addEventListener('click', (e) => this.handleGoogleSignUp(e));
    }

    setupGoogleSignUp() {
        this.provider = new firebase.auth.GoogleAuthProvider();
    }

    async handleSubmit(e) {
        e.preventDefault();
        if (!window.firebase?.auth) {
            this.showMessage('Firebase sign-up is unavailable. Check your connection.', 'error');
            return;
        }
        if (this.isSubmitting) return;

        const name = document.getElementById('signupName').value.trim();
        const email = document.getElementById('signupEmail').value;
        const password = document.getElementById('signupPassword').value;
        const confirmPassword = document.getElementById('signupConfirmPassword').value;
        const role = document.getElementById('signupRole')?.value || 'Farmer';

        if (!name || !email || !password || !confirmPassword) {
            this.showMessage('Please fill in all fields', 'error');
            return;
        }

        if (password !== confirmPassword) {
            this.showMessage('Passwords do not match', 'error');
            return;
        }

        if (password.length < 6) {
            this.showMessage('Password should be at least 6 characters', 'error');
            return;
        }

        this.isSubmitting = true;
        this.setLoading(true);

        try {
            const userCredential = await firebase.auth().createUserWithEmailAndPassword(email, password);
            // Update display name
            await userCredential.user.updateProfile({
                displayName: name
            });
            try {
                localStorage.setItem(`futurecrop_profile_${userCredential.user.uid}`, JSON.stringify({ role }));
            } catch {}
            this.showMessage('Account created successfully!', 'success');
            this.showLoadingAnimation();
            setTimeout(() => {
                window.location.href = '../index.html';
            }, 1500);
        } catch (error) {
            this.showMessage(this.getErrorMessage(error.code), 'error');
        } finally {
            this.isSubmitting = false;
            this.setLoading(false);
        }
    }

    async handleGoogleSignUp(e) {
        e.preventDefault();
        if (!window.firebase?.auth) {
            this.showMessage('Firebase sign-up is unavailable. Check your connection.', 'error');
            return;
        }
        this.setLoading(true, this.googleBtn);

        try {
            await firebase.auth().signInWithPopup(this.provider);
            this.showMessage('Google sign-up successful!', 'success');

            // Show loading animation
            this.showLoadingAnimation();

            setTimeout(() => {
                window.location.href = '../index.html';
            }, 2000);
        } catch (error) {
            this.showMessage(this.getErrorMessage(error.code), 'error');
        } finally {
            this.setLoading(false, this.googleBtn);
        }
    }

    setLoading(loading, btn = this.submitBtn) {
        const label = btn.querySelector('.btn-text');
        if (loading) {
            btn.disabled = true;
            btn.classList.add('loading');
            if (label) {
                label.textContent = btn === this.submitBtn ? 'Creating account...' : 'Connecting...';
            }
        } else {
            btn.disabled = false;
            btn.classList.remove('loading');
            if (label) {
                label.textContent = btn === this.submitBtn ? 'Create Account' : 'Continue with Google';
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
            case 'auth/email-already-in-use':
                return 'An account with this email already exists.';
            case 'auth/invalid-email':
                return 'Invalid email address.';
            case 'auth/weak-password':
                return 'Password is too weak.';
            case 'auth/operation-not-allowed':
                return 'Operation not allowed.';
            default:
                return 'An error occurred. Please try again.';
        }
    }
}

// Initialize when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    new SignupForm();
});
