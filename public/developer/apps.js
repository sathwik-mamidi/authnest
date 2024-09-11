const state = {
  apps: [],
  developerId: "",
  developerPlan: "free",
  developerEmailId: "",
  developerName: "",
  paddleSubscriptionId: null,
  totalUserLogins: 0,
};

const scopes = ["openid", "email", "profile", "offline"];
const profileFields = [
  { name: "firstName", label: "First Name", type: "text" },
  { name: "lastName", label: "Last Name", type: "text" },
  { name: "fullName", label: "Full Name", type: "text" },
  { name: "jobTitle", label: "Job Title", type: "text" },
  { name: "companyName", label: "Company Name", type: "text" },
  { name: "companyWebsite", label: "Company Website", type: "url" },
  { name: "phoneNumber", label: "Phone Number", type: "tel" },
];

document.addEventListener("DOMContentLoaded", initialize);

async function initialize() {
  try {
    await Promise.all([fetchApps(), fetchDeveloperInfo()]);
    setupEventListeners();
    renderScopesAndProfileFields();
    updateCreateAppButtonState();
  } catch (error) {
    console.error("Initialization error:", error);
  }
}

function setupEventListeners() {
  const listeners = {
    createAppButton: () => toggleModal("createAppModal", true),
    logoutButton: handleLogout,
    subscriptionButton: openCheckoutWithDeveloperEmail,
    cancelSubscriptionButton: cancelSubscription,
  };

  Object.entries(listeners).forEach(([id, listener]) => {
    document.getElementById(id).addEventListener("click", listener);
  });

  document
    .getElementById("createAppForm")
    .addEventListener("submit", handleCreateApp);
}

async function fetchData(url, options = {}) {
  try {
    const response = await fetch(url, options);
    const data = await response.json();
    if (!data.success) {
      throw new Error(data.error || "An unknown error occurred");
    }
    return data;
  } catch (error) {
    console.error("Fetch error:", error);
    showToast(error.message, "error");
    throw error;
  }
}

async function fetchApps() {
  try {
    const data = await fetchData("/api/apps");
    state.apps = data.data.apps;
    renderAppsTable();
  } catch (error) {
    console.error("Error fetching apps:", error);
  }
}

function renderAppsTable() {
  const tbody = document.getElementById("appsTableBody");
  tbody.innerHTML = state.apps
    .map(
      (app) => `
        <tr class="hover:bg-gray-100 cursor-pointer transition duration-150 ease-in-out" onclick="window.location.href='/app?appId=${
          app.id
        }'">
          <td class="px-4 py-4 whitespace-nowrap">
            <div class="text-sm font-medium text-gray-800">${app.name}</div>
            <div class="text-xs text-gray-600 sm:hidden">ID: ${app.id}</div>
            <div class="text-xs text-gray-600 sm:hidden md:hidden">Created: ${new Date(
              app.createdAt
            ).toLocaleDateString()}</div>
            <div class="text-xs text-gray-600 sm:hidden">Logins: ${
              app.userLogins || 0
            }</div>
          </td>
          <td class="px-4 py-4 whitespace-nowrap text-sm text-gray-600 hidden sm:table-cell">${
            app.id
          }</td>
          <td class="px-4 py-4 whitespace-nowrap text-sm text-gray-600 hidden md:table-cell">${new Date(
            app.createdAt
          ).toLocaleDateString()}</td>
          <td class="px-4 py-4 whitespace-nowrap text-sm text-gray-600 hidden sm:table-cell">${
            app.userLogins || 0
          }</td>
        </tr>
      `
    )
    .join("");
}

async function fetchDeveloperInfo() {
  try {
    const data = await fetchData("/api/developer/info");
    Object.assign(state, data.data);
    updateDeveloperInfo();
    updateSubscriptionUI();
  } catch (error) {
    console.error("Error fetching developer info:", error);
  }
}

function updateDeveloperInfo() {
  const elements = {
    developerName: state.developerName,
    developerEmail: state.developerEmailId,
  };

  Object.entries(elements).forEach(([id, value]) => {
    const element = document.getElementById(id);
    if (element) {
      element.textContent = value;
    } else {
      console.warn(`Element with id '${id}' not found in the DOM`);
    }
  });

  // Update total login count with colored parts
  const totalLoginElement = document.getElementById("totalLoginCount");
  if (totalLoginElement) {
    totalLoginElement.innerHTML = formatTotalLogins(state.totalUserLogins);
  }

  // Update account status dot
  const accountStatusDot = document.getElementById("accountStatusDot");
  if (accountStatusDot) {
    let dotColor;
    switch (state.developerAccountStatus) {
      case "active":
        dotColor = "bg-green-500";
        break;
      case "paused":
        dotColor = "bg-orange-500";
        break;
      case "blocked":
        dotColor = "bg-red-500";
        break;
      default:
        dotColor = "bg-gray-500";
    }
    accountStatusDot.className = `w-2 h-2 rounded-full mr-2 ${dotColor}`;
  }

  updateCreateAppButtonState();
}

function formatTotalLogins(totalLogins) {
  const maxLogins = 1000;
  const percentage = Math.min((totalLogins / maxLogins) * 100, 100).toFixed(1);
  return `<span class="text-blue-600">${totalLogins.toLocaleString()}</span>/<span class="text-gray-600">1000</span> (${percentage}%)`;
}

function updateCreateAppButtonState() {
  const createAppButton = document.getElementById("createAppButton");
  if (createAppButton) {
    const isProPlan = state.developerPlan === "pro";
    const isUnderAppLimit = (state.totalUserLogins || 0) <= 1000;

    createAppButton.disabled = !(isProPlan || isUnderAppLimit);
    createAppButton.title = createAppButton.disabled
      ? "Upgrade to Pro or reduce login count to create more apps"
      : "Create a new app";
  }
}

function updateSubscriptionUI() {
  const subBtn = document.getElementById("subscriptionButton");
  const cancelBtn = document.getElementById("cancelSubscriptionButton");
  const upgradeBanner = document.getElementById("upgradeBanner");
  const planType = document.getElementById("planType");
  const planEndInfo = document.getElementById("planEndInfo");

  const needsUpgrade =
    state.totalUserLogins > 1000 && state.developerPlan === "free";
  const isProPlan = state.developerPlan === "pro";
  const hasCancellation =
    state.scheduledChange && state.scheduledChange.action === "cancel";
  const isCanceled = state.subscriptionStatus === "canceled";

  if (subBtn) {
    const showSubBtn =
      (!isProPlan && !hasCancellation) ||
      (isProPlan && isCanceled && !hasCancellation);
    subBtn.classList.toggle("hidden", !showSubBtn);
    if (showSubBtn) {
      subBtn.textContent = needsUpgrade ? "Upgrade to Pro" : "Subscribe to Pro";
    }
  }

  if (upgradeBanner) {
    upgradeBanner.classList.toggle(
      "hidden",
      !needsUpgrade || isProPlan || hasCancellation
    );
  }

  if (cancelBtn) {
    cancelBtn.classList.toggle(
      "hidden",
      !isProPlan || hasCancellation || isCanceled
    );
  }

  // Update plan type
  planType.innerHTML = `Plan: <span class="font-semibold text-blue-600">${
    state.developerPlan.charAt(0).toUpperCase() + state.developerPlan.slice(1)
  }</span>`;

  // Update plan end info
  if (hasCancellation) {
    const daysLeft = Math.ceil(
      (new Date(state.scheduledChange.effectiveAt) - new Date()) /
        (1000 * 60 * 60 * 24)
    );
    planEndInfo.textContent = `Pro plan ends in ${daysLeft} day${
      daysLeft !== 1 ? "s" : ""
    }`;
    planEndInfo.classList.remove("hidden");
  } else if (isCanceled && isProPlan) {
    planEndInfo.textContent =
      "Pro plan has ended. Resubscribe to continue Pro benefits.";
    planEndInfo.classList.remove("hidden");
  } else {
    planEndInfo.classList.add("hidden");
  }
}

let customFieldCount = 0;

function renderScopesAndProfileFields() {
  document.getElementById("scopesContent").innerHTML = scopes
    .map(
      (scope) => `
        <div class="mb-2">
          <input type="checkbox" name="scopes" value="${scope}" id="scope_${scope}" 
                ${["openid", "email"].includes(scope) ? "checked disabled" : ""}
                ${scope === "profile" ? "data-profile-scope" : ""} class="mr-2">
          <label for="scope_${scope}" class="scope-label">${scope}</label>
        </div>
      `
    )
    .join("");

  document.getElementById("profileFieldsContent").innerHTML = profileFields
    .map(
      (field) => `
        <div class="mb-2">
          <input type="checkbox" name="profileFields" value="${field.name}" id="profile_${field.name}" data-profile-field class="mr-2">
          <label for="profile_${field.name}" class="profile-field-label">${field.label}</label>
        </div>
      `
    )
    .join("");

  document
    .getElementById("addCustomFieldButton")
    .addEventListener("click", addCustomField);

  document.querySelectorAll("[data-profile-field]").forEach((checkbox) => {
    checkbox.addEventListener("change", updateProfileScope);
  });

  setupProfileScopeListener();
}

function setupProfileScopeListener() {
  const profileScopeCheckbox = document.querySelector("[data-profile-scope]");
  const profileFields = document.querySelectorAll("[data-profile-field]");

  profileScopeCheckbox.addEventListener("change", (event) => {
    if (event.target.checked) {
      // If profile scope is checked, ensure at least the third profile field is checked
      if (!Array.from(profileFields).some((field) => field.checked)) {
        profileFields[2].checked = true;
      }
    } else {
      // If profile scope is unchecked, uncheck all profile fields
      profileFields.forEach((field) => (field.checked = false));
    }
    updateProfileScope();
  });
}

function addCustomField() {
  customFieldCount++;
  const customFieldId = `customField_${customFieldCount}`;
  const customFieldHtml = `
        <div class="mb-2" id="${customFieldId}">
          <input type="text" placeholder="Field Label" class="custom-field-label mr-1 p-1 text-xs bg-white text-gray-800 border border-gray-300 rounded" style="width: 30%;">
          <select class="custom-field-type mr-1 p-1 text-xs bg-white text-gray-800 border border-gray-300 rounded" style="width: 20%;">
            <option value="text">Text</option>
          </select>
          <button type="button" class="remove-custom-field text-red-600 text-xs hover:text-red-800">Remove</button>
        </div>
      `;

  const customFieldsContainer = document.getElementById("profileFieldsContent");
  customFieldsContainer.insertAdjacentHTML("beforeend", customFieldHtml);

  document
    .querySelector(`#${customFieldId} .remove-custom-field`)
    .addEventListener("click", () => {
      document.getElementById(customFieldId).remove();
      updateProfileScope();
    });

  document
    .querySelector(`#${customFieldId} .custom-field-label`)
    .addEventListener("input", updateProfileScope);
}

function updateProfileScope() {
  const profileScope = document.querySelector("[data-profile-scope]");
  const profileFields = document.querySelectorAll("[data-profile-field]");
  const anyProfileFieldChecked = Array.from(profileFields).some(
    (cb) => cb.checked
  );
  const anyCustomFieldFilled = Array.from(
    document.querySelectorAll(".custom-field-label")
  ).some((input) => input.value.trim() !== "");

  profileScope.checked = anyProfileFieldChecked || anyCustomFieldFilled;

  // If profile scope is checked but no fields are selected, check the third field
  if (
    profileScope.checked &&
    !anyProfileFieldChecked &&
    !anyCustomFieldFilled
  ) {
    profileFields[2].checked = true;
  }
}

async function handleCreateApp(event) {
  event.preventDefault();
  const formData = new FormData(event.target);
  const checkedProfileFields = formData.getAll("profileFields");

  // Gather custom fields
  const customFields = Array.from(
    document.querySelectorAll(".custom-field-label")
  )
    .map((labelInput) => {
      const typeSelect = labelInput.nextElementSibling;
      const label = labelInput.value.trim();
      const name = label
        .split(/\s+/)
        .map((word, index) => {
          if (index === 0) {
            return word.toLowerCase();
          }
          return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
        })
        .join("");
      return {
        name,
        label,
        type: typeSelect.value,
        checked: true,
        custom: true,
      };
    })
    .filter((field) => field.label !== "");

  const app = {
    name: formData.get("name"),
    contactEmail: formData.get("contactEmail"),
    homepage: formData.get("homepage"),
    privacyPolicy: formData.get("privacyPolicy"),
    terms: formData.get("terms"),
    allowedDomains: formData
      .get("allowedDomains")
      .split(",")
      .map((d) => d.trim())
      .filter(Boolean),
    blockedDomains: formData
      .get("blockedDomains")
      .split(",")
      .map((d) => d.trim())
      .filter(Boolean),
    allowedEmails: formData
      .get("allowedEmails")
      .split(",")
      .map((e) => e.trim())
      .filter(Boolean),
    blockedEmails: formData
      .get("blockedEmails")
      .split(",")
      .map((e) => e.trim())
      .filter(Boolean),
    blockAllEmailProviders: formData.get("blockAllEmailProviders") === "on",
    blockDisposableEmailProviders:
      formData.get("blockDisposableEmailProviders") === "on",
    oneEmailPerUser: formData.get("oneEmailPerUser") === "on",
    scopes: [
      ...new Set([
        ...formData.getAll("scopes"),
        ...(checkedProfileFields.length || customFields.length
          ? ["profile"]
          : []),
      ]),
    ],
    profileFields: [
      ...profileFields.map((field) => ({
        ...field,
        checked: checkedProfileFields.includes(field.name),
      })),
      ...customFields,
    ],
  };

  try {
    const data = await fetchData("/api/app", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(app),
    });
    toggleModal("createAppModal", false);
    await fetchApps();
    window.location.href = `/app?appId=${data.data.appId}`;
  } catch (error) {
    console.error("Error creating app:", error);
  }
}

async function handleLogout(logoutType = "current") {
  try {
    const data = await fetchData(
      `/api/developer/logout?logoutType=${logoutType}`,
      {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
      }
    );
    showToast(data.message, "success");
    window.location.href = "/";
  } catch (error) {
    console.error("Logout error:", error);
  }
}

function toggleModal(modalId, show) {
  const modal = document.getElementById(modalId);
  modal.classList.toggle("hidden", !show);

  if (show) {
    document.addEventListener("mousedown", closeModalOnClickOutside);
  } else {
    document.removeEventListener("mousedown", closeModalOnClickOutside);
    document.getElementById("createAppForm").reset();
  }
}

function closeModalOnClickOutside(event) {
  const modal = document.getElementById("createAppModal");
  const modalContent = modal.querySelector("div");
  if (modal.contains(event.target) && !modalContent.contains(event.target)) {
    toggleModal("createAppModal", false);
  }
}

function openCheckoutWithDeveloperEmail() {
  Paddle.Checkout.open({
    items: [{ priceId: "pri_01ht4pd4q2hxnyaw7zdf2bgr45", quantity: 1 }],
    customData: {
      developerId: state.developerId,
    },
    customer: state.developerEmailId
      ? { email: state.developerEmailId }
      : undefined,
  });
}

async function cancelSubscription() {
  if (
    !confirm(
      "Are you sure you want to cancel your subscription? If your total logins exceed the free plan limit, your logins will be paused until you upgrade again or reduce your usage."
    )
  )
    return;

  if (!state.paddleSubscriptionId) {
    showToast("No active subscription found.", "error");
    return;
  }

  try {
    const data = await fetchData("/api/subscription/cancel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subscriptionId: state.paddleSubscriptionId,
        effectiveFrom: "next_billing_period",
      }),
    });
    showToast(data.message, "success");
    setTimeout(() => location.reload(), 3000);
  } catch (error) {
    console.error("Error cancelling subscription:", error);
  }
}

let toastElement = null;
let toastTimeout = null;

function showToast(message, type = "success") {
  if (toastElement) {
    document.body.removeChild(toastElement);
    clearTimeout(toastTimeout);
  }

  let toastClass;
  if (type === "success") {
    toastClass = "bg-green-100 text-green-800 border-green-200";
  } else if (type === "error") {
    toastClass = "bg-red-100 text-red-800 border-red-200";
  } else {
    toastClass = "bg-yellow-100 text-yellow-800 border-yellow-200";
  }

  toastElement = document.createElement("div");
  toastElement.className =
    "fixed top-4 left-1/2 transform -translate-x-1/2 max-w-md w-full z-50";
  toastElement.innerHTML = `
        <div class="py-3 px-4 rounded-lg shadow-lg flex items-center justify-between ${toastClass} border">
          <div class="flex items-center">
            <svg class="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
              ${
                type === "success"
                  ? '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path>'
                  : '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path>'
              }
            </svg>
            <p class="text-sm font-medium">${message}</p>
          </div>
          <button onclick="closeToast()" class="ml-4 text-gray-400 hover:text-gray-600 focus:outline-none focus:text-gray-600">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path>
            </svg>
          </button>
        </div>
      `;

  document.body.appendChild(toastElement);
  toastTimeout = setTimeout(closeToast, 3000);
}

function closeToast() {
  if (toastElement) {
    document.body.removeChild(toastElement);
    toastElement = null;
  }
  if (toastTimeout) {
    clearTimeout(toastTimeout);
    toastTimeout = null;
  }
}
