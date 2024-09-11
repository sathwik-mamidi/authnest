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

let app = {},
  developerPlan = "free",
  developerEmailId = "",
  appClients = [];
const appId = new URLSearchParams(window.location.search).get("appId");
if (!appId) window.location.href = "/";

// Utility functions for validation
function parseList(value, fieldName, regex) {
  if (!value) return [];
  const items = value.split(",").map((item) => item.trim());
  const invalidItems = items.filter((item) => !regex.test(item));
  if (invalidItems.length > 0) {
    showToast(`Invalid ${fieldName}: ${invalidItems.join(", ")}`, "error");
    return null;
  }
  return items;
}

function parseEmailList(value, fieldName) {
  return parseList(value, fieldName, /^[^\s@]+@[^\s@]+\.[^\s@]+$/);
}

function parseDomainList(value, fieldName) {
  return parseList(value, fieldName, /^([a-z0-9]+(-[a-z0-9]+)*\.)+[a-z]{2,}$/i);
}

// Modal functions
function openModal(modalId, clientId) {
  const modal = document.getElementById(modalId);
  if (modal) {
    modal.classList.remove("hidden");
    modal.classList.add("flex");
    if (clientId) modal.setAttribute("data-client-id", clientId);
    if (modalId === "appClientEditModal") populateAppClientEditModal(clientId);
    else if (modalId === "appClientDeleteModal") setAppClientToDelete(clientId);
  }
}

function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) {
    modal.classList.remove("flex");
    modal.classList.add("hidden");
    const form = modal.querySelector("form");
    if (form) form.reset();
    const errorMessage = modal.querySelector('[id$="ErrorMessage"]');
    if (errorMessage) errorMessage.textContent = "";
  }
}

// Input management
function addInputToContainer(containerId, type, name, value = "") {
  const container = document.getElementById(containerId);
  const inputGroup = document.createElement("div");
  inputGroup.className = "flex items-center space-x-2 mb-2";

  const input = document.createElement("input");
  input.type = type;
  input.name = name;
  input.value = value;
  input.className =
    "w-full p-2 border border-black rounded-md text-gray-800 focus:ring-blue-500 focus:border-blue-500 text-base";

  // Add placeholders
  if (name === "jsOrigin") {
    input.placeholder = "https://example.com";
  } else if (name === "redirectUri") {
    input.placeholder = "https://example.com/callback";
  }

  const removeButton = document.createElement("button");
  removeButton.textContent = "Remove";
  removeButton.type = "button";
  removeButton.className =
    "bg-red-600 text-white py-1 px-2 rounded-md text-xs font-medium hover:bg-red-700 transition-colors focus:outline-none focus:ring-2 focus:ring-red-500";
  removeButton.onclick = () => inputGroup.remove();

  inputGroup.appendChild(input);
  inputGroup.appendChild(removeButton);
  container.appendChild(inputGroup);

  // Focus the newly added input
  input.focus();
}

function getInputValues(containerId) {
  return Array.from(document.querySelectorAll(`${containerId} input`)).map(
    (input) => input.value
  );
}

// Refactor common fetch logic
async function fetchData(url, method = "GET", body = null) {
  const options = {
    method,
    headers: { "Content-Type": "application/json" },
  };
  if (body) options.body = JSON.stringify(body);

  const response = await fetch(url, options);
  const data = await response.json();
  if (!data.success) {
    console.error(`API Error (${url}):`, data);
    throw new Error(data.error || "An unexpected error occurred");
  }
  return data;
}

// Update initialization function
async function initialize() {
  try {
    const [appData, developerData, clientsData] = await Promise.all([
      fetchData(`/api/app?appId=${appId}`),
      fetchData("/api/developer/info"),
      fetchData(`/api/app/clients?appId=${appId}`),
    ]);

    app = appData.data?.app || {};
    developerPlan = appData.data?.developerPlan || "free";
    developerEmailId = developerData.data?.developerEmailId || "";

    appClients = Array.isArray(clientsData.data?.appClients)
      ? clientsData.data.appClients
      : [];

    setupEventListeners();
    updateAppForm(app);
    updateDeveloperInfo(developerData.data);
    populateAppClients(appClients);
  } catch (error) {
    console.error("Error initializing:", error);
    showToast(error.message, "error");
  }
}

// Separate event listener setup
function setupEventListeners() {
  document
    .getElementById("addCustomFieldButton")
    .addEventListener("click", addCustomField);
  document
    .getElementById("saveCustomField")
    .addEventListener("click", saveCustomField);
  document
    .getElementById("cancelCustomField")
    .addEventListener("click", hideCustomFieldForm);
  document
    .getElementById("logoutButton")
    .addEventListener("click", handleLogout);
  document.getElementById("appForm").addEventListener("submit", updateAppInfo);

  [
    "blockAllEmailProviders",
    "blockDisposableEmailProviders",
    "oneEmailPerUser",
  ].forEach((id) => {
    document
      .getElementById(id)
      .addEventListener("change", updateAppConfiguration);
  });

  ["scope_profile", "scope_offline"].forEach((id) => {
    document
      .getElementById(id)
      .addEventListener("change", updateAppConfiguration);
  });

  setupModalCancelButtons();
}

// Update UI functions
function updateDeveloperInfo(data) {
  document.getElementById("developerName").textContent =
    data.developerName || "";
  document.getElementById("developerEmail").textContent =
    data.developerEmailId || "";

  // Update account status dot
  const accountStatusDot = document.getElementById("accountStatusDot");
  if (accountStatusDot) {
    let dotColor;
    switch (data.developerAccountStatus) {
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
}

function updateAppForm(appData) {
  ["name", "homepage", "privacyPolicy", "terms", "contactEmail"].forEach(
    (field) => {
      document.getElementById(
        `app${field.charAt(0).toUpperCase() + field.slice(1)}`
      ).value = appData[field] || "";
    }
  );

  [
    "allowedDomains",
    "blockedDomains",
    "allowedEmails",
    "blockedEmails",
  ].forEach((field) => {
    document.getElementById(field).value = (appData[field] || []).join(", ");
  });

  [
    "blockAllEmailProviders",
    "blockDisposableEmailProviders",
    "oneEmailPerUser",
  ].forEach((field) => {
    document.getElementById(field).checked = appData[field] || false;
  });

  ["openid", "email", "profile", "offline"].forEach((scope) => {
    const checkbox = document.getElementById(`scope_${scope}`);
    if (checkbox) {
      checkbox.checked = (appData.scopes || []).includes(scope);
      if (scope === "openid" || scope === "email") checkbox.disabled = true;
    }
  });

  app.profileFields = appData.profileFields || [];
  renderProfileFields();

  // Ensure profile scope checkbox is updated
  updateProfileScopeCheckbox();

  document.getElementById("appNameToDelete").textContent = appData.name || "";
}

let editingFieldIndex = -1;

function renderProfileFields() {
  const container = document.getElementById("profileFields");
  container.innerHTML = app.profileFields
    .map(
      (field, index) => `
        <div class="flex items-center space-x-2 mb-2">
          <input type="checkbox" id="profile_${field.name}" name="profile_${
        field.name
      }" ${field.checked ? "checked" : ""}>
          <label for="profile_${field.name}">${field.label}</label>
          ${
            field.custom
              ? `
            <button onclick="editCustomField(${index})" class="text-blue-500 hover:text-blue-700">Edit</button>
            <button onclick="deleteCustomField(${index})" class="text-red-500 hover:text-red-700">Delete</button>
          `
              : ""
          }
        </div>
      `
    )
    .join("");

  container.querySelectorAll('input[type="checkbox"]').forEach((checkbox) => {
    checkbox.addEventListener("change", updateProfileFieldConfiguration);
  });

  updateProfileScopeCheckbox();
}

function showCustomFieldForm(isEditing = false) {
  const form = document.getElementById("customFieldForm");
  const addButton = document.getElementById("addCustomFieldButton");
  form.classList.remove("hidden");
  addButton.classList.add("hidden");
  if (!isEditing) {
    document.getElementById("customFieldLabel").value = "";
    document.getElementById("customFieldType").value = "text";
  }
}

function hideCustomFieldForm() {
  const form = document.getElementById("customFieldForm");
  const addButton = document.getElementById("addCustomFieldButton");
  form.classList.add("hidden");
  addButton.classList.remove("hidden");
  editingFieldIndex = -1;
}

function addCustomField() {
  showCustomFieldForm();
}

function updateProfileScopeCheckbox() {
  const profileScopeCheckbox = document.getElementById("scope_profile");
  const isProfileScopeEnabled = app.scopes.includes("profile");
  const isAnyProfileFieldChecked = app.profileFields.some((f) => f.checked);

  profileScopeCheckbox.checked =
    isProfileScopeEnabled || isAnyProfileFieldChecked;
  profileScopeCheckbox.removeEventListener(
    "change",
    updateProfileScopeConfiguration
  );
  profileScopeCheckbox.addEventListener(
    "change",
    updateProfileScopeConfiguration
  );
}

function editCustomField(index) {
  const field = app.profileFields[index];
  document.getElementById("customFieldLabel").value = field.label;
  document.getElementById("customFieldType").value = field.type;
  editingFieldIndex = index;
  showCustomFieldForm(true);
}

function saveCustomField() {
  const label = document.getElementById("customFieldLabel").value.trim();
  const type = document.getElementById("customFieldType").value;

  if (!label) {
    showToast("Field label cannot be empty", "error");
    return;
  }

  const name = label
    .split(/\s+/)
    .map((word, index) => {
      if (index === 0) {
        return word.toLowerCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join("");

  if (editingFieldIndex === -1) {
    // Adding new field
    app.profileFields.push({
      name,
      label,
      type,
      checked: true,
      custom: true,
    });
  } else {
    // Editing existing field
    app.profileFields[editingFieldIndex] = {
      ...app.profileFields[editingFieldIndex],
      name,
      label,
      type,
    };
  }

  updateAppWithNewProfileFields();
  hideCustomFieldForm();
}

function deleteCustomField(index) {
  if (!confirm("Are you sure you want to delete this custom field?")) return;
  app.profileFields.splice(index, 1);
  updateAppWithNewProfileFields();
}

async function updateAppWithNewProfileFields() {
  try {
    const data = await fetchData(`/api/app?appId=${appId}`, "PUT", {
      ...app,
      profileFields: app.profileFields,
    });
    app = data.data.app;
    renderProfileFields();
    showToast(data.message);
  } catch (error) {
    showToast(error.message, "error");
  }
}

function populateAppClients(clients) {
  const container = document.getElementById("appClientsContainer");
  if (clients.length === 0) {
    container.innerHTML =
      '<p class="text-center text-gray-500 text-sm">No clients found for this app.</p>';
    return;
  }

  container.innerHTML = `
        <div class="bg-white shadow-md rounded-lg overflow-hidden border border-gray-200">
          <!-- Mobile view -->
          <div class="md:hidden">
            ${clients
              .map(
                (client) => `
              <div class="p-4 border-b border-gray-200 last:border-b-0">
                <h3 class="font-semibold text-lg mb-2">${client.name}</h3>
                <p class="text-sm text-gray-600 mb-1"><span class="font-medium">Type:</span> ${
                  client.type === "webApplication"
                    ? "Web Application"
                    : client.type
                }</p>
                <p class="text-sm text-gray-600 mb-1"><span class="font-medium">Client ID:</span> ${
                  client.id
                }</p>
                <p class="text-sm text-gray-600 mb-3"><span class="font-medium">Client Secret:</span> ${
                  client.secret || "No secret available"
                }</p>
                <div class="flex space-x-2">
                  <button onclick="openModal('appClientEditModal', '${
                    client.id
                  }')" class="bg-blue-600 hover:bg-blue-700 text-white font-semibold py-1 px-2 rounded text-xs shadow-sm transition duration-150 ease-in-out">Edit</button>
                  <button onclick="openModal('appClientDeleteModal', '${
                    client.id
                  }')" class="bg-red-600 hover:bg-red-700 text-white font-semibold py-1 px-2 rounded text-xs shadow-sm transition duration-150 ease-in-out">Delete</button>
                  <button onclick="downloadClient('${
                    client.id
                  }')" class="bg-green-600 hover:bg-green-700 text-white font-semibold py-1 px-2 rounded text-xs shadow-sm transition duration-150 ease-in-out">Download</button>
                </div>
              </div>
            `
              )
              .join("")}
          </div>
          
          <!-- Desktop view -->
          <div class="hidden md:block overflow-x-auto">
            <table class="w-full border-collapse">
              <thead>
                <tr class="bg-gray-50">
                  <th class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Client Name</th>
                  <th class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Type</th>
                  <th class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Client ID</th>
                  <th class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Client Secret</th>
                  <th class="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody class="bg-white divide-y divide-gray-200">
                ${clients
                  .map(
                    (client) => `
                  <tr>
                    <td class="px-4 py-3 whitespace-nowrap text-sm text-gray-900">${
                      client.name
                    }</td>
                    <td class="px-4 py-3 whitespace-nowrap text-sm text-gray-500">${
                      client.type === "webApplication"
                        ? "Web Application"
                        : client.type
                    }</td>
                    <td class="px-4 py-3 whitespace-nowrap text-sm text-gray-500">${
                      client.id
                    }</td>
                    <td class="px-4 py-3 whitespace-nowrap text-sm text-gray-500">${
                      client.secret || "No secret available"
                    }</td>
                    <td class="px-4 py-3 whitespace-nowrap text-sm font-medium">
                      <div class="flex space-x-2">
                        <button onclick="openModal('appClientEditModal', '${
                          client.id
                        }')" class="bg-blue-600 hover:bg-blue-700 text-white font-semibold py-1 px-2 rounded text-xs shadow-sm transition duration-150 ease-in-out">Edit</button>
                        <button onclick="openModal('appClientDeleteModal', '${
                          client.id
                        }')" class="bg-red-600 hover:bg-red-700 text-white font-semibold py-1 px-2 rounded text-xs shadow-sm transition duration-150 ease-in-out">Delete</button>
                        <button onclick="downloadClient('${
                          client.id
                        }')" class="bg-green-600 hover:bg-green-700 text-white font-semibold py-1 px-2 rounded text-xs shadow-sm transition duration-150 ease-in-out">Download</button>
                      </div>
                    </td>
                  </tr>
                `
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>
      `;
}

// Update other functions to use the new response structure
async function updateAppConfiguration(event) {
  const { id, checked } = event.target;
  const updatedAppData = { ...app };

  if (id.startsWith("scope_")) {
    const scope = id.replace("scope_", "");
    updatedAppData.scopes = checked
      ? [...new Set([...updatedAppData.scopes, scope])]
      : updatedAppData.scopes.filter((s) => s !== scope);
  } else {
    updatedAppData[id] = checked;
  }

  try {
    const data = await fetchData(`/api/app?appId=${appId}`, "PUT", updatedAppData);
    app = data.data.app;
    updateAppForm(app);
    showToast(data.message);
  } catch (error) {
    showToast(error.message, "error");
    event.target.checked = !checked; // Revert the checkbox state if the update failed
  }
}

async function updateProfileFieldConfiguration(event) {
  const checkbox = event.target;
  const fieldName = checkbox.id.replace("profile_", "");
  const isChecked = checkbox.checked;

  try {
    const updatedAppData = { ...app };

    updatedAppData.profileFields = updatedAppData.profileFields.map((field) =>
      field.name === fieldName ? { ...field, checked: isChecked } : field
    );

    if (updatedAppData.profileFields.some((field) => field.checked)) {
      updatedAppData.scopes = Array.from(
        new Set([...updatedAppData.scopes, "profile"])
      );
    } else {
      updatedAppData.scopes = updatedAppData.scopes.filter(
        (scope) => scope !== "profile"
      );
    }

    const data = await fetchData(
      `/api/app?appId=${appId}`,
      "PUT",
      updatedAppData
    );
    app = data.data.app;
    updateAppForm(app);
    showToast(data.message);
  } catch (error) {
    showToast(error.message, "error");
    checkbox.checked = !isChecked; // Revert the checkbox state if the update failed
  }
}

async function updateProfileScopeConfiguration(event) {
  const isChecked = event.target.checked;

  try {
    const updatedAppData = { ...app };

    if (isChecked) {
      updatedAppData.scopes = Array.from(
        new Set([...updatedAppData.scopes, "profile"])
      );
      // If profile scope is enabled, ensure at least one profile field is checked
      if (!updatedAppData.profileFields.some((field) => field.checked)) {
        updatedAppData.profileFields = updatedAppData.profileFields.map(
          (field, index) => (index === 2 ? { ...field, checked: true } : field)
        );
      }
    } else {
      updatedAppData.scopes = updatedAppData.scopes.filter(
        (scope) => scope !== "profile"
      );
      updatedAppData.profileFields = updatedAppData.profileFields.map(
        (field) => ({ ...field, checked: false })
      );
    }

    const data = await fetchData(
      `/api/app?appId=${appId}`,
      "PUT",
      updatedAppData
    );
    app = data.data.app;
    updateAppForm(app);
    showToast(data.message);
  } catch (error) {
    showToast(error.message, "error");
    event.target.checked = !isChecked; // Revert the checkbox state if the update failed
  }
}

async function updateAppInfo(event) {
  event.preventDefault();
  const formData = new FormData(event.target);

  const allowedDomains = parseDomainList(
    formData.get("allowedDomains"),
    "Allowed Domains"
  );
  const blockedDomains = parseDomainList(
    formData.get("blockedDomains"),
    "Blocked Domains"
  );
  const allowedEmails = parseEmailList(
    formData.get("allowedEmails"),
    "Allowed Emails"
  );
  const blockedEmails = parseEmailList(
    formData.get("blockedEmails"),
    "Blocked Emails"
  );

  if (
    allowedDomains === null ||
    blockedDomains === null ||
    allowedEmails === null ||
    blockedEmails === null
  ) {
    return;
  }

  const appData = {
    name: formData.get("name"),
    homepage: formData.get("homepage"),
    privacyPolicy: formData.get("privacyPolicy"),
    terms: formData.get("terms"),
    contactEmail: formData.get("contactEmail"),
    allowedDomains,
    blockedDomains,
    allowedEmails,
    blockedEmails,
    blockAllEmailProviders: document.getElementById("blockAllEmailProviders")
      .checked,
    blockDisposableEmailProviders: document.getElementById(
      "blockDisposableEmailProviders"
    ).checked,
    oneEmailPerUser: document.getElementById("oneEmailPerUser").checked,
    scopes: ["openid", "email", "profile", "offline"].filter(
      (scope) => document.getElementById(`scope_${scope}`).checked
    ),
    profileFields: app.profileFields.map((field) => ({
      ...field,
      checked: document.getElementById(`profile_${field.name}`).checked,
    })),
  };

  try {
    const data = await fetchData(`/api/app?appId=${appId}`, "PUT", appData);
    app = data.data.app;
    updateAppForm(app);
    showToast(data.message);
  } catch (error) {
    showToast(error.message, "error");
  }
}

async function deleteApp() {
  if (
    !confirm(
      `Are you sure you want to delete the app "${app.name}"? This action cannot be undone.`
    )
  ) {
    return;
  }

  try {
    const data = await fetchData(`/api/app?appId=${appId}`, "DELETE");
    showToast(data.message);
    setTimeout(() => {
      window.location.href = "/apps";
    }, 100);
  } catch (error) {
    showToast(error.message, "error");
  } finally {
    closeModal("appDeleteModal");
  }
}

// Update createAppClient function
async function createAppClient() {
  const name = document.getElementById("appClientName").value;
  const type = document.getElementById("appClientType").value;
  const jsOrigins = getInputValues("#appClientJsOriginsContainer");
  const redirectUris = getInputValues("#appClientRedirectUrisContainer");

  try {
    const data = await fetchData(`/api/app/client?appId=${appId}`, "POST", {
      name,
      type,
      jsOrigins,
      redirectUris,
    });
    closeModal("appClientCreateModal");
    showToast(data.message);
    await initialize();
  } catch (error) {
    showToast(error.message, "error");
  }
}

// Update updateAppClient function
async function updateAppClient() {
  const clientId = document
    .getElementById("appClientEditModal")
    .getAttribute("data-client-id");
  const name = document.getElementById("editAppClientName").value;
  const jsOrigins = getInputValues("#editAppClientJsOriginsContainer");
  const redirectUris = getInputValues("#editAppClientRedirectUrisContainer");

  try {
    const data = await fetchData(`/api/app/client?appClientId=${clientId}`, "PUT", {
      name,
      jsOrigins,
      redirectUris,
    });
    closeModal("appClientEditModal");
    showToast(data.message);
    await initialize();
  } catch (error) {
    showToast(error.message, "error");
  }
}

// Update deleteAppClient function
async function deleteAppClient() {
  const clientId = document
    .getElementById("appClientDeleteModal")
    .getAttribute("data-client-id");

  try {
    const data = await fetchData(
      `/api/app/client?appClientId=${clientId}&appId=${appId}`,
      "DELETE"
    );
    closeModal("appClientDeleteModal");
    showToast(data.message);
    await initialize();
  } catch (error) {
    showToast(error.message, "error");
  }
}

// Update handleLogout function
async function handleLogout() {
  try {
    const data = await fetchData("/api/developer/logout", "POST");
    showToast(data.message);
    window.location.href = "/";
  } catch (error) {
    showToast(error.message, "error");
  }
}

// ... Apply similar changes to other functions that interact with the API ...

async function deleteAppClient() {
  const clientId = document
    .getElementById("appClientDeleteModal")
    .getAttribute("data-client-id");

  try {
    const data = await fetchData(
      `/api/app/client?appClientId=${clientId}&appId=${appId}`,
      "DELETE"
    );
    closeModal("appClientDeleteModal");
    showToast(data.message);
    await initialize();
  } catch (error) {
    showToast(error.message, "error");
  }
}

// Refactor modal population
function populateAppClientEditModal(clientId) {
  const client = appClients.find((c) => c.id === clientId);
  if (!client) return;

  document.getElementById("editAppClientName").value = client.name;

  ["jsOrigins", "redirectUris"].forEach((field) => {
    const container = document.getElementById(
      `editAppClient${field.charAt(0).toUpperCase() + field.slice(1)}Container`
    );
    container.innerHTML = "";
    client[field].forEach((value) =>
      addInputToContainer(container.id, "url", field.slice(0, -1), value)
    );
  });
}

document.addEventListener("DOMContentLoaded", initialize);

document.addEventListener("mousedown", (event) => {
  document.querySelectorAll(".modal").forEach((modal) => {
    if (event.target === modal) closeModal(modal.id);
  });
});

async function downloadClient(appClientId) {
  try {
    const client = appClients.find((client) => client.id === appClientId);
    if (!client) throw new Error("Client not found.");

    const clientData = {
      web: {
        client_id: client.id,
        client_secret: client.secret,
        app_id: appId,
        auth_uri: "https://authnest.com/oauth2/authorize",
        token_uri: "https://api.authnest.com/oauth2/token",
        auth_provider_x509_cert_url:
          "https://api.authnest.com/.well-known/jwks.json",
      },
    };

    const blob = new Blob([JSON.stringify(clientData, null, 2)], {
      type: "application/json",
    });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `client-${appClientId}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
    showToast("Client data downloaded successfully.");
  } catch (error) {
    showToast("Failed to download client data.", "error");
  }
}

// Modal population
function populateAppClientEditModal(clientId) {
  const client = appClients.find((c) => c.id === clientId);
  if (!client) return;

  document.getElementById("editAppClientName").value = client.name;

  const jsOriginsContainer = document.getElementById(
    "editAppClientJsOriginsContainer"
  );
  const redirectUrisContainer = document.getElementById(
    "editAppClientRedirectUrisContainer"
  );

  jsOriginsContainer.innerHTML = "";
  redirectUrisContainer.innerHTML = "";

  client.jsOrigins.forEach((origin) =>
    addInputToContainer(
      "editAppClientJsOriginsContainer",
      "url",
      "jsOrigin",
      origin
    )
  );
  client.redirectUris.forEach((uri) =>
    addInputToContainer(
      "editAppClientRedirectUrisContainer",
      "url",
      "redirectUri",
      uri
    )
  );
}

function setAppClientToDelete(clientId) {
  const client = appClients.find((c) => c.id === clientId);
  if (!client) return;

  document.getElementById("appClientNameToDelete").innerText = client.name;
  document
    .getElementById("appClientDeleteModal")
    .setAttribute("data-client-id", clientId);

  setupModalCancelButtons();
}

function setupModalCancelButtons() {
  document.querySelectorAll(".modal .cancelButton").forEach((button) => {
    button.addEventListener("click", function () {
      const modal = this.closest(".modal");
      if (modal) {
        closeModal(modal.id);
      }
    });
  });
}

// Adding new input fields in modals
function addJsOriginToAppClientCreateModal() {
  addInputToContainer("appClientJsOriginsContainer", "url", "jsOrigin", "");
}

function addRedirectUriToAppClientCreateModal() {
  addInputToContainer(
    "appClientRedirectUrisContainer",
    "url",
    "redirectUri",
    ""
  );
}

function addJsOriginToAppClientEditModal() {
  addInputToContainer("editAppClientJsOriginsContainer", "url", "jsOrigin", "");
}

function addRedirectUriToAppClientEditModal() {
  addInputToContainer(
    "editAppClientRedirectUrisContainer",
    "url",
    "redirectUri",
    ""
  );
}

document.addEventListener("DOMContentLoaded", () => {
  initialize();
  document
    .getElementById("logoutButton")
    .addEventListener("click", handleLogout);
  document.getElementById("appForm").addEventListener("submit", updateAppInfo);

  [
    "blockAllEmailProviders",
    "blockDisposableEmailProviders",
    "oneEmailPerUser",
  ].forEach((id) => {
    document
      .getElementById(id)
      .addEventListener("change", updateAppConfiguration);
  });

  ["scope_profile", "scope_offline"].forEach((id) => {
    document
      .getElementById(id)
      .addEventListener("change", updateAppConfiguration);
  });

  setupModalCancelButtons();
});

document.addEventListener("mousedown", function (event) {
  const modals = document.querySelectorAll(".modal");
  modals.forEach((modal) => {
    if (event.target === modal) closeModal(modal.id);
  });
});
