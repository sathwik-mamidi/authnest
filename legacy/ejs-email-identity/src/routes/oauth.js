const express = require("express");
const router = express.Router();
const oauthService = require("../services/oauth");
const { requireAuth } = require("../middlewares/auth");
const userService = require("../services/user");

// Authorization endpoint
router.get("/authorize", async (req, res) => {
  const { client_id, redirect_uri, scope, response_type, state } = req.query;

  // Validate request
  if (response_type !== "code") {
    return res.status(400).json({ error: "unsupported_response_type" });
  }

  try {
    // Validate client and redirect URI
    const client = await oauthService.validateClient(client_id, redirect_uri);
    if (!client) {
      return res.status(400).json({ error: "invalid_client" });
    }

    // If user is not logged in, redirect to login
    if (!req.session.userId) {
      const returnTo = encodeURIComponent(req.originalUrl);
      return res.redirect(`/?redirect_uri=${returnTo}`);
    }

    // Generate authorization code
    const code = await oauthService.generateAuthCode(
      client_id,
      req.session.userId,
      scope
    );

    // Redirect back to client
    const redirectUrl = new URL(redirect_uri);
    redirectUrl.searchParams.set("code", code);
    if (state) {
      redirectUrl.searchParams.set("state", state);
    }

    res.redirect(redirectUrl.toString());
  } catch (error) {
    console.error("Authorization error:", error);
    res.status(500).json({ error: "server_error" });
  }
});

// Token endpoint
router.post("/token", async (req, res) => {
  const { grant_type, code, client_id, client_secret } = req.body;

  if (grant_type !== "authorization_code") {
    return res.status(400).json({ error: "unsupported_grant_type" });
  }

  try {
    const tokens = await oauthService.exchangeCode(
      code,
      client_id,
      client_secret
    );
    res.json(tokens);
  } catch (error) {
    console.error("Token error:", error);
    res.status(400).json({ error: error.message });
  }
});

// User info endpoint
router.get("/userinfo", async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      return res.status(401).json({ error: "No token provided" });
    }

    const token = authHeader.split(" ")[1];
    const payload = oauthService.verifyAccessToken(token);

    // Get user info
    const user = await userService.getUserById(payload.sub);
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    res.json({
      sub: user.id,
      email: user.email,
      email_verified: true,
      name: user.name || user.email.split("@")[0],
    });
  } catch (error) {
    console.error("User info error:", error);
    res.status(401).json({ error: "Invalid token" });
  }
});

module.exports = router;
