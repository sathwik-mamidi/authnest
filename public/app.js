const state = {
  archive: null,
};

const elements = {
  positioning: document.querySelector("#archive-positioning"),
  appSelect: document.querySelector("#app-select"),
  emailSelect: document.querySelector("#email-select"),
  authForm: document.querySelector("#auth-form"),
  policyOutput: document.querySelector("#policy-output"),
  demoOutput: document.querySelector("#demo-output"),
  surfaceGrid: document.querySelector("#surface-grid"),
  timeline: document.querySelector("#timeline"),
  endpointTable: document.querySelector("#endpoint-table"),
  techList: document.querySelector("#tech-list"),
  trace: document.querySelector("#demo-trace"),
};

init();

async function init() {
  try {
    state.archive = await loadArchive();
    renderArchive(state.archive);
    elements.authForm.addEventListener("submit", handleAuthorizationDemo);
    elements.appSelect.addEventListener("change", renderSelectedPolicy);
    elements.appSelect.addEventListener("change", resetDemo);
    elements.emailSelect.addEventListener("change", resetDemo);
    renderSelectedPolicy();
  } catch (error) {
    elements.demoOutput.textContent = JSON.stringify(
      {
        status: "error",
        message: "Archive data could not be loaded.",
        detail: error.message,
      },
      null,
      2
    );
  }
}

async function loadArchive() {
  if (window.AUTHNEST_ARCHIVE) {
    return window.AUTHNEST_ARCHIVE;
  }

  const response = await fetch("/api/archive");
  if (!response.ok) {
    throw new Error(`Archive request failed: ${response.status}`);
  }

  return response.json();
}

function renderArchive(archive) {
  elements.positioning.textContent = archive.positioning;
  renderSelectOptions(elements.appSelect, archive.demoApplications, (app) => ({
    value: app.clientId,
    label: app.name,
  }));
  renderSelectOptions(
    elements.emailSelect,
    archive.demoUser.emailAccounts,
    (account) => ({
      value: account.email,
      label: `${account.label} - ${account.email}`,
    })
  );
  renderSurfaces(archive.productSurfaces);
  renderTimeline(archive.pivots);
  renderEndpoints(archive.legacyEndpoints);
  renderTechnicalShape(archive.technicalShape);
}

function renderTechnicalShape(items) {
  if (!elements.techList || !Array.isArray(items)) {
    return;
  }

  elements.techList.textContent = "";

  for (const item of items) {
    const entry = document.createElement("li");
    entry.textContent = item;
    elements.techList.append(entry);
  }
}

// The trace shows which stage of the demo flow passed, failed, or was skipped.
function setTrace(states) {
  if (!elements.trace) {
    return;
  }

  const steps = elements.trace.querySelectorAll(".trace-step");
  steps.forEach((step, index) => {
    step.dataset.state = states[index] || "idle";
  });
}

function resetDemo() {
  setTrace(["idle", "idle", "idle"]);
  elements.demoOutput.textContent = "Waiting for a demo authorization.";
}

function renderSelectOptions(select, items, mapItem) {
  select.textContent = "";

  for (const item of items) {
    const optionData = mapItem(item);
    const option = document.createElement("option");
    option.value = optionData.value;
    option.textContent = optionData.label;
    select.append(option);
  }
}

function renderSurfaces(surfaces) {
  elements.surfaceGrid.textContent = "";

  for (const surface of surfaces) {
    const article = document.createElement("article");
    article.className = "surface-card";

    const title = document.createElement("h3");
    title.textContent = surface.name;

    const detail = document.createElement("p");
    detail.textContent = surface.details;

    article.append(title, detail);
    elements.surfaceGrid.append(article);
  }
}

function renderTimeline(pivots) {
  elements.timeline.textContent = "";

  for (const pivot of pivots) {
    const article = document.createElement("article");
    article.className = "timeline-item";

    const period = document.createElement("span");
    period.className = "period";
    period.textContent = pivot.period;

    const title = document.createElement("h3");
    title.textContent = pivot.title;

    const summary = document.createElement("p");
    summary.textContent = pivot.summary;

    article.append(period, title, summary);
    elements.timeline.append(article);
  }
}

function renderEndpoints(endpoints) {
  elements.endpointTable.textContent = "";

  for (const endpoint of endpoints) {
    const row = document.createElement("tr");
    row.append(
      tableCell(endpoint.method),
      tableCell(endpoint.path, true),
      tableCell(endpoint.purpose)
    );
    elements.endpointTable.append(row);
  }
}

function tableCell(value, code = false) {
  const cell = document.createElement("td");

  if (code) {
    const codeElement = document.createElement("code");
    codeElement.textContent = value;
    cell.append(codeElement);
    return cell;
  }

  cell.textContent = value;
  return cell;
}

function renderSelectedPolicy() {
  const app = selectedApplication();
  if (!app) {
    elements.policyOutput.textContent = "";
    return;
  }

  elements.policyOutput.textContent = app.policy;
}

function handleAuthorizationDemo(event) {
  event.preventDefault();
  const app = selectedApplication();
  const email = elements.emailSelect.value;

  elements.demoOutput.textContent = "Creating demo authorization code...";

  let passed = 0;

  try {
    const authResponse = createDemoAuthorization(app, email);
    passed = 2;
    const tokenResponse = exchangeDemoCode(authResponse.code, authResponse);
    setTrace(["ok", "ok", "ok"]);
    capture("demo_flow_completed");

    elements.demoOutput.textContent = JSON.stringify(
      {
        authorization: authResponse,
        token: tokenResponse,
      },
      null,
      2
    );
  } catch (error) {
    setTrace(
      passed === 0 ? ["denied", "skipped", "skipped"] : ["ok", "ok", "denied"]
    );
    capture("demo_flow_denied");
    elements.demoOutput.textContent = JSON.stringify(
      {
        status: "error",
        message: error.message,
      },
      null,
      2
    );
  }
}

function createDemoAuthorization(app, email) {
  if (!app) {
    throw new Error("Selected app is not available in the demo archive.");
  }

  const emailAccount = state.archive.demoUser.emailAccounts.find(
    (account) => account.email === email
  );

  if (!emailAccount) {
    throw new Error("Selected email is not available in the demo profile.");
  }

  if (!emailAccount.allowedApps.includes(app.id)) {
    throw new Error(
      "This demo email is blocked by the app's access policy. Select another identity."
    );
  }

  const code = `demo_code_${randomId()}`;
  const callback = new URL(app.redirectUris[0]);
  callback.searchParams.set("code", code);
  callback.searchParams.set("state", "archive-demo");

  return {
    code,
    expiresIn: 300,
    redirectUri: callback.toString(),
    selectedIdentity: {
      email: emailAccount.email,
      label: emailAccount.label,
    },
    application: {
      name: app.name,
      policy: app.policy,
    },
  };
}

function exchangeDemoCode(code, authResponse) {
  if (typeof code !== "string" || !code.startsWith("demo_code_")) {
    throw new Error("Demo authorization code is invalid.");
  }

  return {
    token_type: "Bearer",
    expires_in: 3600,
    access_token: `demo_access_${randomId()}`,
    id_token: "demo.id-token.payload",
    refresh_token: `demo_refresh_${randomId()}`,
    scope: "openid email offline_access",
    userinfo: {
      sub: state.archive.demoUser.id,
      email: authResponse.selectedIdentity.email,
      email_verified: true,
      app: authResponse.application.name,
    },
  };
}

function selectedApplication() {
  if (!state.archive) {
    return null;
  }

  return state.archive.demoApplications.find(
    (app) => app.clientId === elements.appSelect.value
  );
}

function randomId() {
  if (window.crypto?.getRandomValues) {
    const bytes = new Uint8Array(6);
    window.crypto.getRandomValues(bytes);
    return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  return Math.random().toString(36).slice(2, 14);
}

function capture(eventName) {
  if (window.posthog && typeof window.posthog.capture === "function") {
    window.posthog.capture(eventName);
  }
}
