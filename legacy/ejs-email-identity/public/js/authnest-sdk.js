class Authnest {
    constructor(config) {
        this.clientId = config.clientId;
        this.clientSecret = config.clientSecret;
        this.redirectUri = config.redirectUri;
        this.scope = config.scope || 'email';
        this.authDomain = config.authDomain || 'http://localhost:3000';
        this.clientType = config.clientType || 'web';
        this.usePKCE = ['ios', 'android'].includes(this.clientType);
    }

    // Generate PKCE code verifier
    async generateCodeVerifier() {
        const array = new Uint8Array(32);
        crypto.getRandomValues(array);
        return base64URLEncode(array);
    }

    // Generate PKCE code challenge
    async generateCodeChallenge(verifier) {
        const encoder = new TextEncoder();
        const data = encoder.encode(verifier);
        const hash = await crypto.subtle.digest('SHA-256', data);
        return base64URLEncode(new Uint8Array(hash));
    }

    // Start OAuth flow
    async login() {
        const state = this._generateState();
        let codeVerifier, codeChallenge;

        if (this.usePKCE) {
            codeVerifier = await this.generateCodeVerifier();
            codeChallenge = await this.generateCodeChallenge(codeVerifier);
            sessionStorage.setItem('code_verifier', codeVerifier);
        }

        const authUrl = new URL(`${this.authDomain}/oauth/authorize`);
        const params = {
            client_id: this.clientId,
            redirect_uri: this.redirectUri,
            response_type: 'code',
            state,
            scope: this.scope,
            client_type: this.clientType
        };

        if (this.usePKCE) {
            params.code_challenge = codeChallenge;
            params.code_challenge_method = 'S256';
        }

        Object.entries(params).forEach(([key, value]) => {
            authUrl.searchParams.append(key, value);
        });

        sessionStorage.setItem('oauth_state', state);
        window.location.href = authUrl.toString();
    }

    // Handle callback
    async handleCallback(callbackUrl) {
        const params = new URLSearchParams(new URL(callbackUrl).search);
        const code = params.get('code');
        const state = params.get('state');
        const savedState = sessionStorage.getItem('oauth_state');

        if (!code) throw new Error('No code received');
        if (state !== savedState) throw new Error('State mismatch');

        const tokenData = {
            grant_type: 'authorization_code',
            code,
            client_id: this.clientId,
            redirect_uri: this.redirectUri
        };

        if (this.usePKCE) {
            const codeVerifier = sessionStorage.getItem('code_verifier');
            if (!codeVerifier) throw new Error('Code verifier not found');
            tokenData.code_verifier = codeVerifier;
        } else {
            tokenData.client_secret = this.clientSecret;
        }

        const response = await fetch(`${this.authDomain}/oauth/token`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(tokenData)
        });

        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.error || 'Token exchange failed');
        }

        // Clean up
        sessionStorage.removeItem('oauth_state');
        sessionStorage.removeItem('code_verifier');

        return response.json();
    }

    // Helper functions
    _generateState() {
        const array = new Uint8Array(16);
        crypto.getRandomValues(array);
        return base64URLEncode(array);
    }
}

// Base64URL encoding helper
function base64URLEncode(buffer) {
    return btoa(String.fromCharCode.apply(null, buffer))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
}