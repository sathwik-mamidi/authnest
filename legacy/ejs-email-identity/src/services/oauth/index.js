const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const redis = require('redis');
const developerService = require('../developer');
const userService = require('../user');

class OAuthService {
    constructor() {
        this.redisClient = redis.createClient({
            url: process.env.REDIS_URL
        });
    }

    async init() {
        await this.redisClient.connect();
        console.log('OAuth service initialized');
    }

    // Validate client and redirect URI
    async validateClient(clientId, redirectUri) {
        const client = await developerService.getClientByClientId(clientId);
        if (!client) return null;

        if (!client.redirectUris.includes(redirectUri)) {
            return null;
        }

        return client;
    }

    // Generate authorization code
    async generateAuthCode(clientId, userId, scope) {
        const code = crypto.randomBytes(32).toString('hex');

        await this.redisClient.set(
            `auth_code:${code}`,
            JSON.stringify({
                clientId,
                userId,
                scope
            }),
            'EX',
            600 // 10 minutes expiry
        );

        return code;
    }

    // Exchange auth code for tokens
    async exchangeCode(code, clientId, clientSecret) {
        const storedData = await this.redisClient.get(`auth_code:${code}`);
        if (!storedData) throw new Error('Invalid code');

        const data = JSON.parse(storedData);
        if (data.clientId !== clientId) {
            throw new Error('Client ID mismatch');
        }

        // Verify client credentials
        const client = await developerService.getClientByClientId(clientId);
        if (!client || client.clientSecret !== clientSecret) {
            throw new Error('Invalid client credentials');
        }

        // Get application details to get the app name
        const app = await developerService.getApplication(client.appId);

        // Delete used code
        await this.redisClient.del(`auth_code:${code}`);

        // Track auth history
        const cleanUserId = data.userId.replace('user:', '');
        console.log('Recording auth history for user:', cleanUserId);
        const authEntry = {
            type: 'oauth',
            clientId,
            clientName: app.name,
            appId: client.appId,
            success: true,
            timestamp: Date.now()
        };
        console.log('Auth entry:', authEntry);
        await userService.addAuthHistory(cleanUserId, authEntry);

        // Add debug logging
        console.log('Client:', client);
        console.log('Application:', app);
        console.log('Auth entry with app name:', authEntry);

        // Generate tokens
        const accessToken = this.generateAccessToken(data.userId, data.scope);
        const refreshToken = await this.generateRefreshToken(data.userId, clientId);

        return {
            access_token: accessToken,
            token_type: 'Bearer',
            expires_in: 3600,
            refresh_token: refreshToken,
            scope: data.scope
        };
    }

    // Generate access token
    generateAccessToken(userId, scope) {
        const cleanUserId = userId.replace('user:', '');
        return jwt.sign(
            {
                sub: cleanUserId,
                scope,
                email: cleanUserId
            },
            process.env.JWT_SECRET,
            { expiresIn: '1h' }
        );
    }

    // Generate refresh token
    async generateRefreshToken(userId, clientId) {
        const token = crypto.randomBytes(32).toString('hex');
        const cleanUserId = userId.replace('user:', '');

        await this.redisClient.set(
            `refresh_token:${token}`,
            JSON.stringify({ userId: cleanUserId, clientId }),
            'EX',
            30 * 24 * 60 * 60 // 30 days
        );

        return token;
    }

    // Verify access token
    verifyAccessToken(token) {
        try {
            return jwt.verify(token, process.env.JWT_SECRET);
        } catch (error) {
            throw new Error('Invalid token');
        }
    }

    // Add PKCE helper methods
    async generateCodeChallenge(verifier) {
        const encoder = new TextEncoder();
        const data = encoder.encode(verifier);
        const hash = await crypto.subtle.digest('SHA-256', data);
        return this.base64URLEncode(new Uint8Array(hash));
    }

    base64URLEncode(buffer) {
        return buffer.toString('base64')
            .replace(/\+/g, '-')
            .replace(/\//g, '_')
            .replace(/=+$/, '');
    }
}

const oauthService = new OAuthService();
module.exports = oauthService;