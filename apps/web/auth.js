/**
 * Auth module - User registration flow
 * Supports both Phone (SMS) and Email verification
 */

const API_BASE = "";

// Auth state
let currentMethod = null; // 'phone' | 'email'
let contactValue = ''; // phone number or email
let verificationCode = '';
let avatarDataUrl = null;

// DOM Elements
let authOverlay;
let methodSelect;
let phoneForm;
let emailForm;
let codeForm;
let profileForm;
let phoneInput;
let emailInput;
let contactDisplay;
let codeInputs;
let resendTimer;
let resendBtn;
let avatarInput;
let avatarPreview;
let avatarBtn;

// Storage key
const USER_KEY = 'nodum_user';

/**
 * Initialize auth module
 */
export function initAuth() {
  // Check if user is already registered
  const user = getCurrentUser();
  if (user) {
    hideAuthOverlay();
    return user;
  }

  // Show auth overlay
  showAuthOverlay();
  initEventListeners();
  return null;
}

/**
 * Get current user from localStorage
 */
export function getCurrentUser() {
  try {
    const data = localStorage.getItem(USER_KEY);
    return data ? JSON.parse(data) : null;
  } catch {
    return null;
  }
}

/**
 * Save user to localStorage
 */
export function saveUser(user) {
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

/**
 * Logout user
 */
export function logout() {
  localStorage.removeItem(USER_KEY);
  location.reload();
}

/**
 * Show auth overlay
 */
function showAuthOverlay() {
  authOverlay = document.getElementById('auth-overlay');
  if (authOverlay) {
    authOverlay.hidden = false;
    document.body.style.overflow = 'hidden';
  }
}

/**
 * Hide auth overlay
 */
function hideAuthOverlay() {
  authOverlay = document.getElementById('auth-overlay');
  if (authOverlay) {
    authOverlay.hidden = true;
  }
  document.body.style.overflow = '';
}

/**
 * Initialize event listeners
 */
function initEventListeners() {
  // Method selection
  methodSelect = document.getElementById('auth-method-select');
  document.getElementById('auth-select-phone')?.addEventListener('click', showPhoneForm);
  document.getElementById('auth-select-email')?.addEventListener('click', showEmailForm);

  // Forms
  phoneForm = document.getElementById('auth-phone-form');
  emailForm = document.getElementById('auth-email-form');
  codeForm = document.getElementById('auth-code-form');
  profileForm = document.getElementById('auth-profile-form');

  // Phone input
  phoneInput = document.getElementById('auth-phone');
  phoneInput?.addEventListener('input', handlePhoneInput);
  phoneInput?.addEventListener('keydown', handlePhoneKeydown);

  // Phone form submit
  phoneForm?.addEventListener('submit', handlePhoneSubmit);

  // Email input
  emailInput = document.getElementById('auth-email');

  // Email form submit
  emailForm?.addEventListener('submit', handleEmailSubmit);

  // Back buttons
  document.getElementById('auth-back-to-method-phone')?.addEventListener('click', showMethodSelect);
  document.getElementById('auth-back-to-method-email')?.addEventListener('click', showMethodSelect);
  document.getElementById('auth-back-to-contact')?.addEventListener('click', showMethodSelect);

  // Code inputs
  codeInputs = document.querySelectorAll('.auth-code-digit');
  codeInputs.forEach((input, index) => {
    input.addEventListener('input', (e) => handleCodeInput(e, index));
    input.addEventListener('keydown', (e) => handleCodeKeydown(e, index));
    input.addEventListener('paste', handleCodePaste);
  });

  // Code form submit
  codeForm?.addEventListener('submit', handleCodeSubmit);

  // Resend button
  resendBtn = document.getElementById('auth-resend-btn');
  resendBtn?.addEventListener('click', handleResendCode);

  // Profile form submit
  profileForm?.addEventListener('submit', handleProfileSubmit);

  // Avatar upload
  avatarInput = document.getElementById('auth-avatar-input');
  avatarPreview = document.getElementById('auth-avatar-preview');
  avatarBtn = document.getElementById('auth-avatar-btn');

  avatarBtn?.addEventListener('click', () => avatarInput?.click());
  avatarPreview?.addEventListener('click', () => avatarInput?.click());
  avatarInput?.addEventListener('change', handleAvatarChange);

  // Username validation
  const usernameInput = document.getElementById('auth-username');
  usernameInput?.addEventListener('input', handleUsernameInput);
}

/**
 * Show method selection
 */
function showMethodSelect() {
  methodSelect.hidden = false;
  phoneForm.hidden = true;
  emailForm.hidden = true;
  codeForm.hidden = true;
  profileForm.hidden = true;
  currentMethod = null;
  contactValue = '';
}

/**
 * Show phone form
 */
function showPhoneForm() {
  methodSelect.hidden = true;
  phoneForm.hidden = false;
  emailForm.hidden = true;
  codeForm.hidden = true;
  profileForm.hidden = true;
  currentMethod = 'phone';
  phoneInput?.focus();
}

/**
 * Show email form
 */
function showEmailForm() {
  methodSelect.hidden = true;
  phoneForm.hidden = true;
  emailForm.hidden = false;
  codeForm.hidden = true;
  profileForm.hidden = true;
  currentMethod = 'email';
  emailInput?.focus();
}

/**
 * Show code verification form
 */
function showCodeForm() {
  methodSelect.hidden = true;
  phoneForm.hidden = true;
  emailForm.hidden = true;
  codeForm.hidden = false;
  profileForm.hidden = true;

  contactDisplay = document.getElementById('auth-contact-display');
  if (contactDisplay) {
    contactDisplay.textContent = contactValue;
  }

  // Focus first code input
  setTimeout(() => codeInputs[0]?.focus(), 100);
}

/**
 * Show profile creation form
 */
function showProfileForm() {
  methodSelect.hidden = true;
  phoneForm.hidden = true;
  emailForm.hidden = true;
  codeForm.hidden = true;
  profileForm.hidden = false;

  document.getElementById('auth-first-name')?.focus();
}

/**
 * Format phone number as user types
 */
function handlePhoneInput(e) {
  let value = e.target.value.replace(/\D/g, '');

  // Format: (999) 123-45-67
  if (value.length > 0) {
    if (value.length <= 3) {
      value = `(${value}`;
    } else if (value.length <= 6) {
      value = `(${value.slice(0, 3)}) ${value.slice(3)}`;
    } else if (value.length <= 8) {
      value = `(${value.slice(0, 3)}) ${value.slice(3, 6)}-${value.slice(6)}`;
    } else {
      value = `(${value.slice(0, 3)}) ${value.slice(3, 6)}-${value.slice(6, 8)}-${value.slice(8, 10)}`;
    }
  }

  e.target.value = value;
}

function handlePhoneKeydown(e) {
  // Allow backspace to work properly
  if (e.key === 'Backspace') {
    const cursorPosition = e.target.selectionStart;
    const value = e.target.value;

    // If cursor is right after a formatting character, move back
    if (cursorPosition > 0 && [' ', '-', '(', ')'].includes(value[cursorPosition - 1])) {
      e.target.setSelectionRange(cursorPosition - 1, cursorPosition - 1);
    }
  }
}

/**
 * Handle phone form submission
 */
async function handlePhoneSubmit(e) {
  e.preventDefault();

  const rawPhone = phoneInput.value.replace(/\D/g, '');
  if (rawPhone.length < 10) {
    shakeElement(phoneInput.parentElement);
    return;
  }

  contactValue = '+7' + rawPhone;

  // Show loading state
  const btn = phoneForm.querySelector('button[type="submit"]');
  const originalText = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Отправка...';

  try {
    // Send verification code
    const response = await fetch(`${API_BASE}/api/v1/auth/phone`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: contactValue })
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to send code');
    }

    showCodeForm();
    startResendTimer();
  } catch (error) {
    console.error('Phone submit error:', error);
    alert(error.message || 'Не удалось отправить код. Попробуйте позже.');
  } finally {
    btn.disabled = false;
    btn.textContent = originalText;
  }
}

/**
 * Handle email form submission
 */
async function handleEmailSubmit(e) {
  e.preventDefault();

  const email = emailInput.value.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    shakeElement(emailInput);
    return;
  }

  contactValue = email;

  // Show loading state
  const btn = emailForm.querySelector('button[type="submit"]');
  const originalText = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Отправка...';

  try {
    // Send verification code via email
    const response = await fetch(`${API_BASE}/api/v1/auth/email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: contactValue })
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to send code');
    }

    showCodeForm();
    startResendTimer();
  } catch (error) {
    console.error('Email submit error:', error);
    alert(error.message || 'Не удалось отправить код. Попробуйте позже.');
  } finally {
    btn.disabled = false;
    btn.textContent = originalText;
  }
}

/**
 * Handle code input
 */
function handleCodeInput(e, index) {
  const input = e.target;
  const value = input.value;

  // Only allow numbers
  if (!/^\d*$/.test(value)) {
    input.value = value.replace(/\D/g, '');
    return;
  }

  if (value.length === 1) {
    input.classList.add('filled');
    // Move to next input
    if (index < codeInputs.length - 1) {
      codeInputs[index + 1].focus();
    } else {
      // All filled - auto submit
      submitCode();
    }
  } else if (value.length === 0) {
    input.classList.remove('filled');
  }
}

/**
 * Handle code input keydown
 */
function handleCodeKeydown(e, index) {
  if (e.key === 'Backspace' && !e.target.value && index > 0) {
    // Move to previous input on backspace
    codeInputs[index - 1].focus();
  } else if (e.key === 'ArrowLeft' && index > 0) {
    codeInputs[index - 1].focus();
  } else if (e.key === 'ArrowRight' && index < codeInputs.length - 1) {
    codeInputs[index + 1].focus();
  }
}

/**
 * Handle paste into code inputs
 */
function handleCodePaste(e) {
  e.preventDefault();
  const pasteData = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);

  for (let i = 0; i < pasteData.length && i < codeInputs.length; i++) {
    codeInputs[i].value = pasteData[i];
    codeInputs[i].classList.add('filled');
  }

  if (pasteData.length === 6) {
    submitCode();
  } else if (pasteData.length < 6) {
    codeInputs[pasteData.length]?.focus();
  }
}

/**
 * Handle code form submission
 */
async function handleCodeSubmit(e) {
  e.preventDefault();
  submitCode();
}

/**
 * Submit verification code
 */
async function submitCode() {
  const code = Array.from(codeInputs).map(input => input.value).join('');

  if (code.length !== 6) {
    shakeElement(document.querySelector('.auth-code-inputs'));
    return;
  }

  verificationCode = code;

  // Show loading state
  const btn = codeForm.querySelector('button[type="submit"]');
  const originalText = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Проверка...';

  try {
    // Build request body based on method
    const requestBody = currentMethod === 'phone'
      ? { phone: contactValue, code: verificationCode }
      : { email: contactValue, code: verificationCode };

    // Verify code
    const response = await fetch(`${API_BASE}/api/v1/auth/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody)
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Invalid code');
    }

    const data = await response.json();

    if (data.exists) {
      // User exists - login
      saveUser(data.user);
      hideAuthOverlay();
      location.reload();
    } else {
      // New user - show profile step
      showProfileForm();
    }
  } catch (error) {
    console.error('Code verify error:', error);
    alert(error.message || 'Неверный код. Попробуйте снова.');

    // Clear code inputs
    codeInputs.forEach(input => {
      input.value = '';
      input.classList.remove('filled');
    });
    codeInputs[0]?.focus();
  } finally {
    btn.disabled = false;
    btn.textContent = originalText;
  }
}

/**
 * Handle resend code
 */
async function handleResendCode() {
  resendBtn.hidden = true;

  try {
    const endpoint = currentMethod === 'phone' ? '/api/v1/auth/phone' : '/api/v1/auth/email';
    const body = currentMethod === 'phone'
      ? JSON.stringify({ phone: contactValue })
      : JSON.stringify({ email: contactValue });

    await fetch(`${API_BASE}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body
    });

    startResendTimer();
  } catch (error) {
    console.error('Resend error:', error);
    resendBtn.hidden = false;
    alert('Не удалось отправить код повторно');
  }
}

/**
 * Start resend timer
 */
function startResendTimer() {
  let seconds = 59;
  resendTimer = document.getElementById('auth-resend-timer');
  resendBtn.hidden = true;
  resendTimer.hidden = false;

  const interval = setInterval(() => {
    seconds--;
    resendTimer.textContent = `Отправить код повторно через ${seconds} сек`;

    if (seconds <= 0) {
      clearInterval(interval);
      resendTimer.hidden = true;
      resendBtn.hidden = false;
    }
  }, 1000);
}

/**
 * Handle avatar file selection
 */
function handleAvatarChange(e) {
  const file = e.target.files[0];
  if (!file) return;

  // Validate file type and size
  if (!file.type.startsWith('image/')) {
    alert('Пожалуйста, выберите изображение');
    return;
  }

  if (file.size > 5 * 1024 * 1024) {
    alert('Изображение должно быть меньше 5 МБ');
    return;
  }

  const reader = new FileReader();
  reader.onload = (event) => {
    avatarDataUrl = event.target.result;

    // Update preview
    avatarPreview.innerHTML = `<img src="${avatarDataUrl}" alt="Avatar">`;
    avatarPreview.classList.add('has-image');
  };
  reader.readAsDataURL(file);
}

/**
 * Handle username input - allow only valid characters
 */
function handleUsernameInput(e) {
  let value = e.target.value.toLowerCase();
  // Only allow a-z, 0-9, underscore
  value = value.replace(/[^a-z0-9_]/g, '');
  e.target.value = value;
}

/**
 * Handle profile form submission
 */
async function handleProfileSubmit(e) {
  e.preventDefault();

  const firstName = document.getElementById('auth-first-name').value.trim();
  const lastName = document.getElementById('auth-last-name').value.trim();
  const username = document.getElementById('auth-username').value.trim();

  // Validation
  if (!firstName) {
    shakeElement(document.getElementById('auth-first-name'));
    return;
  }

  if (username.length < 5) {
    shakeElement(document.getElementById('auth-username').parentElement);
    alert('Имя пользователя должно содержать минимум 5 символов');
    return;
  }

  // Show loading state
  const btn = profileForm.querySelector('button[type="submit"]');
  const originalText = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Создание профиля...';

  try {
    // Build request body
    const requestBody = {
      code: verificationCode,
      firstName,
      lastName,
      username,
      avatar: avatarDataUrl
    };

    // Add phone or email based on method
    if (currentMethod === 'phone') {
      requestBody.phone = contactValue;
    } else {
      requestBody.email = contactValue;
    }

    const response = await fetch(`${API_BASE}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody)
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Registration failed');
    }

    const user = await response.json();
    saveUser(user);
    hideAuthOverlay();
    location.reload();
  } catch (error) {
    console.error('Profile submit error:', error);
    alert(error.message || 'Не удалось создать профиль');
  } finally {
    btn.disabled = false;
    btn.textContent = originalText;
  }
}

/**
 * Shake element for error indication
 */
function shakeElement(element) {
  if (!element) return;
  element.style.animation = 'none';
  element.offsetHeight; // Trigger reflow
  element.style.animation = 'authShake 0.5s ease';

  setTimeout(() => {
    element.style.animation = '';
  }, 500);
}

// Add shake animation to styles
const shakeStyles = document.createElement('style');
shakeStyles.textContent = `
  @keyframes authShake {
    0%, 100% { transform: translateX(0); }
    10%, 30%, 50%, 70%, 90% { transform: translateX(-5px); }
    20%, 40%, 60%, 80% { transform: translateX(5px); }
  }
`;
document.head.appendChild(shakeStyles);
