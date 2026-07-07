const crypto = require("crypto");
const redis = require("redis");
const {
  validateAuthorizedJSOrigins,
  validateAuthorizedRedirectURIs,
} = require("../utils/validation");
const multer = require("multer");
const path = require("path");
const { SCOPES } = require("../constants/scopes");
const { generateId } = require("../utils/id-generator");

// Configure multer for logo uploads
const storage = multer.diskStorage({
  destination: "public/uploads/logos",
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, "logo-" + uniqueSuffix + path.extname(file.originalname));
  },
});

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 1024 * 1024, // 1MB
  },
  fileFilter: function (req, file, cb) {
    const allowedTypes = ["image/jpeg", "image/png", "image/bmp"];
    if (!allowedTypes.includes(file.mimetype)) {
      cb(new Error("Invalid file type"));
    }
    cb(null, true);
  },
});

// Add this helper function at the top of the class
async function extractDomainFromUri(uri) {
  try {
    const url = new URL(uri);
    // Special handling for localhost
    if (url.hostname === 'localhost') {
      return url.port ? `${url.hostname}:${url.port}` : url.hostname;
    }
    return url.hostname;
  } catch (e) {
    // Skip invalid URLs
    return null;
  }
}

class DeveloperService {
  constructor() {
    this.redisClient = redis.createClient({
      url: process.env.REDIS_URL,
    });
  }

  async init() {
    await this.redisClient.connect();
  }

  // Application Management
  async createApplication(developerId, appData, logoFile) {
    // Validate required fields
    if (!appData.name?.trim()) {
      throw new Error("Application name is required");
    }
    if (!appData.contactEmail?.trim()) {
      throw new Error("User support email is required");
    }

    // Validate app name format
    if (!/^[a-zA-Z0-9\s\-]+$/.test(appData.name.trim())) {
      throw new Error(
        "Application name can only contain letters, numbers, spaces, and hyphens"
      );
    }

    // Validate email format
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(appData.contactEmail.trim())) {
      throw new Error("Please enter a valid email address");
    }

    const app = {
      id: generateId("appId"),
      name: appData.name.trim(),
      logo: logoFile ? `/uploads/logos/${logoFile.filename}` : null,
      description: appData.description?.trim() || "",
      homepage: appData.homepage?.trim() || "",
      authorizedDomains: new Set(), // Initialize empty set for authorized domains
      contactEmail: appData.contactEmail.trim(),
      privacyPolicyUrl: appData.privacyPolicyUrl?.trim() || "",
      termsOfServiceUrl: appData.termsOfServiceUrl?.trim() || "",
      scopes: [...SCOPES], // Always include all three scopes
      developerId,
      clients: [],
      createdAt: Date.now().toString(),
      updatedAt: Date.now().toString(),
    };

    // Add initial authorized domain if provided
    if (appData.authorizedDomain?.trim()) {
      app.authorizedDomains.add(appData.authorizedDomain.trim());
    }

    await this.redisClient.set(
      `app:${app.id}`,
      JSON.stringify({
        ...app,
        authorizedDomains: Array.from(app.authorizedDomains), // Convert Set to Array for storage
      })
    );

    return app;
  }

  async updateApplication(appId, developerId, updates) {
    const app = await this.getApplication(appId);
    if (!app || app.developerId !== developerId) {
      throw new Error("Application not found");
    }

    // Validate updates
    if (updates.name) {
      if (!/^[a-zA-Z0-9\s\-]+$/.test(updates.name.trim())) {
        throw new Error(
          "Application name can only contain letters, numbers, spaces, and hyphens"
        );
      }
    }

    if (updates.contactEmail) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(updates.contactEmail.trim())) {
        throw new Error("Please enter a valid email address");
      }
    }

    if (updates.homepage && !/^https?:\/\/.+/.test(updates.homepage.trim())) {
      throw new Error("Invalid homepage URL");
    }

    if (
      updates.privacyPolicyUrl &&
      updates.privacyPolicyUrl.trim() &&
      !/^https?:\/\/.+/.test(updates.privacyPolicyUrl.trim())
    ) {
      throw new Error("Invalid privacy policy URL");
    }

    if (
      updates.termsOfServiceUrl &&
      updates.termsOfServiceUrl.trim() &&
      !/^https?:\/\/.+/.test(updates.termsOfServiceUrl.trim())
    ) {
      throw new Error("Invalid terms of service URL");
    }

    const updatedApp = {
      ...app,
      ...Object.entries(updates).reduce(
        (acc, [key, value]) => ({
          ...acc,
          [key]: value?.trim() || app[key],
        }),
        {}
      ),
      updatedAt: Date.now().toString(),
    };

    await this.redisClient.set(`app:${appId}`, JSON.stringify(updatedApp));
    return updatedApp;
  }

  async deleteApplication(appId, developerId) {
    const app = await this.getApplication(appId);
    if (!app || app.developerId !== developerId) {
      throw new Error("Application not found");
    }

    try {
      // Delete all clients first
      if (app.clients && app.clients.length > 0) {
        await Promise.all(
          app.clients.map(async (client) => {
            // Delete each client's data
            await this.redisClient.del(`client:${client.id}`);
          })
        );
      }

      // Delete the application
      await this.redisClient.del(`app:${appId}`);

      // Delete application logo if exists
      if (app.logo) {
        // You might want to add file system deletion here
        // const fs = require('fs').promises;
        // await fs.unlink(path.join(__dirname, '../../public', app.logo));
      }
    } catch (error) {
      console.error("Error deleting application:", error);
      throw new Error("Failed to delete application and its resources");
    }
  }

  // Client Management
  async createClient(appId, developerId, clientData) {
    const app = await this.getApplication(appId);
    if (!app || app.developerId !== developerId) {
      throw new Error("Application not found");
    }

    // Validate client data
    if (!clientData.name?.trim()) {
      throw new Error("Client name is required");
    }

    if (!["web", "spa", "native", "service"].includes(clientData.type)) {
      throw new Error("Invalid client type");
    }

    // Validate URIs based on client type
    if (clientData.type !== "service") {
      if (!clientData.redirectUris?.length) {
        throw new Error("Redirect URIs are required for this client type");
      }
    }

    if (clientData.type === "spa") {
      if (!clientData.jsOrigins?.length) {
        throw new Error("JavaScript origins are required for SPA clients");
      }
    }

    // Extract domains from redirect URIs
    const domains = new Set(app.authorizedDomains || []);
    for (const uri of (clientData.redirectUris || [])) {
      const domain = await extractDomainFromUri(uri);
      if (domain) {
        domains.add(domain);
      }
    }

    // Update app with new domains
    app.authorizedDomains = Array.from(domains);
    await this.redisClient.set(`app:${appId}`, JSON.stringify(app));

    const client = {
      clientId: generateId("clientId"),
      clientSecret: generateId("clientSecret"),
      name: clientData.name.trim(),
      type: clientData.type,
      jsOrigins: clientData.jsOrigins || [],
      redirectUris: clientData.redirectUris || [],
      appId,
      createdAt: Date.now().toString(),
      updatedAt: Date.now().toString(),
    };

    // Add client to app's client list
    app.clients = [...(app.clients || []), client];
    await this.redisClient.set(`app:${appId}`, JSON.stringify(app));

    // Store client separately using clientId as the key
    await this.redisClient.set(
      `client:${client.clientId}`,
      JSON.stringify(client)
    );

    return client;
  }

  async updateClient(clientId, appId, developerId, updates) {
    const app = await this.getApplication(appId);
    if (!app || app.developerId !== developerId) {
      throw new Error("Application not found");
    }

    const client = app.clients?.find((c) => c.clientId === clientId);
    if (!client) {
      throw new Error("Client not found");
    }

    // Validate updates
    if (!updates.name?.trim()) {
      throw new Error("Client name is required");
    }

    if (!["web", "spa", "native", "service"].includes(updates.type)) {
      throw new Error("Invalid client type");
    }

    // Validate URIs based on client type
    if (updates.type !== "service" && !updates.redirectUris?.length) {
      throw new Error("Redirect URIs are required for this client type");
    }

    if (updates.type === "spa" && !updates.jsOrigins?.length) {
      throw new Error("JavaScript origins are required for SPA clients");
    }

    const updatedClient = {
      ...client,
      name: updates.name.trim(),
      type: updates.type,
      redirectUris: updates.redirectUris || [],
      jsOrigins: updates.type === "spa" ? updates.jsOrigins || [] : [],
      updatedAt: Date.now().toString(),
    };

    // Recalculate authorized domains for the entire app
    const domains = new Set();

    // Get domains from all other clients
    for (const otherClient of app.clients) {
      if (otherClient.clientId !== clientId) {  // Skip the current client
        for (const uri of (otherClient.redirectUris || [])) {
          const domain = await extractDomainFromUri(uri);
          if (domain) {
            domains.add(domain);
          }
        }
      }
    }

    // Add domains from the updated client
    for (const uri of (updates.redirectUris || [])) {
      const domain = await extractDomainFromUri(uri);
      if (domain) {
        domains.add(domain);
      }
    }

    // Update client in app's client list
    app.clients = app.clients.map((c) =>
      c.clientId === clientId ? updatedClient : c
    );

    // Update app with new domains
    app.authorizedDomains = Array.from(domains);
    await this.redisClient.set(`app:${appId}`, JSON.stringify(app));

    // Update client separately
    await this.redisClient.set(
      `client:${clientId}`,
      JSON.stringify(updatedClient)
    );

    return updatedClient;
  }

  async deleteClient(clientId, appId, developerId) {
    const app = await this.getApplication(appId);
    if (!app || app.developerId !== developerId) {
      throw new Error("Application not found");
    }

    // Remove client from app's client list
    app.clients = app.clients?.filter((c) => c.clientId !== clientId) || [];

    // Recalculate authorized domains
    const domains = new Set();
    for (const client of app.clients) {
      for (const uri of (client.redirectUris || [])) {
        const domain = await extractDomainFromUri(uri);
        if (domain) {
          domains.add(domain);
        }
      }
    }

    // Update app with new domains
    app.authorizedDomains = Array.from(domains);
    await this.redisClient.set(`app:${appId}`, JSON.stringify(app));

    // Delete client
    await this.redisClient.del(`client:${clientId}`);
  }

  // Scope Management
  async updateScopes(appId, developerId, scopes) {
    const app = await this.getApplication(appId);
    if (!app || app.developerId !== developerId) {
      throw new Error("Application not found");
    }

    // Ensure mandatory scopes are included
    const mandatoryScopes = ["openid", "email"];
    const updatedScopes = [...new Set([...mandatoryScopes, ...scopes])];

    app.scopes = updatedScopes;
    app.updatedAt = Date.now().toString();

    await this.redisClient.set(`app:${appId}`, JSON.stringify(app));
    return app;
  }

  // Helper methods
  async getApplication(appId) {
    const data = await this.redisClient.get(`app:${appId}`);
    if (!data) return null;
    return JSON.parse(data);
  }

  async getClient(clientId) {
    const data = await this.redisClient.get(`client:${clientId}`);
    if (!data) return null;
    return JSON.parse(data);
  }

  async getDeveloperApplications(developerId) {
    const keys = await this.redisClient.keys("app:*");
    const apps = await Promise.all(
      keys.map(async (key) => {
        const data = await this.redisClient.get(key);
        return data ? JSON.parse(data) : null;
      })
    );
    return apps.filter((app) => app && app.developerId === developerId);
  }

  // Add method to manage authorized domains
  async addAuthorizedDomain(appId, developerId, domain) {
    const app = await this.getApplication(appId);
    if (!app || app.developerId !== developerId) {
      throw new Error("Application not found");
    }

    const domains = new Set(app.authorizedDomains || []);
    domains.add(domain.trim());

    const updatedApp = {
      ...app,
      authorizedDomains: Array.from(domains),
      updatedAt: Date.now().toString(),
    };

    await this.redisClient.set(`app:${appId}`, JSON.stringify(updatedApp));
    return updatedApp;
  }

  async findDeveloperByEmail(email) {
    const keys = await this.redisClient.keys('developer:*');
    const developers = await Promise.all(
      keys.map(async key => {
        const data = await this.redisClient.get(key);
        return data ? JSON.parse(data) : null;
      })
    );
    return developers.find(dev => dev && dev.email === email);
  }

  async createDeveloper(email) {
    const developerId = generateId("developerId");
    const developer = {
      id: developerId,
      email,
      createdAt: Date.now().toString(),
      updatedAt: Date.now().toString()
    };

    await this.redisClient.set(`developer:${developerId}`, JSON.stringify(developer));
    return developer;
  }
}

module.exports = new DeveloperService();
