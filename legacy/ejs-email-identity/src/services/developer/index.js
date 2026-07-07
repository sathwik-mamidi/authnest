const redis = require("redis");
const { generateId } = require("../../utils/id-generator");

// Create a class for the developer service
class DeveloperService {
    constructor() {
        this.client = null;
        this.client = redis.createClient({
            url: process.env.REDIS_URL,
        });

        this.client.on("error", (err) => console.error("Redis Client Error:", err));
        this.client.on("connect", () => console.log("Redis Client Connected"));
        this.client.on("ready", () => console.log("Redis Client Ready"));

        this.client.connect().catch(console.error);
    }

    async ensureConnection() {
        if (!this.client?.isReady) {
            await this.client.connect();
        }
    }

    async findDeveloperByEmail(email) {
        await this.ensureConnection();

        try {
            const emailKey = `developer_email:${email}`;
            const developerId = await this.client.get(emailKey);

            if (!developerId) {
                return null;
            }

            return this.getDeveloper(developerId);
        } catch (error) {
            console.error("Error finding developer by email:", error);
            throw error;
        }
    }

    async createDeveloper(email) {
        await this.ensureConnection();

        try {
            const developerId = generateId("developerId");
            console.log("Creating developer:", { developerId, email });

            const developerData = {
                id: developerId,
                email: email,
                createdAt: Date.now().toString(),
                updatedAt: Date.now().toString(),
                status: "active",
                apps: "[]",
                verifiedEmail: "true"
            };

            const key = `developer:${developerId}`;
            await this.client.hSet(key, developerData);

            const emailKey = `developer_email:${email}`;
            await this.client.set(emailKey, developerId);

            const storedData = await this.client.hGetAll(key);
            console.log("Stored developer data:", storedData);

            return {
                id: developerId,
                email,
                createdAt: parseInt(developerData.createdAt),
                updatedAt: parseInt(developerData.updatedAt),
                status: developerData.status,
                apps: [],
                verifiedEmail: true
            };
        } catch (error) {
            console.error("Error creating developer:", error);
            throw error;
        }
    }

    async getDeveloper(developerId) {
        await this.ensureConnection();

        try {
            const developer = await this.client.hGetAll(`developer:${developerId}`);
            if (!Object.keys(developer).length) {
                return null;
            }

            return {
                ...developer,
                apps: JSON.parse(developer.apps || "[]"),
                createdAt: parseInt(developer.createdAt),
                updatedAt: parseInt(developer.updatedAt),
                verifiedEmail: developer.verifiedEmail === "true"
            };
        } catch (error) {
            console.error("Error getting developer:", error);
            throw error;
        }
    }

    async updateDeveloper(developerId, updates) {
        const developer = await this.getDeveloper(developerId);
        if (!developer) {
            throw new Error("Developer not found");
        }

        const updateData = {
            ...updates,
            updatedAt: Date.now().toString()
        };

        if (updates.apps) {
            updateData.apps = JSON.stringify(updates.apps);
        }

        await this.client.hSet(`developer:${developerId}`, updateData);

        if (updates.email) {
            await this.client.del(`developer_email:${developer.email}`);
            await this.client.set(`developer_email:${updates.email}`, developerId);
        }

        return this.getDeveloper(developerId);
    }

    async addAppToDeveloper(developerId, appId) {
        const developer = await this.getDeveloper(developerId);
        if (!developer) {
            throw new Error("Developer not found");
        }

        const apps = developer.apps || [];
        apps.push(appId);

        await this.client.hSet(`developer:${developerId}`, {
            apps: JSON.stringify(apps),
            updatedAt: Date.now().toString()
        });

        return this.getDeveloper(developerId);
    }

    async removeAppFromDeveloper(developerId, appId) {
        const developer = await this.getDeveloper(developerId);
        if (!developer) {
            throw new Error("Developer not found");
        }

        const apps = developer.apps.filter(id => id !== appId);

        await this.client.hSet(`developer:${developerId}`, {
            apps: JSON.stringify(apps),
            updatedAt: Date.now().toString()
        });

        return this.getDeveloper(developerId);
    }

    async verifyDeveloperEmail(developerId) {
        const developer = await this.getDeveloper(developerId);
        if (!developer) {
            throw new Error("Developer not found");
        }

        await this.client.hSet(`developer:${developerId}`, {
            verifiedEmail: "true",
            updatedAt: Date.now().toString()
        });

        return this.getDeveloper(developerId);
    }

    async getRedisClient() {
        if (!this.client?.isReady) {
            await this.client.connect();
        }
        return this.client;
    }
}

// Export a singleton instance
module.exports = new DeveloperService();
