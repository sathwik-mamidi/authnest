document.addEventListener("DOMContentLoaded", () => {
  const addEmailModal = document.getElementById("addEmailModal");
  const addEmailBtn = document.getElementById("addEmailBtn");
  const addEmailForm = document.getElementById("addEmailForm");
  const continueBtn = document.getElementById("continueBtn");
  const otpSection = document.getElementById("otpSection");
  const errorMessage = document.getElementById("errorMessage");
  const loadingIndicator = document.getElementById("loadingIndicator");
  const emailField = document.getElementById("emailField");
  const otpField = document.getElementById("otpField");
  const logoutBtn = document.getElementById("logout");
  const profileFieldsModal = document.getElementById("profileFieldsModal");
  const profileFieldsForm = document.getElementById("profileFieldsForm");
  const profileFieldsContainer = document.getElementById(
    "profileFieldsContainer"
  );
  const profileFieldsErrorMessage = document.getElementById(
    "profileFieldsErrorMessage"
  );

  const urlSearchParams = new URLSearchParams(window.location.search);
  const requiredParams = ["client_id", "redirect_uri", "response_type"];
  const missingParams = requiredParams.filter(
    (param) => !urlSearchParams.has(param)
  );

  if (missingParams.length > 0) {
    showError(`Missing required parameters: ${missingParams.join(", ")}`);
  } else {
    getUserAccounts();
  }

  let otpRequested = false;
  let currentEmailAccount = null;

  addEmailBtn.addEventListener("click", () => {
    addEmailModal.classList.remove("hidden");
    addEmailModal.classList.add("flex");
    // Focus on the email input after a short delay
    setTimeout(() => {
      emailField.focus();
    }, 100);
  });

  addEmailModal.addEventListener("click", (e) => {
    if (e.target === addEmailModal) {
      closeAddEmailModal();
    }
  });

  profileFieldsModal.addEventListener("click", (e) => {
    if (e.target === profileFieldsModal) {
      closeProfileFieldsModal();
    }
  });

  function closeAddEmailModal() {
    addEmailModal.classList.add("hidden");
    addEmailModal.classList.remove("flex");
    resetForm();
  }

  function closeProfileFieldsModal() {
    profileFieldsModal.classList.add("hidden");
    profileFieldsModal.classList.remove("flex");
    profileFieldsErrorMessage.classList.add("hidden");
    profileFieldsForm.reset(); // Add this to reset the form
  }

  function resetForm() {
    addEmailForm.reset();
    otpSection.classList.add("hidden");
    errorMessage.classList.add("hidden");
    otpRequested = false;
  }

  continueBtn.addEventListener("click", async () => {
    if (!otpRequested) {
      await requestOTP();
    } else {
      await verifyOTP();
    }
  });

  otpField.addEventListener("input", () => {
    if (otpField.value.length === 6) {
      handleVerifyOTP(); // This function should handle OTP submission
    }
  });

  async function requestOTP() {
    const email = emailField.value;
    showLoading(true);

    try {
      const response = await fetch("/api/user/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });

      const responseData = await response.json();
      if (responseData.success) {
        otpSection.classList.remove("hidden");
        otpRequested = true;
        otpField.focus();
      } else {
        throw new Error(responseData.error || "An error occurred");
      }
    } catch (error) {
      showError(error.message);
    } finally {
      showLoading(false);
    }
  }

  async function verifyOTP() {
    const email = emailField.value;
    const otp = otpField.value;
    showLoading(true);

    try {
      const response = await fetch("/api/user/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, otp }),
      });

      const responseData = await response.json();
      if (responseData.success) {
        closeAddEmailModal();
        await getUserAccounts();
      } else {
        throw new Error(responseData.error || "Verification failed");
      }
    } catch (error) {
      showError(error.message);
    } finally {
      showLoading(false);
    }
  }

  async function getUserAccounts() {
    try {
      const clientId = urlSearchParams.get("client_id");
      const redirectUri = urlSearchParams.get("redirect_uri");

      if (!clientId || !redirectUri) {
        showError("Missing client_id or redirect_uri");
        return;
      }

      const [allowedEmailAccountsResponse, appInfoResponse] = await Promise.all(
        [
          fetch(
            `/api/user/allowed-email-accounts?clientId=${clientId}&redirectUri=${redirectUri}`
          ),
          fetch(`/api/app/info?clientId=${clientId}`),
        ]
      );

      const allowedEmailAccountsData =
        await allowedEmailAccountsResponse.json();
      const appInfoData = await appInfoResponse.json();

      if (!allowedEmailAccountsData.success || !allowedEmailAccountsData.data) {
        throw new Error(
          allowedEmailAccountsData.error || "Failed to fetch email accounts"
        );
      }

      if (!appInfoData.success || !appInfoData.data) {
        throw new Error(appInfoData.error || "Failed to fetch app info");
      }

      const { allowedEmailAccounts } = allowedEmailAccountsData.data;
      const { appInfo } = appInfoData.data;

      populateAppInfo(appInfo);
      populateEmailAccounts(allowedEmailAccounts);
    } catch (error) {
      console.error("Error in getUserAccounts:", error);
      showError(error.message || "An unexpected error occurred");
    }
  }

  function populateAppInfo(appInfo) {
    const appNameElements = document.querySelectorAll("#appName, #appNameLink");
    appNameElements.forEach((el) => {
      el.textContent = appInfo.name;
    });

    const appNameLink = document.getElementById("appNameLink");
    if (isValidUrl(appInfo.homepage)) {
      appNameLink.href = appInfo.homepage;
    } else {
      appNameLink.removeAttribute("href");
    }

    const privacyPolicyElement = document.getElementById("appPrivacyPolicy");
    const termsElement = document.getElementById("appTerms");

    if (isValidUrl(appInfo.privacyPolicy)) {
      privacyPolicyElement.innerHTML = `<a href="${appInfo.privacyPolicy}" target="_blank" class="text-blue-600 hover:underline">privacy policy</a>`;
    }

    if (isValidUrl(appInfo.terms)) {
      termsElement.innerHTML = `<a href="${appInfo.terms}" target="_blank" class="text-blue-600 hover:underline">terms of service</a>`;
    }
  }

  function isValidUrl(string) {
    try {
      new URL(string);
      return true;
    } catch (_) {
      return false;
    }
  }

  function populateEmailAccounts(emailAccounts) {
    const container = document.getElementById("emailAccountsList");
    container.innerHTML = "";

    emailAccounts.forEach((emailAccount) => {
      const emailDiv = document.createElement("div");
      emailDiv.className = `p-6 bg-white rounded-lg shadow-md text-center transform transition duration-300 hover:-translate-y-1 hover:shadow-lg ${
        emailAccount.allowed
          ? "cursor-pointer"
          : "opacity-50 cursor-not-allowed"
      }`;

      emailDiv.innerHTML = `
            <p class="text-lg mb-2 font-semibold">${emailAccount.email}</p>
            ${
              emailAccount.authorizedAt
                ? `<p class="text-xs text-gray-500 mt-2">Last logged in: ${timeAgo(
                    emailAccount.authorizedAt
                  )}</p>`
                : ""
            }
            ${
              !emailAccount.allowed
                ? `<p class="text-sm text-red-500 mt-2">${emailAccount.reason}</p>`
                : ""
            }
          `;

      if (emailAccount.allowed) {
        emailDiv.addEventListener("click", () =>
          handleEmailSelection(emailAccount)
        );
      }

      container.appendChild(emailDiv);
    });
  }

  async function handleEmailSelection(emailAccount) {
    currentEmailAccount = emailAccount;
    const clientId = urlSearchParams.get("client_id");

    try {
      const response = await fetch(
        `/api/app/profile-fields?clientId=${clientId}`
      );
      const data = await response.json();

      if (!data.success) {
        throw new Error(data.error || "Failed to fetch profile fields");
      }

      const { profileFields } = data.data;
      const missingFields = profileFields.filter(
        (field) => !emailAccount[field.name]
      );

      if (missingFields.length > 0) {
        showProfileFieldsModal(missingFields);
      } else {
        authorizeEmail(emailAccount.email);
      }
    } catch (error) {
      showError(error.message);
    }
  }

  function showProfileFieldsModal(fields) {
    profileFieldsContainer.innerHTML = "";

    // Check if both first name and last name are present
    const hasFirstName = fields.some((field) => field.name === "firstName");
    const hasLastName = fields.some((field) => field.name === "lastName");

    fields.forEach((field) => {
      // Skip 'fullName' field if both first name and last name are present
      if (field.name === "fullName" && hasFirstName && hasLastName) {
        return;
      }

      const fieldDiv = document.createElement("div");
      fieldDiv.className = "mb-4";
      fieldDiv.innerHTML = `
          <label for="${field.name}" class="block text-sm font-medium text-gray-700">${field.label} *</label>
          <input type="${field.type}" id="${field.name}" name="${field.name}" required
            class="mt-1 block w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm">
        `;
      profileFieldsContainer.appendChild(fieldDiv);
    });

    // Add last name field if it's not already present
    if (hasFirstName && !hasLastName) {
      const lastNameDiv = document.createElement("div");
      lastNameDiv.className = "mb-4";
      lastNameDiv.innerHTML = `
          <label for="lastName" class="block text-sm font-medium text-gray-700">Last Name *</label>
          <input type="text" id="lastName" name="lastName" required
            class="mt-1 block w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm">
        `;
      profileFieldsContainer.appendChild(lastNameDiv);
    }

    profileFieldsModal.classList.remove("hidden");
    profileFieldsModal.classList.add("flex");
  }

  profileFieldsForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    // Check if all fields are filled
    const formData = new FormData(profileFieldsForm);
    let isValid = true;

    for (let [, value] of formData.entries()) {
      if (!value.trim()) {
        isValid = false;
        break;
      }
    }

    if (!isValid) {
      profileFieldsErrorMessage.textContent =
        "All fields are required. Please fill in all the details.";
      profileFieldsErrorMessage.classList.remove("hidden");
      return;
    }

    const updatedFields = Object.fromEntries(formData.entries());

    // Combine firstName and lastName into fullName if both are present
    if (updatedFields.firstName && updatedFields.lastName) {
      updatedFields.fullName = `${updatedFields.firstName} ${updatedFields.lastName}`;
    }

    try {
      const response = await fetch("/api/user/email-account/update-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: currentEmailAccount.email,
          profileFields: updatedFields,
        }),
      });

      const result = await response.json();
      if (result.success) {
        profileFieldsModal.classList.add("hidden");
        profileFieldsModal.classList.remove("flex");
        authorizeEmail(currentEmailAccount.email);
      } else {
        throw new Error(result.error || "Failed to update profile");
      }
    } catch (error) {
      profileFieldsErrorMessage.textContent = error.message;
      profileFieldsErrorMessage.classList.remove("hidden");
    }
  });
  async function authorizeEmail(userSelectedEmailId) {
    const clientId = urlSearchParams.get("client_id");
    const redirectUri = urlSearchParams.get("redirect_uri");
    const state = urlSearchParams.get("state");
    const scope = urlSearchParams.get("scope");
    const codeChallenge = urlSearchParams.get("code_challenge");
    const codeChallengeMethod = urlSearchParams.get("code_challenge_method");
    const nonce = urlSearchParams.get("nonce");

    const payload = {
      response_type: "code",
      client_id: clientId,
      redirect_uri: redirectUri,
      state,
      scope,
      code_challenge: codeChallenge,
      code_challenge_method: codeChallengeMethod,
      nonce,
      userSelectedEmailId,
    };

    try {
      const response = await fetch("/api/oauth2/authorize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const responseData = await response.json();
      if (responseData.success) {
        if (responseData.data.redirectUri) {
          window.location.href = responseData.data.redirectUri;
        } else {
          throw new Error("No redirect URI provided");
        }
      } else {
        throw new Error(responseData.error || "Authorization failed");
      }
    } catch (error) {
      console.error(error);
      showError(error.message);
    }
  }

  logoutBtn.addEventListener("click", handleLogout);

  async function handleLogout() {
    try {
      const response = await fetch("/api/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ logoutType: "current" }),
      });
      const data = await response.json();
      if (data.success) {
        window.location.href = "/";
      } else {
        throw new Error(data.error || "Logout failed");
      }
    } catch (error) {
      console.error(error);
      showError("Logout failed. Please try again.");
    }
  }

  function showError(message) {
    console.error(message); // Log the error for debugging
    errorMessage.textContent =
      message && typeof message === "string"
        ? message
        : "An unexpected error occurred";
    errorMessage.classList.remove("hidden");
  }

  function showLoading(isLoading) {
    loadingIndicator.classList.toggle("hidden", !isLoading);
    continueBtn.disabled = isLoading;
    emailField.disabled = isLoading; // Disable input fields during loading
    otpField.disabled = isLoading;
  }

  function timeAgo(dateString) {
    const date = new Date(dateString);
    const now = new Date();
    const seconds = Math.round((now - date) / 1000);
    const minutes = Math.round(seconds / 60);
    const hours = Math.round(minutes / 60);
    const days = Math.round(hours / 24);

    if (seconds < 60) return "Just now";
    if (minutes < 60) return `${minutes} minutes ago`;
    if (hours < 24) return `${hours} hours ago`;
    if (days < 30) return `${days} days ago`;
    return date.toLocaleDateString();
  }
});
