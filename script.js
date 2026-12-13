// ================= INITIALIZE ON PAGE LOAD =================
document.addEventListener('DOMContentLoaded', () => {
  if (typeof AOS !== 'undefined') {
    AOS.init({
      duration: 850,
      once: true,
      offset: 80,
      easing: 'ease-out-cubic'
    });
  }

  initializeAuth();
  initializeProfileModal();
  initializeNavbar();
  initializeCounters();
  initializeBackToTop();
  initializeMobileMenu();
  initializeSmoothScroll();
});

let currentUser = null;

function deriveDisplayName(user) {
  if (user?.displayName?.trim()) return user.displayName.trim();
  const localPart = (user?.email || '').split('@')[0];
  if (!localPart) return 'Farmer';
  return localPart
    .split(/[._-]+/)
    .filter(Boolean)
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function getInitials(name) {
  const parts = String(name || 'FC').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return (parts[0]?.slice(0, 2) || 'FC').toUpperCase();
}

function getStoredProfile(uid) {
  if (!uid) return {};
  try {
    return JSON.parse(localStorage.getItem(`futurecrop_profile_${uid}`) || '{}') || {};
  } catch {
    return {};
  }
}

function saveStoredProfile(uid, data) {
  if (!uid) return;
  try {
    localStorage.setItem(`futurecrop_profile_${uid}`, JSON.stringify(data));
  } catch {}
}

function effectivePhotoUrl(user, stored) {
  return stored?.customPhoto || user?.photoURL || '';
}

function compressProfileImage(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      reject(new Error('Please choose a valid image file.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or unreadable image file.'));
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        const minDim = Math.min(img.width, img.height);
        const sx = (img.width - minDim) / 2;
        const sy = (img.height - minDim) / 2;
        ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function renderNavProfile(user) {
  const profileBtn = document.getElementById('profileBtn');
  const navDisplayName = document.getElementById('navDisplayName');
  const navRoleTag = document.getElementById('navRoleTag');
  const navAvatarImg = document.getElementById('navAvatarImg');
  const navAvatarInitials = document.getElementById('navAvatarInitials');
  if (!profileBtn || !navDisplayName) return;

  const displayName = deriveDisplayName(user);
  const stored = getStoredProfile(user.uid);
  const photoUrl = effectivePhotoUrl(user, stored);
  navDisplayName.textContent = displayName;
  if (navRoleTag) navRoleTag.textContent = stored.role || 'Profile';
  if (navAvatarInitials) navAvatarInitials.textContent = getInitials(displayName);
  profileBtn.hidden = false;

  if (navAvatarImg) {
    navAvatarImg.onerror = () => {
      navAvatarImg.hidden = true;
      navAvatarImg.removeAttribute('src');
    };
    if (photoUrl) {
      navAvatarImg.src = photoUrl;
      navAvatarImg.hidden = false;
    } else {
      navAvatarImg.hidden = true;
      navAvatarImg.removeAttribute('src');
    }
  }
}

// ================= FIREBASE AUTHENTICATION =================
function initializeAuth() {
  if (!window.firebase?.auth) {
    window.location.href = './auth/login.html';
    return;
  }
  firebase.auth().onAuthStateChanged((user) => {
    if (!user) {
      window.location.href = './auth/login.html';
      return;
    }

    currentUser = user;
    renderNavProfile(user);

    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn && !logoutBtn.dataset.bound) {
      logoutBtn.dataset.bound = 'true';
      logoutBtn.addEventListener('click', async () => {
        try {
          await firebase.auth().signOut();
          window.location.href = './auth/login.html';
        } catch (error) {
          console.error('Logout error:', error);
          alert('Error logging out. Please try again.');
        }
      });
    }
  });
}

// ================= MANAGE PROFILE MODAL =================
function initializeProfileModal() {
  const profileBtn = document.getElementById('profileBtn');
  const modal = document.getElementById('profileModal');
  const backdrop = document.getElementById('profileBackdrop');
  const closeBtn = document.getElementById('closeProfileBtn');
  const cancelBtn = document.getElementById('cancelProfileBtn');
  const form = document.getElementById('profileForm');
  const statusEl = document.getElementById('profileStatusMsg');
  const resetPwdBtn = document.getElementById('resetPwdBtn');
  const avatarTrigger = document.getElementById('avatarUploadTrigger');
  const uploadPhotoBtn = document.getElementById('uploadPhotoBtn');
  const removePhotoBtn = document.getElementById('removePhotoBtn');
  const photoInput = document.getElementById('profilePhotoInput');

  if (!profileBtn || !modal || !form) return;

  let pendingPhoto = undefined;

  function setStatus(message, isError = false) {
    if (!statusEl) return;
    statusEl.textContent = message;
    statusEl.hidden = !message;
    statusEl.classList.toggle('error', isError && Boolean(message));
  }

  function updateModalAvatarPreview(photoUrl, displayName) {
    const modalAvatarImg = document.getElementById('modalAvatarImg');
    const modalAvatarInitials = document.getElementById('modalAvatarInitials');
    modalAvatarInitials.textContent = getInitials(displayName);
    modalAvatarImg.onerror = () => {
      modalAvatarImg.hidden = true;
      modalAvatarImg.removeAttribute('src');
    };
    if (photoUrl) {
      modalAvatarImg.src = photoUrl;
      modalAvatarImg.hidden = false;
    } else {
      modalAvatarImg.hidden = true;
      modalAvatarImg.removeAttribute('src');
    }
  }

  function populateModal() {
    if (!currentUser) return;
    const displayName = deriveDisplayName(currentUser);
    const stored = getStoredProfile(currentUser.uid);
    pendingPhoto = undefined;
    if (photoInput) photoInput.value = '';

    document.getElementById('profileNameInput').value = displayName;
    document.getElementById('profileEmailInput').value = currentUser.email || '';
    document.getElementById('profileRoleSelect').value = stored.role || 'Farmer';
    document.getElementById('profileLocationInput').value = stored.location || '';

    const verifiedBadge = document.getElementById('profileVerifiedBadge');
    if (verifiedBadge) {
      verifiedBadge.textContent = currentUser.emailVerified ? 'Verified' : 'Unverified';
      verifiedBadge.classList.toggle('unverified', !currentUser.emailVerified);
    }

    document.getElementById('profileHeroSub').textContent = `${stored.role || 'Farmer'} · ${currentUser.email || ''}`;

    updateModalAvatarPreview(effectivePhotoUrl(currentUser, stored), displayName);
    if (removePhotoBtn) removePhotoBtn.hidden = !stored.customPhoto;

    const usesPassword = (currentUser.providerData || []).some(p => p.providerId === 'password');
    if (resetPwdBtn) resetPwdBtn.hidden = !usesPassword;
    setStatus('');
  }

  avatarTrigger?.addEventListener('click', () => photoInput?.click());
  uploadPhotoBtn?.addEventListener('click', () => photoInput?.click());

  photoInput?.addEventListener('change', async () => {
    const file = photoInput.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressProfileImage(file);
      pendingPhoto = dataUrl;
      updateModalAvatarPreview(dataUrl, document.getElementById('profileNameInput').value || deriveDisplayName(currentUser));
      if (removePhotoBtn) removePhotoBtn.hidden = false;
      setStatus('Photo selected. Click Save Changes to apply.');
    } catch (error) {
      setStatus(error?.message || 'Could not process image.', true);
    }
  });

  removePhotoBtn?.addEventListener('click', () => {
    pendingPhoto = '';
    if (photoInput) photoInput.value = '';
    updateModalAvatarPreview(currentUser?.photoURL || '', document.getElementById('profileNameInput').value || deriveDisplayName(currentUser));
    removePhotoBtn.hidden = true;
    setStatus('Custom photo removed. Click Save Changes to apply.');
  });

  function openModal() {
    if (!currentUser) return;
    // Close mobile nav drawer if open
    document.getElementById('navLinks')?.classList.remove('active');
    document.getElementById('navBackdrop')?.classList.remove('active');
    const toggle = document.getElementById('mobileMenuToggle');
    if (toggle) {
      toggle.setAttribute('aria-expanded', 'false');
      const icon = toggle.querySelector('i');
      if (icon) icon.className = 'fas fa-bars';
    }

    populateModal();
    modal.hidden = false;
    profileBtn.setAttribute('aria-expanded', 'true');
    document.body.style.overflow = 'hidden';
    document.getElementById('profileNameInput')?.focus();
  }

  function closeModal() {
    modal.hidden = true;
    profileBtn.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
  }

  profileBtn.addEventListener('click', openModal);
  backdrop?.addEventListener('click', closeModal);
  closeBtn?.addEventListener('click', closeModal);
  cancelBtn?.addEventListener('click', closeModal);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.hidden) closeModal();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!currentUser) return;

    const newName = document.getElementById('profileNameInput').value.trim();
    const role = document.getElementById('profileRoleSelect').value;
    const location = document.getElementById('profileLocationInput').value.trim();
    const saveBtn = document.getElementById('saveProfileBtn');

    if (!newName) {
      setStatus('Please enter your name.', true);
      return;
    }

    saveBtn.disabled = true;
    setStatus('Saving profile...');
    try {
      await currentUser.updateProfile({ displayName: newName });
      const prevStored = getStoredProfile(currentUser.uid);
      const customPhoto = pendingPhoto !== undefined ? (pendingPhoto || undefined) : prevStored.customPhoto;
      saveStoredProfile(currentUser.uid, { role, location, ...(customPhoto ? { customPhoto } : {}) });
      pendingPhoto = undefined;
      renderNavProfile(currentUser);
      updateModalAvatarPreview(effectivePhotoUrl(currentUser, getStoredProfile(currentUser.uid)), newName);
      document.getElementById('profileHeroSub').textContent = `${role} · ${currentUser.email || ''}`;
      setStatus('Profile updated successfully.');
    } catch (error) {
      setStatus(error?.message || 'Could not update profile.', true);
    } finally {
      saveBtn.disabled = false;
    }
  });

  resetPwdBtn?.addEventListener('click', async () => {
    if (!currentUser?.email) return;
    resetPwdBtn.disabled = true;
    try {
      await firebase.auth().sendPasswordResetEmail(currentUser.email);
      setStatus(`Password reset email sent to ${currentUser.email}.`);
    } catch (error) {
      setStatus(error?.message || 'Could not send password reset email.', true);
    } finally {
      resetPwdBtn.disabled = false;
    }
  });
}

// ================= NAVBAR SCROLL EFFECT =================
function initializeNavbar() {
  const navbar = document.getElementById('navbar');
  const sections = document.querySelectorAll('section[id]');
  const navLinks = document.querySelectorAll('.nav-link');

  function updateNavbarState() {
    const scrollY = window.pageYOffset;
    navbar?.classList.toggle('scrolled', scrollY > 40);

    let current = 'home';
    sections.forEach(section => {
      if (scrollY >= section.offsetTop - 180) {
        current = section.getAttribute('id');
      }
    });

    navLinks.forEach(link => {
      link.classList.toggle('active', link.getAttribute('href') === `#${current}`);
    });
  }

  window.addEventListener('scroll', updateNavbarState, { passive: true });
  updateNavbarState();
}

// ================= MOBILE MENU TOGGLE =================
function initializeMobileMenu() {
  const mobileMenuToggle = document.getElementById('mobileMenuToggle');
  const navLinks = document.getElementById('navLinks');
  const navBackdrop = document.getElementById('navBackdrop');

  if (!mobileMenuToggle || !navLinks) return;

  function setMenuOpen(open) {
    navLinks.classList.toggle('active', open);
    navBackdrop?.classList.toggle('active', open);
    mobileMenuToggle.setAttribute('aria-expanded', String(open));
    const icon = mobileMenuToggle.querySelector('i');
    if (icon) icon.className = open ? 'fas fa-times' : 'fas fa-bars';
  }

  mobileMenuToggle.addEventListener('click', () => {
    setMenuOpen(!navLinks.classList.contains('active'));
  });

  navBackdrop?.addEventListener('click', () => setMenuOpen(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') setMenuOpen(false);
  });
  window.addEventListener('resize', () => {
    if (window.innerWidth > 995) setMenuOpen(false);
  });

  navLinks.querySelectorAll('a').forEach(link => {
    link.addEventListener('click', () => setMenuOpen(false));
  });
}

// ================= ANIMATED COUNTERS =================
function initializeCounters() {
  const counters = document.querySelectorAll('.counter');
  const countersSection = document.querySelector('.stats-bar');
  if (!counters.length || !countersSection) return;

  let hasAnimated = false;
  const animateCounters = () => {
    if (hasAnimated) return;
    const sectionPosition = countersSection.getBoundingClientRect().top;
    if (sectionPosition < window.innerHeight * 0.92) {
      hasAnimated = true;
      counters.forEach(counter => {
        const target = Number(counter.getAttribute('data-target')) || 0;
        let current = 0;
        const step = Math.max(1, Math.ceil(target / 24));
        const tick = () => {
          current = Math.min(target, current + step);
          counter.textContent = String(current);
          if (current < target) requestAnimationFrame(tick);
        };
        tick();
      });
    }
  };

  window.addEventListener('scroll', animateCounters, { passive: true });
  animateCounters();
}

// ================= BACK TO TOP BUTTON =================
function initializeBackToTop() {
  const backToTopBtn = document.getElementById('backToTop');
  if (!backToTopBtn) return;

  window.addEventListener('scroll', () => {
    backToTopBtn.classList.toggle('visible', window.pageYOffset > 300);
  }, { passive: true });

  backToTopBtn.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
}

// ================= SMOOTH SCROLL =================
function initializeSmoothScroll() {
  document.querySelectorAll('a[href^="#"]').forEach(link => {
    link.addEventListener('click', (e) => {
      const href = link.getAttribute('href');
      if (href === '#') {
        e.preventDefault();
        return;
      }
      const target = document.querySelector(href);
      if (target) {
        e.preventDefault();
        const offsetTop = target.offsetTop - 92;
        window.scrollTo({ top: offsetTop, behavior: 'smooth' });
      }
    });
  });
}

window.addEventListener('load', () => {
  document.body.classList.add('loaded');
  if (typeof AOS !== 'undefined') AOS.refresh();
  initializeCardTilt();
  initializeIntersectionObserver();
  if (window.innerWidth > 995) {
    initializeCursorGlow();
  }
});

// ================= FEATURE CARD 3D TILT =================
function initializeCardTilt() {
  if (window.innerWidth <= 995) return;
  document.querySelectorAll('.feature-card').forEach(card => {
    card.addEventListener('mousemove', (e) => {
      const rect = card.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const rotateX = (y - rect.height / 2) / 24;
      const rotateY = (rect.width / 2 - x) / 24;
      card.style.transform = `perspective(1000px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) translateY(-10px)`;
    });

    card.addEventListener('mouseleave', () => {
      card.style.transform = '';
    });
  });
}

// ================= CURSOR GLOW EFFECT =================
function initializeCursorGlow() {
  const cursor = document.createElement('div');
  cursor.className = 'cursor-glow';
  cursor.style.cssText = `
    position: fixed;
    width: 400px;
    height: 400px;
    border-radius: 50%;
    background: radial-gradient(circle, rgba(16, 185, 129, 0.1), transparent 70%);
    pointer-events: none;
    z-index: 9999;
    transform: translate(-50%, -50%);
    transition: opacity 0.3s ease;
    opacity: 0;
  `;
  document.body.appendChild(cursor);

  let mouseX = 0;
  let mouseY = 0;
  let cursorX = 0;
  let cursorY = 0;

  document.addEventListener('mousemove', (e) => {
    mouseX = e.clientX;
    mouseY = e.clientY;
    cursor.style.opacity = '1';
  });

  document.addEventListener('mouseleave', () => {
    cursor.style.opacity = '0';
  });

  function animate() {
    cursorX += (mouseX - cursorX) * 0.1;
    cursorY += (mouseY - cursorY) * 0.1;
    cursor.style.left = cursorX + 'px';
    cursor.style.top = cursorY + 'px';
    requestAnimationFrame(animate);
  }
  animate();
}

// ================= INTERSECTION OBSERVER =================
function initializeIntersectionObserver() {
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) entry.target.classList.add('animate-in');
    });
  }, { threshold: 0.1, rootMargin: '0px 0px -80px 0px' });

  document.querySelectorAll('.feature-card, .step-card, .stat-item').forEach(el => observer.observe(el));
}
