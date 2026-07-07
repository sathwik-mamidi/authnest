document.addEventListener("DOMContentLoaded", () => {
  let emailToDelete = "";

  const addEmailModal = document.getElementById("addEmailModal");
  const openAddEmailModal = document.getElementById("openAddEmailModal");
  const addEmailForm = document.getElementById("addEmailForm");
  const sendOtpBtn = document.getElementById("sendOtpBtn");
  const otpSection = document.getElementById("otpSection");
  const verifyOtpBtn = document.getElementById("verifyOtpBtn");
  const addEmailError = document.getElementById("addEmailError");
  const emailInput = document.getElementById("email");
  const otpInput = document.getElementById("otp");
  const logoutBtn = document.getElementById("logout");
  const resendOtpSection = document.getElementById("resendOtpSection");
  const resendOtpMessage = document.getElementById("resendOtpMessage");
  const resendOtpBtn = document.getElementById("resendOtpBtn");
  const deleteConfirmModal = document.getElementById("deleteConfirmModal");
  const cancelDeleteBtn = document.getElementById("cancelDeleteBtn");
  const confirmDeleteBtn = document.getElementById("confirmDeleteBtn");

  let resendOtpTimer;

  function showDeleteConfirmation(email) {
    emailToDelete = email;
    deleteConfirmModal.classList.remove("hidden");
    deleteConfirmModal.classList.add("flex");
  }

  function hideDeleteConfirmation() {
    deleteConfirmModal.classList.add("hidden");
    deleteConfirmModal.classList.remove("flex");
    emailToDelete = "";
  }

  async function deleteEmail() {
    try {
      const response = await fetch("/api/user/email/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: emailToDelete }),
      });

      const data = await response.json();

      if (data.success) {
        hideDeleteConfirmation();
        getEmailAccounts();
      } else {
        throw new Error(data.error || "Failed to delete email");
      }
    } catch (error) {
      console.error("Error deleting email:", error);
      showError(
        "An error occurred while deleting the email. Please try again."
      );
    }
  }

  async function getEmailAccounts() {
    try {
      const allEmailAccountsResponse = await fetch(
        "/api/user/all-email-accounts"
      );
      const allEmailAccountsData = await allEmailAccountsResponse.json();
      if (!allEmailAccountsData.success) {
        throw new Error(
          allEmailAccountsData.error || "Failed to fetch email accounts"
        );
      }
      const { allEmailAccounts } = allEmailAccountsData.data;
      populateEmailAccounts(allEmailAccounts);
    } catch (error) {
      console.error("Error fetching email accounts:", error);
      showError("Failed to fetch email accounts. Please try again.");
    }
  }

  function populateEmailAccounts(emailAccounts) {
    const container = document.getElementById("emailAccountsList");
    container.innerHTML = "";
    emailAccounts.forEach((emailAccount) => {
      const hasAuthorizedHosts =
        Object.keys(emailAccount.authorizedHosts || {}).length > 0;
      const emailDiv = document.createElement("div");
      emailDiv.className =
        "p-6 bg-white rounded-lg shadow-md transform transition duration-300 hover:-translate-y-1 hover:shadow-lg relative cursor-pointer";
      emailDiv.innerHTML = `
      <div class="flex flex-col items-center">
        <div class="flex items-center justify-center w-full mb-2">
          ${
            emailAccount.primaryEmail === "true"
              ? '<svg class="w-5 h-5 text-yellow-400 mr-2" fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg"><path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z"></path></svg>'
              : '<div class="w-5 mr-2"></div>'
          }
          <p class="text-lg font-semibold">${emailAccount.email}</p>
          ${
            emailAccount.emailVerified === "true"
              ? '<img src="https://cdn-icons-png.flaticon.com/512/6364/6364343.png" class="w-5 h-5 ml-2" alt="Verified">'
              : ""
          }
          ${
            hasAuthorizedHosts
              ? '<svg class="w-4 h-4 ml-2 text-gray-500 transition-transform duration-300 transform arrow-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"></path></svg>'
              : ""
          }
        </div>
        ${
          emailAccount.fullName
            ? `<p class="text-sm text-gray-600 mb-2">${emailAccount.fullName}</p>`
            : ""
        }
      </div>
      <div class="details mt-4 hidden">
        <div class="flex flex-col items-center">
          ${Object.entries(emailAccount.authorizedHosts || {})
            .map(
              ([domain, date]) => `
            <p class="text-sm text-gray-600 mb-1">Logged into <span class="text-green-600 font-medium">${domain}</span> ${timeAgo(
                date
              )}</p>
          `
            )
            .join("")}
        </div>
      </div>
      ${
        emailAccount.primaryEmail !== "true"
          ? `
        <button class="deleteEmailBtn absolute right-2 top-1/2 transform -translate-y-1/2 text-red-600 hover:text-red-800">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path>
          </svg>
        </button>
      `
          : ""
      }
    `;

      const details = emailDiv.querySelector(".details");
      const arrowIcon = emailDiv.querySelector(".arrow-icon");
      emailDiv.addEventListener("click", (e) => {
        if (!e.target.closest(".deleteEmailBtn")) {
          details.classList.toggle("hidden");
          if (arrowIcon) {
            arrowIcon.classList.toggle("rotate-90");
          }
        }
      });

      const deleteBtn = emailDiv.querySelector(".deleteEmailBtn");
      if (deleteBtn) {
        deleteBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          showDeleteConfirmation(emailAccount.email);
        });
      }

      container.appendChild(emailDiv);
    });
  }
  function startResendOtpTimer() {
    let seconds = 30;
    resendOtpSection.classList.remove("hidden");
    resendOtpMessage.textContent = `Resend OTP available in ${seconds} seconds`;
    resendOtpBtn.classList.add("hidden");

    resendOtpTimer = setInterval(() => {
      seconds--;
      resendOtpMessage.textContent = `Resend OTP available in ${seconds} seconds`;
      if (seconds <= 0) {
        clearInterval(resendOtpTimer);
        resendOtpMessage.classList.add("hidden");
        resendOtpBtn.classList.remove("hidden");
      }
    }, 1000);
  }

  const handleSendOtp = async () => {
    const email = emailInput.value.trim();

    addEmailError.textContent = "";
    addEmailError.classList.add("hidden");
    sendOtpBtn.disabled = true;
    sendOtpBtn.textContent = "Sending OTP...";

    try {
      const response = await fetch("/api/user/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });

      const data = await response.json();

      if (data.success) {
        otpSection.classList.remove("hidden");
        sendOtpBtn.classList.add("hidden");
        startResendOtpTimer();
        otpInput.focus();
      } else {
        throw new Error(data.error || "Failed to send OTP");
      }
    } catch (error) {
      addEmailError.textContent = error.message;
      addEmailError.classList.remove("hidden");
    } finally {
      sendOtpBtn.disabled = false;
      sendOtpBtn.textContent = "Send OTP";
    }
  };

  async function handleVerifyOtp() {
    const email = emailInput.value.trim();
    const otp = otpInput.value.trim();

    try {
      const response = await fetch("/api/user/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, otp }),
      });

      const data = await response.json();

      if (data.success) {
        // Immediately close the modal and refresh email accounts
        addEmailModal.classList.add("hidden");
        addEmailModal.classList.remove("flex");
        resetAddEmailForm();
        await getEmailAccounts();
      } else {
        throw new Error(data.error || "Failed to verify OTP");
      }
    } catch (error) {
      addEmailError.textContent = error.message;
      addEmailError.classList.remove("hidden");
    }
  }

  const handleLogout = async () => {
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
      console.error("Error:", error);
      showError("An error occurred during logout. Please try again.");
    }
  };

  function resetAddEmailForm() {
    addEmailForm.reset();
    otpSection.classList.add("hidden");
    resendOtpSection.classList.add("hidden");
    sendOtpBtn.classList.remove("hidden");
    addEmailError.classList.add("hidden");
    clearInterval(resendOtpTimer);
  }

  function showError(message) {
    const errorElement = document.createElement("div");
    errorElement.className =
      "bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded relative mb-4";
    errorElement.role = "alert";
    errorElement.innerHTML = `<span class="block sm:inline">${message}</span>`;
    document.querySelector("main").prepend(errorElement);

    // Remove the error message after 5 seconds
    setTimeout(() => {
      errorElement.remove();
    }, 5000);
  }

  openAddEmailModal.addEventListener("click", () => {
    addEmailModal.classList.remove("hidden");
    addEmailModal.classList.add("flex");
    // Focus on the email input after a short delay
    setTimeout(() => {
      emailInput.focus();
    }, 100);
  });

  addEmailModal.addEventListener("click", (e) => {
    if (e.target === addEmailModal) {
      addEmailModal.classList.add("hidden");
      addEmailModal.classList.remove("flex");
      resetAddEmailForm();
    }
  });

  deleteConfirmModal.addEventListener("click", (e) => {
    // Close the modal if the click is outside the modal content
    if (e.target === deleteConfirmModal) {
      hideDeleteConfirmation();
    }
  });

  addEmailForm.addEventListener("submit", (e) => {
    e.preventDefault();
    handleSendOtp();
  });

  resendOtpBtn.addEventListener("click", handleSendOtp);

  otpInput.addEventListener("input", () => {
    if (otpInput.value.length === 6) {
      handleVerifyOtp();
    }
  });

  logoutBtn.addEventListener("click", handleLogout);

  cancelDeleteBtn.addEventListener("click", hideDeleteConfirmation);
  confirmDeleteBtn.addEventListener("click", deleteEmail);

  getEmailAccounts();
});

function timeAgo(dateString) {
  const date = new Date(dateString);
  const now = new Date();
  const seconds = Math.round((now - date) / 1000);
  const minutes = Math.round(seconds / 60);
  const hours = Math.round(minutes / 60);
  const days = Math.round(hours / 24);
  const months = Math.round(days / 30);
  const years = Math.round(months / 12);

  if (seconds < 60) return "just now";
  if (minutes < 60) return `${minutes} minutes ago`;
  if (hours < 24) return `${hours} hours ago`;
  if (days < 30) return `${days} days ago`;
  if (months < 12) return `${months} months ago`;
  return `${years} years ago`;
}
