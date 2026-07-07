document.addEventListener("DOMContentLoaded", function () {
  const mobileMenuButton = document.getElementById("mobile-menu-button");
  const mobileMenu = document.getElementById("mobile-menu");

  mobileMenuButton.addEventListener("click", function () {
    mobileMenu.classList.toggle("hidden");
  });

  // Close mobile menu when clicking outside
  document.addEventListener("click", function (event) {
    if (
      !mobileMenu.contains(event.target) &&
      !mobileMenuButton.contains(event.target)
    ) {
      mobileMenu.classList.add("hidden");
    }
  });

  // Close mobile menu when clicking on a link
  const mobileMenuLinks = mobileMenu.querySelectorAll("a");
  mobileMenuLinks.forEach((link) => {
    link.addEventListener("click", function () {
      mobileMenu.classList.add("hidden");
    });
  });

  // Smooth scroll function
  function smoothScroll(targetId) {
    const targetSection = document.getElementById(targetId);
    if (targetSection) {
      targetSection.scrollIntoView({ behavior: "smooth" });
    }
  }

  // Add smooth scroll to navigation links
  const navLinks = document.querySelectorAll('a[href^="#"]');
  navLinks.forEach((link) => {
    link.addEventListener("click", function (e) {
      e.preventDefault();
      const targetId = this.getAttribute("href").substring(1);
      smoothScroll(targetId);
    });
  });

  const emailLoginModal = document.getElementById("emailLoginModal");
  const openLoginModalBtn = document.getElementById("openLoginModal");
  const openLoginModalMobileBtn = document.getElementById(
    "openLoginModalMobile"
  );
  const openGetStartedModalBtn = document.getElementById("openGetStartedModal");
  const modalTitle = document.getElementById("modalTitle");
  const emailLoginForm = document.getElementById("emailLoginForm");
  const sendOtpBtn = document.getElementById("sendOtpBtn");
  const otpSection = document.getElementById("otpSection");
  const verifyOtpBtn = document.getElementById("verifyOtpBtn");
  const emailLoginError = document.getElementById("emailLoginError");
  const emailInput = document.getElementById("email");
  const otpInput = document.getElementById("otp");
  const resendOtpSection = document.getElementById("resendOtpSection");
  const resendOtpMessage = document.getElementById("resendOtpMessage");
  const resendOtpBtn = document.getElementById("resendOtpBtn");
  const termsCheckbox = document.getElementById("termsCheckbox");

  function resetForm() {
    emailLoginForm.reset();
    otpSection.classList.add("hidden");
    resendOtpSection.classList.add("hidden");
    emailLoginError.classList.add("hidden");
    sendOtpBtn.disabled = false;
    termsCheckbox.checked = true;
    sendOtpBtn.textContent = "Continue";
  }

  function openModal(title) {
    modalTitle.textContent = title;
    emailLoginModal.classList.remove("hidden");
    emailLoginModal.classList.add("flex");
    resetForm();
    // Focus on the email input
    setTimeout(() => {
      emailInput.focus();
    }, 100);
  }

  function closeModal() {
    emailLoginModal.classList.add("hidden");
    emailLoginModal.classList.remove("flex");
    resetForm();
  }

  openLoginModalBtn.addEventListener("click", () =>
    openModal("Login with Email")
  );
  openLoginModalMobileBtn.addEventListener("click", () =>
    openModal("Login with Email")
  );
  openGetStartedModalBtn.addEventListener("click", () =>
    openModal("Get Started with Email")
  );

  emailLoginModal.addEventListener("click", (e) => {
    if (e.target === emailLoginModal) {
      closeModal();
    }
  });

  const validateEmail = (email) => {
    const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!re.test(email)) {
      throw new Error("Please enter a valid email address");
    }
  };

  const startResendOtpTimer = () => {
    let seconds = 30;
    resendOtpMessage.textContent = `Resend OTP available in ${seconds} seconds`;
    resendOtpSection.classList.remove("hidden");
    resendOtpBtn.classList.add("hidden");

    const timer = setInterval(() => {
      seconds--;
      resendOtpMessage.textContent = `Resend OTP available in ${seconds} seconds`;
      if (seconds <= 0) {
        clearInterval(timer);
        resendOtpMessage.classList.add("hidden");
        resendOtpBtn.classList.remove("hidden");
      }
    }, 1000);
  };

  const handleSendOtp = async () => {
    const email = emailInput.value.trim();

    emailLoginError.textContent = "";
    emailLoginError.classList.add("hidden");
    sendOtpBtn.disabled = true;
    sendOtpBtn.textContent = "Sending OTP...";

    try {
      validateEmail(email);

      const response = await fetch("/api/user/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });

      const data = await response.json();

      if (data.success) {
        emailLoginError.textContent =
          "OTP sent successfully. Please check your email.";
        emailLoginError.classList.remove("hidden");
        emailLoginError.classList.remove("text-red-600");
        emailLoginError.classList.add("text-green-600");
        otpSection.classList.remove("hidden");
        otpInput.focus();
        sendOtpBtn.style.display = "none";
        startResendOtpTimer();
      } else {
        throw new Error(data.error || "Failed to send OTP. Please try again.");
      }
    } catch (error) {
      emailLoginError.textContent = error.message;
      emailLoginError.classList.remove("hidden");
      emailLoginError.classList.add("text-red-600");
    } finally {
      sendOtpBtn.disabled = false;
      sendOtpBtn.textContent = "Continue";
    }
  };

  const getRedirectUrl = () => {
    const urlParams = new URLSearchParams(window.location.search);
    return urlParams.get("redirect") || "/";
  };

  const handleVerifyOtp = async () => {
    const email = emailInput.value.trim();
    const otp = otpInput.value.trim();

    emailLoginError.textContent = "";
    emailLoginError.classList.add("hidden");
    verifyOtpBtn.disabled = true;
    verifyOtpBtn.textContent = "Verifying...";

    try {
      validateEmail(email);

      const response = await fetch("/api/user/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, otp }),
      });

      const data = await response.json();

      if (data.success) {
        const redirectUrl = getRedirectUrl();
        window.location.href = redirectUrl; // Redirect to the URL from query param or default to '/'
      } else {
        throw new Error(
          data.error || "OTP verification failed. Please try again."
        );
      }
    } catch (error) {
      emailLoginError.textContent = error.message;
      emailLoginError.classList.remove("hidden");
      emailLoginError.classList.add("text-red-600");
    } finally {
      verifyOtpBtn.disabled = false;
      verifyOtpBtn.textContent = "Verify OTP";
    }
  };

  emailLoginForm.addEventListener("submit", (e) => {
    e.preventDefault();
    handleSendOtp();
  });

  sendOtpBtn.addEventListener("click", handleSendOtp);
  resendOtpBtn.addEventListener("click", handleSendOtp);

  termsCheckbox.addEventListener("change", () => {
    sendOtpBtn.disabled = !termsCheckbox.checked;
  });

  otpInput.addEventListener("input", () => {
    if (otpInput.value.length === 6) {
      handleVerifyOtp();
    }
  });

  verifyOtpBtn.addEventListener("click", handleVerifyOtp);

  // Cookie banner functionality
  const cookieBanner = document.getElementById("cookieBanner");
  const acceptCookiesBtn = document.getElementById("acceptCookies");

  function setCookie(name, value, days) {
    const expires = new Date(Date.now() + days * 864e5).toUTCString();
    document.cookie = name + "=" + encodeURIComponent(value) + "; expires=" + expires + "; path=/";
  }

  function getCookie(name) {
    return document.cookie.split("; ").reduce((r, v) => {
      const parts = v.split("=");
      return parts[0] === name ? decodeURIComponent(parts[1]) : r;
    }, "");
  }

  function showCookieBanner() {
    cookieBanner.classList.remove("hidden");
  }

  function hideCookieBanner() {
    cookieBanner.classList.add("hidden");
  }

  function acceptCookies() {
    setCookie("cookies_accepted", "true", 365);
    hideCookieBanner();
  }

  if (!getCookie("cookies_accepted")) {
    showCookieBanner();
  }

  acceptCookiesBtn.addEventListener("click", acceptCookies);
});
