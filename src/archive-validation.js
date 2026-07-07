const REQUIRED_STATUS_KEYS = ["name", "state", "retiredOn", "repositoryMode"];

export function assertArchiveData(archive) {
  assertPlainObject(archive, "archive");
  assertPlainObject(archive.status, "archive.status");

  for (const key of REQUIRED_STATUS_KEYS) {
    assertNonEmptyString(archive.status[key], `archive.status.${key}`);
  }

  assertNonEmptyString(archive.positioning, "archive.positioning");
  assertArray(archive.pivots, "archive.pivots", validatePivot);
  assertArray(
    archive.productSurfaces,
    "archive.productSurfaces",
    validateProductSurface
  );
  assertArray(
    archive.technicalShape,
    "archive.technicalShape",
    (value, path) => assertNonEmptyString(value, path)
  );
  assertArray(
    archive.demoApplications,
    "archive.demoApplications",
    validateDemoApplication
  );

  const demoApplicationIds = new Set(
    archive.demoApplications.map((application) => application.id)
  );
  const demoClientIds = new Set(
    archive.demoApplications.map((application) => application.clientId)
  );
  assertUniqueValues(
    demoApplicationIds,
    archive.demoApplications.length,
    "demo app ids"
  );
  assertUniqueValues(
    demoClientIds,
    archive.demoApplications.length,
    "demo client ids"
  );
  validateDemoUser(archive.demoUser, "archive.demoUser", demoApplicationIds);
  assertArray(
    archive.legacyEndpoints,
    "archive.legacyEndpoints",
    validateLegacyEndpoint
  );
}

function validatePivot(pivot, path) {
  assertPlainObject(pivot, path);
  assertNonEmptyString(pivot.period, `${path}.period`);
  assertNonEmptyString(pivot.title, `${path}.title`);
  assertNonEmptyString(pivot.summary, `${path}.summary`);
}

function validateProductSurface(surface, path) {
  assertPlainObject(surface, path);
  assertNonEmptyString(surface.name, `${path}.name`);
  assertNonEmptyString(surface.details, `${path}.details`);
}

function validateDemoApplication(application, path) {
  assertPlainObject(application, path);
  assertNonEmptyString(application.id, `${path}.id`);
  assertNonEmptyString(application.name, `${path}.name`);
  assertNonEmptyString(application.clientId, `${path}.clientId`);
  assertArray(application.redirectUris, `${path}.redirectUris`, (value, itemPath) => {
    assertNonEmptyString(value, itemPath);
    assertValidHttpsUrl(value, itemPath);
  });
  assertNonEmptyString(application.policy, `${path}.policy`);
}

function validateDemoUser(user, path, demoApplicationIds) {
  assertPlainObject(user, path);
  assertNonEmptyString(user.id, `${path}.id`);
  assertNonEmptyString(user.name, `${path}.name`);
  assertArray(user.emailAccounts, `${path}.emailAccounts`, (account, itemPath) => {
    assertPlainObject(account, itemPath);
    assertNonEmptyString(account.label, `${itemPath}.label`);
    assertEmail(account.email, `${itemPath}.email`);
    assertArray(account.allowedApps, `${itemPath}.allowedApps`, (value, valuePath) => {
      assertNonEmptyString(value, valuePath);

      if (!demoApplicationIds.has(value)) {
        throw new TypeError(`${valuePath} must reference a demo application.`);
      }
    });
  });
}

function validateLegacyEndpoint(endpoint, path) {
  assertPlainObject(endpoint, path);
  assertNonEmptyString(endpoint.method, `${path}.method`);
  assertNonEmptyString(endpoint.path, `${path}.path`);
  assertNonEmptyString(endpoint.purpose, `${path}.purpose`);
}

function assertArray(value, path, validateItem) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new TypeError(`${path} must be a non-empty array.`);
  }

  value.forEach((item, index) => validateItem(item, `${path}[${index}]`));
}

function assertPlainObject(value, path) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(`${path} must be an object.`);
  }
}

function assertUniqueValues(valueSet, expectedCount, label) {
  if (valueSet.size !== expectedCount) {
    throw new TypeError(`Archive data must not contain duplicate ${label}.`);
  }
}

function assertNonEmptyString(value, path) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new TypeError(`${path} must be a non-empty string.`);
  }
}

function assertEmail(value, path) {
  assertNonEmptyString(value, path);

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    throw new TypeError(`${path} must be an email address.`);
  }
}

function assertValidHttpsUrl(value, path) {
  const parsed = new URL(value);

  if (parsed.protocol !== "https:") {
    throw new TypeError(`${path} must use https.`);
  }
}
