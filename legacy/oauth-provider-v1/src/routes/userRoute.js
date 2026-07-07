"use strict";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
import { body, query, validationResult } from "express-validator";
import { client } from "../../index.js";
import { customAlphabet } from "nanoid";
import "dotenv/config";
import { Resend } from "resend";
import crypto from "crypto";
import rateLimit from "express-rate-limit";
import winston from "winston";

const logger = winston.createLogger({
  level: "info",
  format: winston.format.json(),
  defaultMeta: { service: "user-service" },
  transports: [
    new winston.transports.File({ filename: "error.log", level: "error" }),
    new winston.transports.File({ filename: "combined.log" }),
  ],
});

const otpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // limit each IP to 5 OTP requests per windowMs
  message: "Too many requests from this IP, please try again later",
  keyGenerator: (req) => {
    // Use Cloudflare's CF-Connecting-IP header if available
    return req.headers["cf-connecting-ip"] || req.realIP;
  },
  handler: (req, res) => {
    res.status(429).json({
      success: false,
      error: "Too many OTP requests, please try again later.",
      data: {
        retryAfter: Math.ceil(otpLimiter.windowMs / 1000 / 60), // minutes
      },
    });
  },
});

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  message: "Too many requests from this IP, please try again later",
  keyGenerator: (req) => {
    // Use Cloudflare's CF-Connecting-IP header if available
    return req.headers["cf-connecting-ip"] || req.realIP;
  },
  handler: (req, res) => {
    res.status(429).json({
      success: false,
      error: "Too many requests, please try again later.",
      data: {
        retryAfter: Math.ceil(apiLimiter.windowMs / 1000 / 60), // minutes
      },
    });
  },
});

const isProd = process.env.NODE_ENV === "production";

const RESEND_API_KEY = isProd
  ? process.env.RESEND_API_KEY_PROD
  : process.env.RESEND_API_KEY_DEV;

const resend = new Resend(RESEND_API_KEY);

const router = express.Router();
router.use(express.json());
router.use("/api/", apiLimiter);
router.use("/api/", (req, res, next) => {
  if (req.path === "/user/otp/send" || req.path === "/user/otp/verify") {
    return next();
  }
  userAuthMiddleware(req, res, next);
});

router.get("/favicon.ico", (req, res) => {
  sendFile(res, "images/authnest-logo.png");
});

router.get("/policies/terms-of-service", (req, res) => {
  sendFile(res, "/policies/terms-of-service.html");
});

router.get("/policies/privacy-policy", (req, res) => {
  sendFile(res, "/policies/privacy-policy.html");
});

router.get("/policies/cookie-policy", (req, res) => {
  sendFile(res, "/policies/cookie-policy.html");
});

router.get("/", (req, res) => {
  if (req.cookies.userSessionId) {
    res.redirect("/home");
  } else {
    sendFile(res, "user-landing-page.html");
  }
});

router.get("/home", (req, res) => {
  if (req.cookies.userSessionId) {
    sendFile(res, "home.html");
  } else {
    res.redirect("/");
  }
});

router.get("/settings", (req, res) => {
  if (req.cookies.userSessionId) {
    sendFile(res, "settings.html");
  } else {
    res.redirect("/");
  }
});

router.get("/oauth2/authorize", (req, res) => {
  if (req.cookies.userSessionId) {
    sendFile(res, "/oauth2/authorize.html");
  } else {
    const originalUrl = encodeURIComponent(req.originalUrl);
    res.redirect(`/?redirect=${originalUrl}`);
  }
});

// Handle authorization request
router.post(
  "/api/oauth2/authorize",
  [
    body("response_type")
      .equals("code")
      .withMessage("response_type must be 'code'"),
    body("client_id").notEmpty().withMessage("client_id is required"),
    body("redirect_uri")
      .custom(isValidLink)
      .withMessage("Invalid redirect_uri"),
    body("state").optional(),
    body("scope").optional(),
    body("code_challenge").optional(),
    body("code_challenge_method").optional(),
    body("nonce").optional(),
    body("userSelectedEmailId")
      .notEmpty()
      .withMessage("userSelectedEmailId is required"),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        error: errors.array()[0].msg,
      });
    }
    const {
      response_type: responseType,
      client_id: clientId,
      redirect_uri: redirectUri,
      state,
      scope,
      code_challenge: codeChallenge,
      code_challenge_method: codeChallengeMethod,
      nonce,
      userSelectedEmailId,
    } = req.body;

    try {
      const appClientKey = `app:client:${clientId}`;
      const [appClientExists, appClientRedirectUrisString, developerId] =
        await client
          .multi()
          .exists(appClientKey)
          .hGet(appClientKey, "redirectUris")
          .hGet(appClientKey, "developerId")
          .exec();

      if (!appClientExists) {
        return res.status(400).json({
          success: false,
          error: "Invalid client_id.",
        });
      }
      const appClientRedirectUris =
        JSON.parse(appClientRedirectUrisString) || [];
      if (!appClientRedirectUris.includes(redirectUri)) {
        return res.status(400).json({
          success: false,
          error: "Provided redirect_uri is not registered with this app.",
        });
      }

      // Fetch developer account status to check if it's active
      const developerAccountStatus = await client.hGet(
        `developer:profile:${developerId}`,
        "accountStatus"
      );
      if (developerAccountStatus !== "active") {
        return res.status(403).json({
          success: false,
          error:
            "Developer account is not active. Social login is not allowed.",
        });
      }

      const userId = await client.hGet(
        "user:email:userId",
        userSelectedEmailId
      );

      if (!userId) {
        return res.status(400).json({
          success: false,
          error: "Invalid userSelectedEmailId.",
        });
      }

      const authRequestPayload = {
        responseType,
        clientId,
        redirectUri,
        scope,
        state,
        codeChallenge,
        codeChallengeMethod,
        nonce,
        userId,
        userSelectedEmailId,
      };

      const code = generateId("code");
      await client.hSet(
        "api:code:authRequestPayload",
        code,
        JSON.stringify(authRequestPayload)
      );

      const redirectUrl = new URL(redirectUri);
      redirectUrl.searchParams.set("code", code);
      if (state) {
        redirectUrl.searchParams.set("state", state);
      }

      res.json({
        success: true,
        message: "Authorization successful",
        data: {
          redirectUri: redirectUrl.toString(),
        },
      });
    } catch (error) {
      logger.error("Error in /api/oauth2/authorize:", error);
      res.status(500).json({
        success: false,
        error: "An error occurred while processing your request.",
      });
    }
  }
);

router.get(
  "/api/app/info",
  [query("clientId").isString().withMessage("Invalid clientId")],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        error: errors.array()[0].msg,
      });
    }

    const { clientId } = req.query;

    try {
      const appId = await client.hGet(`app:client:${clientId}`, "appId");

      if (!appId) {
        return res.status(404).json({
          success: false,
          error: "App not found.",
        });
      }

      const appFields = [
        "name",
        "contactEmail",
        "homepage",
        "privacyPolicy",
        "terms",
        "allowedDomains",
        "blockedDomains",
        "allowedEmails",
        "blockedEmails",
        "blockAllEmailProviders",
        "blockDisposableEmailProviders",
        "oneEmailPerUser",
        "profileFields",
        "scopes",
      ];

      const appValues = await client.hmGet(`app:${appId}`, appFields);

      const appInfo = appFields.reduce((acc, key, index) => {
        if (appValues[index]) {
          if (
            [
              "allowedDomains",
              "blockedDomains",
              "allowedEmails",
              "blockedEmails",
              "profileFields",
              "scopes",
            ].includes(key)
          ) {
            acc[key] = JSON.parse(appValues[index]);
          } else if (
            [
              "blockAllEmailProviders",
              "blockDisposableEmailProviders",
              "oneEmailPerUser",
            ].includes(key)
          ) {
            acc[key] = appValues[index] === "true";
          } else {
            acc[key] = appValues[index];
          }
        }
        return acc;
      }, {});

      res.json({
        success: true,
        message: "App info retrieved successfully",
        data: { appInfo },
      });
    } catch (error) {
      logger.error("Error in /api/app/info:", error);
      res.status(500).json({
        success: false,
        error: "Something went wrong. Please try again.",
      });
    }
  }
);

// Get user's allowed email accounts
router.get(
  "/api/user/allowed-email-accounts",
  [
    query("clientId").isString().withMessage("Invalid clientId"),
    query("redirectUri").custom(isValidLink).withMessage("Invalid redirectUri"),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        error: errors.array()[0].msg,
      });
    }

    const userId = req.userId;
    const { clientId, redirectUri } = req.query;

    try {
      const emailAccountsString = await client.hGet(
        `user:profile:${userId}`,
        "emailAccounts"
      );
      const emailAccounts = JSON.parse(emailAccountsString || "[]");

      const redirectHost = new URL(redirectUri).host;

      const appId = await client.hGet(`app:client:${clientId}`, "appId");

      if (!appId) {
        return res.status(404).json({
          success: false,
          error: "App not found.",
        });
      }

      const appFields = [
        "name",
        "contactEmail",
        "homepage",
        "privacyPolicy",
        "terms",
        "allowedDomains",
        "blockedDomains",
        "allowedEmails",
        "blockedEmails",
        "blockAllEmailProviders",
        "blockDisposableEmailProviders",
        "oneEmailPerUser",
        "profileFields",
        "scopes",
      ];

      const appValues = await client.hmGet(`app:${appId}`, appFields);

      const appInfo = appFields.reduce((acc, key, index) => {
        if (appValues[index]) {
          if (
            [
              "allowedDomains",
              "blockedDomains",
              "allowedEmails",
              "blockedEmails",
              "profileFields",
              "scopes",
            ].includes(key)
          ) {
            acc[key] = JSON.parse(appValues[index]);
          } else if (
            [
              "blockAllEmailProviders",
              "blockDisposableEmailProviders",
              "oneEmailPerUser",
            ].includes(key)
          ) {
            acc[key] = appValues[index] === "true";
          } else {
            acc[key] = appValues[index];
          }
        }
        return acc;
      }, {});

      const emailAccountPromises = emailAccounts.map(async (emailAccount) => {
        const [, emailDomain] = emailAccount.email.split("@");

        emailAccount.allowed = true;
        emailAccount.reason = "";

        const [isDisposable, isAllProvider] = await Promise.all([
          client.sIsMember("disposableEmailProviders", emailDomain),
          client.sIsMember("allEmailProviders", emailDomain),
        ]);

        if (appInfo.blockAllEmailProviders && isAllProvider) {
          if (
            appInfo.allowedDomains.includes(emailDomain) ||
            appInfo.allowedEmails.includes(emailAccount.email)
          ) {
            // Exempt this email/domain from the block rule
            emailAccount.allowed = true;
            emailAccount.reason = "Exempted from all email providers block.";
          } else {
            emailAccount.allowed = false;
            emailAccount.reason = "All email providers are blocked by the app.";
          }
        } else if (appInfo.blockDisposableEmailProviders && isDisposable) {
          if (
            appInfo.allowedDomains.includes(emailDomain) ||
            appInfo.allowedEmails.includes(emailAccount.email)
          ) {
            // Exempt this email/domain from the block rule
            emailAccount.allowed = true;
            emailAccount.reason =
              "Exempted from disposable email providers block.";
          } else {
            emailAccount.allowed = false;
            emailAccount.reason =
              "Disposable email providers are blocked by the app.";
          }
        } else if (appInfo.blockedDomains.includes(emailDomain)) {
          emailAccount.allowed = false;
          emailAccount.reason = "This email domain is blocked by the app.";
        } else if (appInfo.blockedEmails.includes(emailAccount.email)) {
          emailAccount.allowed = false;
          emailAccount.reason = "This email address is blocked by the app.";
        } else if (
          appInfo.allowedDomains.length > 0 &&
          !appInfo.allowedDomains.includes(emailDomain)
        ) {
          emailAccount.allowed = false;
          emailAccount.reason = "This email domain is not allowed by the app.";
        } else if (
          appInfo.allowedEmails.length > 0 &&
          !appInfo.allowedEmails.includes(emailAccount.email)
        ) {
          emailAccount.allowed = false;
          emailAccount.reason = "This email address is not allowed by the app.";
        }

        // Parse the authorizedHosts string to an object
        let authorizedHosts = emailAccount.authorizedHosts || {};

        emailAccount.authorized = !!authorizedHosts[redirectHost];
        emailAccount.authorizedAt = authorizedHosts[redirectHost] || null;

        // Convert string booleans to actual booleans
        emailAccount.primaryEmail = emailAccount.primaryEmail === "true";
        emailAccount.emailVerified = emailAccount.emailVerified === "true";

        delete emailAccount.emailVerified;
        delete emailAccount.emailVerifiedAt;
        delete emailAccount.authorizedHosts;

        return emailAccount;
      });

      const updatedEmailAccounts = await Promise.all(emailAccountPromises);

      if (appInfo.oneEmailPerUser) {
        const anyAuthorized = updatedEmailAccounts.some(
          (emailAccount) => emailAccount.authorized
        );
        updatedEmailAccounts.forEach((emailAccount) => {
          if (anyAuthorized && !emailAccount.authorized) {
            emailAccount.allowed = false;
            emailAccount.reason =
              "Only one email is allowed per user by the developer.";
          }
        });
      }

      res.json({
        success: true,
        message: "Allowed email accounts retrieved successfully",
        data: { allowedEmailAccounts: updatedEmailAccounts },
      });
    } catch (error) {
      logger.error("Error in /api/user/allowed-email-accounts:", error);
      res.status(500).json({
        success: false,
        error: "Something went wrong. Please try again.",
      });
    }
  }
);

router.get("/api/user/all-email-accounts", async (req, res) => {
  const userId = req.userId;

  try {
    const emailAccountsString = await client.hGet(
      `user:profile:${userId}`,
      "emailAccounts"
    );
    const emailAccounts = JSON.parse(emailAccountsString || "[]");

    const emailAccountPromises = emailAccounts.map(async (emailAccount) => {
      const [, emailDomain] = emailAccount.email.split("@");

      const [isDisposable, isAllProvider] = await Promise.all([
        client.sIsMember("disposableEmailProviders", emailDomain),
        client.sIsMember("allEmailProviders", emailDomain),
      ]);

      // Convert string booleans to actual booleans
      emailAccount.primaryEmail = emailAccount.primaryEmail === "true";
      emailAccount.emailVerified = emailAccount.emailVerified === "true";

      // Add new properties
      emailAccount.isDisposable = isDisposable;
      emailAccount.isAllProvider = isAllProvider;

      // Remove sensitive information
      delete emailAccount.emailVerifiedAt;
      // delete emailAccount.authorizedHosts;

      return emailAccount;
    });

    const updatedEmailAccounts = await Promise.all(emailAccountPromises);

    res.json({
      success: true,
      message: "All email accounts retrieved successfully",
      data: { allEmailAccounts: updatedEmailAccounts },
    });
  } catch (error) {
    logger.error("Error in /api/user/all-email-accounts:", error);
    res.status(500).json({
      success: false,
      error: "Something went wrong. Please try again.",
    });
  }
});

// delete email
router.post(
  "/api/user/email/delete",
  [body("email").isEmail().withMessage("Please enter a valid email address")],
  async (req, res) => {
    if (!validationResult(req).isEmpty()) {
      return res.status(400).json({
        success: false,
        error: validationResult(req).array()[0].msg,
      });
    }

    const { email } = req.body;

    try {
      if (!req.cookies.userSessionId) {
        return res.status(401).json({
          success: false,
          error: "Unauthorized",
        });
      }

      const session = await client.hGetAll(
        `user:session:${req.cookies.userSessionId}`
      );
      const userId = session.userId;

      if (!userId) {
        return res.status(401).json({
          success: false,
          error: "Unauthorized",
        });
      }

      const userProfile = await client.hGetAll(`user:profile:${userId}`);
      let userEmailAccounts = JSON.parse(userProfile.emailAccounts || "[]");

      const emailIndex = userEmailAccounts.findIndex(
        (userEmailAccount) => userEmailAccount.email === email
      );
      if (emailIndex === -1) {
        return res.status(404).json({
          success: false,
          error: "Email not found in user account",
        });
      }

      if (userEmailAccounts[emailIndex].primaryEmail === "true") {
        return res.status(400).json({
          success: false,
          error: "Cannot delete primary email",
        });
      }

      // Remove the email from the user's profile
      userEmailAccounts.splice(emailIndex, 1);
      await client.hSet(
        `user:profile:${userId}`,
        "emailAccounts",
        JSON.stringify(userEmailAccounts)
      );

      // Remove the email from the email-to-userId mapping
      await client.hDel("user:email:userId", email);

      res.status(200).json({
        success: true,
        message: "Email deleted successfully",
      });
    } catch (error) {
      logger.error("Email deletion error:", error);
      res.status(500).json({
        success: false,
        error: "Failed to delete email. Please try again.",
      });
    }
  }
);

// Get app's profile fields
router.get(
  "/api/app/profile-fields",
  [query("clientId").isString().withMessage("Invalid clientId")],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        error: errors.array()[0].msg,
      });
    }

    const { clientId } = req.query;

    try {
      const appId = await client.hGet(`app:client:${clientId}`, "appId");

      if (!appId) {
        return res.status(404).json({
          success: false,
          error: "App not found.",
        });
      }

      const profileFieldsString = await client.hGet(
        `app:${appId}`,
        "profileFields"
      );
      const allProfileFields = JSON.parse(profileFieldsString || "[]");

      // Filter only checked profile fields
      const checkedProfileFields = allProfileFields.filter(
        (field) => field.checked
      );

      res.json({
        success: true,
        message: "Profile fields retrieved successfully",
        data: { profileFields: checkedProfileFields },
      });
    } catch (error) {
      logger.error("Error in /api/app/profile-fields:", error);
      res.status(500).json({
        success: false,
        error: "Something went wrong. Please try again.",
      });
    }
  }
);

// Update user selected email account profile fields
router.post(
  "/api/user/email-account/update-profile",
  [
    body("email").isEmail().withMessage("Invalid email address"),
    body("profileFields").isObject().withMessage("Invalid profile fields"),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        error: errors.array()[0].msg,
      });
    }

    const userId = req.userId;
    const { email, profileFields } = req.body;

    try {
      const emailAccountsString = await client.hGet(
        `user:profile:${userId}`,
        "emailAccounts"
      );
      let emailAccounts = JSON.parse(emailAccountsString || "[]");

      const emailAccountIndex = emailAccounts.findIndex(
        (account) => account.email === email
      );

      if (emailAccountIndex === -1) {
        return res.status(404).json({
          success: false,
          error: "Email account not found",
        });
      }

      emailAccounts[emailAccountIndex] = {
        ...emailAccounts[emailAccountIndex],
        ...profileFields,
      };

      await client.hSet(
        `user:profile:${userId}`,
        "emailAccounts",
        JSON.stringify(emailAccounts)
      );

      res.json({
        success: true,
        message: "Profile updated successfully",
      });
    } catch (error) {
      logger.error("Error in /api/user/update-profile:", error);
      res.status(500).json({
        success: false,
        error: "Something went wrong. Please try again.",
      });
    }
  }
);

// Handle user logout
router.post("/api/logout", async (req, res) => {
  const userId = req.userId;
  const userSessionId = req.userSessionId;
  const logoutType = req.query.logoutType || "current";

  try {
    const sessionsKey = `user:profile:${userId}`;
    const sessionsString = await client.hGet(sessionsKey, "sessions");
    let sessions = sessionsString ? JSON.parse(sessionsString) : [];

    if (logoutType === "all") {
      await Promise.all(
        sessions.map((sessionId) => client.del(`user:session:${sessionId}`))
      );
      sessions = [];
    } else {
      const sessionIndex = sessions.indexOf(userSessionId);
      if (sessionIndex !== -1) {
        sessions.splice(sessionIndex, 1);
        await client.del(`user:session:${userSessionId}`);
      }
    }

    await client.hSet(sessionsKey, "sessions", JSON.stringify(sessions));

    res.clearCookie("userSessionId", {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
    });

    res.json({
      success: true,
      message:
        logoutType === "all"
          ? "Logged out from all sessions including the current one."
          : "Logged out successfully.",
    });
  } catch (error) {
    logger.error(`Error during logout (${logoutType}):`, error);
    res.status(500).json({
      success: false,
      error: `Error during logout from ${
        logoutType === "all" ? "all sessions" : "current session"
      }`,
    });
  }
});

// Close user account and logout
router.post("/api/user/delete-account", async (req, res) => {
  const userId = req.userId;

  try {
    // Get all user's email accounts
    const userProfile = await client.hGetAll(`user:profile:${userId}`);
    const userEmailAccounts = JSON.parse(userProfile.emailAccounts || "[]");

    // Delete email to userId mappings
    await Promise.all(
      userEmailAccounts.map((account) =>
        client.hDel("user:email:userId", account.email)
      )
    );

    // Get all user's sessions
    const sessions = JSON.parse(userProfile.sessions || "[]");

    // Delete all user sessions
    await Promise.all(
      sessions.map((sessionId) => client.del(`user:session:${sessionId}`))
    );

    // Delete user profile
    await client.del(`user:profile:${userId}`);

    // Clear the session cookie
    res.clearCookie("userSessionId", {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
    });

    res.status(200).json({
      success: true,
      message: "Account deleted successfully",
    });
  } catch (error) {
    logger.error("Error deleting user account:", error);
    res.status(500).json({
      success: false,
      error: "Failed to delete account. Please try again.",
    });
  }
});

// Send OTP (for both adding email and login)
router.post(
  "/api/user/otp/send",
  otpLimiter,
  [body("email").isEmail().withMessage("Please enter a valid email address")],
  async (req, res) => {
    if (!validationResult(req).isEmpty()) {
      return res.status(400).json({
        success: false,
        error: validationResult(req).array()[0].msg,
      });
    }

    const { email } = req.body;

    try {
      const otp = generateOTP();
      const otpExpiry = Date.now() + 10 * 60 * 1000; // 10 minutes from now

      await client.setEx(
        `user:otp:${email}`,
        600,
        JSON.stringify({ otp, otpExpiry })
      );

      await sendOTP(email, otp);

      res.status(200).json({
        success: true,
        message: "OTP sent successfully",
      });
    } catch (error) {
      logger.error("OTP send error:", error);
      res.status(500).json({
        success: false,
        error: "Failed to send OTP. Please try again.",
      });
    }
  }
);

// Verify OTP (handles adding email, login, and signup)
router.post(
  "/api/user/otp/verify",
  [
    body("email").isEmail().withMessage("Please enter a valid email address"),
    body("otp").isLength({ min: 6, max: 6 }).isNumeric(),
  ],
  async (req, res) => {
    if (!validationResult(req).isEmpty()) {
      return res.status(400).json({
        success: false,
        error: validationResult(req).array()[0].msg,
      });
    }

    const { email, otp } = req.body;

    try {
      const storedOtpData = await client.get(`user:otp:${email}`);
      if (!storedOtpData) {
        return res.status(400).json({
          success: false,
          error: "OTP expired or not found. Please request a new OTP.",
        });
      }

      const { otp: storedOtp, otpExpiry } = JSON.parse(storedOtpData);
      if (otp !== storedOtp || Date.now() > otpExpiry) {
        return res.status(400).json({
          success: false,
          error: "Invalid or expired OTP. Please try again.",
        });
      }

      const now = new Date().toISOString();
      let userId = await client.hGet("user:email:userId", email);
      let sessionId = req.cookies.userSessionId;
      let isNewAccount = false;

      if (sessionId) {
        // Add email to existing account
        const session = await client.hGetAll(`user:session:${sessionId}`);
        userId = session.userId;

        const userEmails = JSON.parse(
          (await client.hGet(`user:profile:${userId}`, "emailAccounts")) || "[]"
        );
        if (!userEmails.some((account) => account.email === email)) {
          const newEmail = {
            email,
            primaryEmail: "false",
            emailVerified: "true",
            emailVerifiedAt: now,
            authorizedHosts: {},
          };
          userEmails.push(newEmail);
          await client.hSet(
            `user:profile:${userId}`,
            "emailAccounts",
            JSON.stringify(userEmails)
          );
          await client.hSet("user:email:userId", email, userId);
        }
      } else if (userId) {
        // Login
        sessionId = generateId("userSessionId");
        const session = {
          userId,
          deviceIdentifier: req.headers["user-agent"] || "unknown",
          sessionStartedAt: now,
          sessionLastActiveAt: now,
        };

        await client.hSet(`user:session:${sessionId}`, session);
        let sessions = JSON.parse(
          (await client.hGet(`user:profile:${userId}`, "sessions")) || "[]"
        );
        sessions.push(sessionId);
        await client.hSet(
          `user:profile:${userId}`,
          "sessions",
          JSON.stringify(sessions)
        );
        await client.hSet(`user:profile:${userId}`, "lastLogin", now);
      } else {
        // Signup
        userId = generateId("userId");
        isNewAccount = true;
        const userData = {
          email,
          emailVerified: "true",
          firstSignedUp: now,
          lastLogin: now,
          accountStatus: "active",
          sessions: "[]",
          emailAccounts: JSON.stringify([
            {
              email,
              primaryEmail: "true",
              emailVerified: "true",
              emailVerifiedAt: now,
              authorizedHosts: {},
            },
          ]),
        };

        await client.hSet(`user:profile:${userId}`, userData);
        await client.hSet("user:email:userId", email, userId);

        sessionId = generateId("userSessionId");
        const session = {
          userId,
          deviceIdentifier: req.headers["user-agent"] || "unknown",
          sessionStartedAt: now,
          sessionLastActiveAt: now,
        };

        await client.hSet(`user:session:${sessionId}`, session);
        await client.hSet(
          `user:profile:${userId}`,
          "sessions",
          JSON.stringify([sessionId])
        );
      }

      await client.del(`user:otp:${email}`);

      res.cookie("userSessionId", sessionId, {
        maxAge: 400 * 24 * 60 * 60 * 1000, // 400 days
        secure: true,
        httpOnly: true,
        sameSite: "lax",
      });

      res.status(200).json({
        success: true,
        message: "OTP verified successfully",
        data: { verified: true, userId, sessionId, isNewAccount },
      });
    } catch (error) {
      logger.error("OTP verification error:", error);
      res.status(500).json({
        success: false,
        error: "Verification failed. Please try again.",
      });
    }
  }
);

// Unique ID generator
function generateId(type) {
  const prefixesConfig = {
    userId: { prefix: "usr", length: 26 },
    userSessionId: { prefix: "sid", length: 26 },
    token: { prefix: "tkn", length: 26 },
    code: { prefix: "code", length: 52 },
    jti: { prefix: "jti", length: 26 },
    accessToken: { prefix: "atn", length: 26 },
    refreshToken: { prefix: "rtn", length: 26 },
    // Additional prefixes as needed
  };
  const config = prefixesConfig[type];
  if (!config) {
    throw new Error(`Invalid ID type: ${type}`);
  }

  const nanoid = customAlphabet(
    "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz",
    config.length
  );
  return `${config.prefix}_${nanoid()}`;
}

// URL validator
function isValidLink(input) {
  if (!input || input.trim() === "") {
    return true;
  }

  try {
    const url = new URL(input);

    const domainRegex =
      /^(?:(?:(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,})|localhost)$/;

    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      domainRegex.test(url.hostname) &&
      (url.hostname === "localhost" || !url.port || !isNaN(Number(url.port)))
    );
  } catch (error) {
    return false;
  }
}

// File sender
function sendFile(res, relativePath) {
  const filePath = path.join(
    __dirname,
    "../../",
    "public",
    "user",
    ...relativePath.split("/")
  );
  res.sendFile(filePath);
}

// OTP generator
function generateOTP() {
  return crypto.randomInt(100000, 999999).toString();
}

// User authentication middleware
async function userAuthMiddleware(req, res, next) {
  const userSessionId = req.cookies.userSessionId;

  if (!userSessionId) {
    return res.status(401).json({
      success: false,
      error: "Please log in.",
    });
  }

  try {
    const sessionKey = `user:session:${userSessionId}`;

    // Get userId and update sessionLastActiveAt in a single operation
    const [getUserIdResult] = await client
      .multi()
      .hGet(sessionKey, "userId")
      .hSet(sessionKey, "sessionLastActiveAt", new Date().toISOString())
      .exec();

    const userId = getUserIdResult;

    if (!userId) {
      res.clearCookie("userSessionId", {
        httpOnly: true,
        secure: true,
        sameSite: "lax",
      });
      return res.status(401).json({
        success: false,
        error: "Session expired or invalid. Please log in again.",
      });
    }

    req.userId = userId;
    req.userSessionId = userSessionId;
    next();
  } catch (error) {
    logger.error("Error authenticating user:", error);
    res.clearCookie("userSessionId", {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
    });
    res.status(500).json({
      success: false,
      error: "Authentication failed. Please try again.",
    });
  }
}

// OTP email sender
async function sendOTP(email, otp) {
  try {
    // Send OTP via email using Resend
    const { data, error } = await resend.emails.send({
      from: "Authnest Security<verify@mail.authnest.com>",
      to: [email],
      subject: "Your Authnest Verification Code",
      html: `
        <!DOCTYPE html>
        <html lang="en">
        <head>
          <meta charset="UTF-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>Authnest Verification Code</title>
          <style>
            body { line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; }
            .container { padding: 20px; }
            h1 { color: #000; }
            .otp { font-size: 24px; font-weight: bold; color: #000; text-align: left; margin: 20px 0; }
          </style>
        </head>
        <body>
          <div class="container">
            <h1>Authnest Verification Code</h1>
            <p>Please use the verification code below to complete your action:</p>
            <p class="otp"><strong>${otp}</strong></p>
            <p>This code will expire in 10 minutes.</p>
            <p>If you didn't request this code, please ignore this email.</p>
          </div>
        </body>
        </html>
      `,
      text: `
        Authnest Verification Code
        Please use the verification code below to complete your action:
        ${otp}
        This code will expire in 10 minutes.
        If you didn't request this code, please ignore this email.
      `,
    });

    if (error) {
      logger.error(`Error sending OTP to ${email}:`, error);
      throw new Error("Failed to send OTP email");
    }

    logger.info(`OTP sent successfully to ${email}`);
    return { otpSent: true, messageId: data.id };
  } catch (error) {
    logger.error("Error in sendOTP:", error);
    throw new Error("Failed to send OTP");
  }
}

// Global error handler
function errorHandler(err, req, res, next) {
  logger.error(err.stack);
  res.status(500).json({
    success: false,
    error: "Something went wrong",
  });
}

router.use(errorHandler);

export default router;
