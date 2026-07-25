const COGNITO_ENDPOINT = () => `https://cognito-idp.${CONFIG.REGION}.amazonaws.com/`;

async function cognitoRequest(action, payload) {
  const res = await fetch(COGNITO_ENDPOINT(), {
    method: "POST",
    headers: {
      "Content-Type": "application/x-amz-json-1.1",
      "X-Amz-Target": `AWSCognitoIdentityProviderService.${action}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = data.message || data.__type || "Something went wrong. Please try again.";
    throw new Error(message);
  }
  return data;
}

const Auth = {
  // --- Direct-to-Cognito public operations (no auth required) ---
  signUp(email, password) {
    return cognitoRequest("SignUp", {
      ClientId: CONFIG.USER_POOL_CLIENT_ID,
      Username: email.toLowerCase().trim(),
      Password: password,
      UserAttributes: [{ Name: "email", Value: email.toLowerCase().trim() }],
    });
  },

  confirmSignUp(email, code) {
    return cognitoRequest("ConfirmSignUp", {
      ClientId: CONFIG.USER_POOL_CLIENT_ID,
      Username: email.toLowerCase().trim(),
      ConfirmationCode: code,
    });
  },

  resendConfirmationCode(email) {
    return cognitoRequest("ResendConfirmationCode", {
      ClientId: CONFIG.USER_POOL_CLIENT_ID,
      Username: email.toLowerCase().trim(),
    });
  },

  forgotPassword(email) {
    return cognitoRequest("ForgotPassword", {
      ClientId: CONFIG.USER_POOL_CLIENT_ID,
      Username: email.toLowerCase().trim(),
    });
  },

  confirmForgotPassword(email, code, newPassword) {
    return cognitoRequest("ConfirmForgotPassword", {
      ClientId: CONFIG.USER_POOL_CLIENT_ID,
      Username: email.toLowerCase().trim(),
      ConfirmationCode: code,
      Password: newPassword,
    });
  },

  // --- Login goes through our own API (adds hard lockout after N failures) ---
  async login(email, password) {
    const res = await fetch(`${CONFIG.API_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: email.toLowerCase().trim(), password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || "Login failed");
      err.status = res.status;
      err.data = data;
      throw err;
    }
    localStorage.setItem("accessToken", data.accessToken);
    localStorage.setItem("idToken", data.idToken);
    localStorage.setItem("refreshToken", data.refreshToken);
    localStorage.setItem("userEmail", email.toLowerCase().trim());
    return data;
  },

  logout() {
    localStorage.removeItem("accessToken");
    localStorage.removeItem("idToken");
    localStorage.removeItem("refreshToken");
    localStorage.removeItem("userEmail");
    window.location.href = "login.html";
  },

  getAccessToken() {
    return localStorage.getItem("accessToken");
  },

  getUserEmail() {
    return localStorage.getItem("userEmail") || "";
  },

  isLoggedIn() {
    return Boolean(localStorage.getItem("accessToken"));
  },

  // Redirect to login if not authenticated — call at top of protected pages
  requireAuth() {
    if (!Auth.isLoggedIn()) {
      window.location.href = "login.html";
    }
  },
};

// Authenticated fetch wrapper for calling the Tools/Wishlist API.
// Redirects to login if the token is missing/rejected.
async function apiFetch(path, options = {}) {
  const token = Auth.getAccessToken();
  if (!token) {
    Auth.logout();
    return;
  }
  const res = await fetch(`${CONFIG.API_URL}${path}`, {
    ...options,
    headers: {
      ...(options.headers || {}),
      Authorization: `Bearer ${token}`,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
    },
  });
  if (res.status === 401) {
    Auth.logout();
    return;
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}
