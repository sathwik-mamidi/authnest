import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { body, query, validationResult } from "express-validator";
import { customAlphabet } from "nanoid";
import "dotenv/config";
import rateLimit from "express-rate-limit";
import crypto from "crypto";
import winston from "winston";
import { Resend } from "resend";
import { Paddle, EventName } from "@paddle/paddle-node-sdk";
import fs from "fs/promises";

import { client } from "../../index.js";

const router = express.Router();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Add this line at the top of your file
const jsonParser = express.json();

// Use jsonParser for all routes except the webhook route
router.use((req, res, next) => {
  if (req.path === "/webhook") {
    return next();
  }
  jsonParser(req, res, next);
});

const isProd = process.env.NODE_ENV === "production";

const PADDLE_API_URL = isProd
  ? process.env.PADDLE_API_URL_PROD
  : process.env.PADDLE_API_URL_DEV;
const PADDLE_API_KEY = isProd
  ? process.env.PADDLE_API_KEY_PROD
  : process.env.PADDLE_API_KEY_DEV;

const RESEND_API_KEY = isProd
  ? process.env.RESEND_API_KEY_PROD
  : process.env.RESEND_API_KEY_DEV;

const PADDLE_WEBHOOK_SECRET = isProd
  ? process.env.PADDLE_WEBHOOK_SECRET_PROD
  : process.env.PADDLE_WEBHOOK_SECRET_DEV;

const paddle = new Paddle(PADDLE_API_KEY);
if (!PADDLE_WEBHOOK_SECRET) {
  throw new Error(
    "PADDLE_WEBHOOK_SECRET is not defined in the environment variables"
  );
}
const resend = new Resend(RESEND_API_KEY);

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
      retryAfter: Math.ceil(otpLimiter.windowMs / 1000 / 60), // minutes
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
      retryAfter: Math.ceil(apiLimiter.windowMs / 1000 / 60), // minutes
    });
  },
});

router.use("/api/", apiLimiter);
router.use("/api/", (req, res, next) => {
  if (
    req.path === "/developer/otp/send" ||
    req.path === "/developer/otp/verify"
  ) {
    return next();
  }
  developerAuthMiddleware(req, res, next);
});

async function developerAuthMiddleware(req, res, next) {
  const developerSessionId = req.cookies.developerSessionId;

  if (!developerSessionId) {
    return res.status(401).json({ success: false, error: "Please log in." });
  }

  try {
    const sessionKey = `developer:session:${developerSessionId}`;

    // Get developerId and update sessionLastActiveAt in a single operation
    const [getDeveloperIdResult] = await client
      .multi()
      .hGet(sessionKey, "developerId")
      .hSet(sessionKey, "sessionLastActiveAt", new Date().toISOString())
      .exec();

    const developerId = getDeveloperIdResult;

    if (!developerId) {
      res.clearCookie("developerSessionId", {
        httpOnly: true,
        secure: true,
        sameSite: "strict",
      });
      return res.status(401).json({
        success: false,
        error: "Session expired or invalid. Please log in again.",
      });
    }

    req.developerId = developerId;
    req.developerSessionId = developerSessionId;
    next();
  } catch (error) {
    console.log("Error authenticating developer:", error);
    res.status(500).json({
      success: false,
      error: "Authentication failed. Please try again.",
    });
  }
}

async function copyEmailProvidersToRedis() {
  try {
    // Read JSON files
    const allEmailProvidersPath = path.join(
      __dirname,
      "../../allEmailProviders.json"
    );
    const disposableEmailProvidersPath = path.join(
      __dirname,
      "../../disposableEmailProviders.json"
    );

    const [allEmailProviders, disposableEmailProviders] = await Promise.all([
      fs.readFile(allEmailProvidersPath, "utf-8").then(JSON.parse),
      fs.readFile(disposableEmailProvidersPath, "utf-8").then(JSON.parse),
    ]);

    // Copy to Redis sets
    await Promise.all([
      client.sAdd("allEmailProviders", allEmailProviders),
      client.sAdd("disposableEmailProviders", disposableEmailProviders),
    ]);

    console.log("Email providers successfully copied to Redis sets");
  } catch (error) {
    console.error("Error copying email providers to Redis:", error);
  }
}
copyEmailProvidersToRedis();

router.get("/favicon.ico", (req, res) => {
  sendFile(res, "images/authnest-logo.png");
});

router.get("/docs/documentation", (req, res) => {
  sendFile(res, "/docs/documentation.html");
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
router.get("/policies/refund-policy", (req, res) => {
  sendFile(res, "/policies/refund-policy.html");
});

router.get("/", (req, res) => {
  if (req.cookies.developerSessionId) {
    res.redirect("/apps");
  } else {
    sendFile(res, "developer-landing-page.html");
  }
});

router.get("/signup", (req, res) => {
  if (req.cookies.developerSessionId) {
    res.redirect("/apps");
  } else {
    sendFile(res, "signup.html");
  }
});

router.get("/login", (req, res) => {
  if (req.cookies.developerSessionId) {
    res.redirect("/apps");
  } else {
    sendFile(res, "login.html");
  }
});

router.get("/apps", (req, res) => {
  if (req.cookies.developerSessionId) {
    sendFile(res, "apps.html");
  } else {
    res.redirect("/");
  }
});

router.get("/app", (req, res) => {
  if (req.cookies.developerSessionId) {
    sendFile(res, "app.html");
  } else {
    res.redirect("/");
  }
});

// Developer Settings Page
router.get("/settings", (req, res) => {
  if (req.cookies.developerSessionId) {
    sendFile(res, "settings.html");
  } else {
    res.redirect("/");
  }
});

router.get("/api/developer/info", async (req, res) => {
  try {
    const { developerId } = req;

    // Use auto-pipelining for Redis operations
    const [developerProfile, billingInfo] = await Promise.all([
      client.hGetAll(`developer:profile:${developerId}`),
      client.hGetAll(`developer:billing:${developerId}`),
    ]);

    if (!developerProfile?.email) {
      return res
        .status(404)
        .json({ success: false, error: "Developer not found" });
    }

    const response = {
      developerId: developerId,
      developerName: developerProfile.name,
      developerEmailId: developerProfile.email,
      developerPlan: developerProfile.plan || "free", // Use plan from profile
      developerAccountStatus: developerProfile.accountStatus,
      totalUserLogins: developerProfile.userLogins || "0",
      paddleSubscriptionId: billingInfo.subscriptionId || null,
      subscriptionStatus: billingInfo.status || null,
      nextBilledAt: billingInfo.nextBilledAt || null,
      totalQuantity: billingInfo.totalQuantity || "0",
      currencyCode: billingInfo.currencyCode || null,
    };

    // Parse JSON strings if they exist
    if (billingInfo.productIds) {
      response.productIds = JSON.parse(billingInfo.productIds);
    }
    if (billingInfo.scheduledChange) {
      response.scheduledChange = JSON.parse(billingInfo.scheduledChange);
    }

    res.status(200).json({
      success: true,
      message: "Developer info retrieved successfully",
      data: response,
    });
  } catch (error) {
    console.error("Error fetching developer info:", error);
    res.status(500).json({
      success: false,
      error: "An unexpected error occurred. Please try again later.",
    });
  }
});

// Subscription cancel route
router.post(
  "/api/subscription/cancel",
  [
    body("subscriptionId")
      .notEmpty()
      .withMessage("Subscription ID is required"),
    body("effectiveFrom")
      .optional()
      .isIn(["next_billing_period", "immediately"])
      .withMessage(
        "Effective from must be 'next_billing_period' or 'immediately'"
      ),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        error: "Validation failed",
        details: errors.array(),
      });
    }

    const { subscriptionId, effectiveFrom } = req.body;

    try {
      const paddleApiKey = PADDLE_API_KEY;

      if (!paddleApiKey) {
        console.error("Paddle API key is not set");
        return res
          .status(500)
          .json({ success: false, error: "Server configuration error" });
      }

      const body = effectiveFrom
        ? JSON.stringify({ effective_from: effectiveFrom })
        : "{}";
      console.log(`${PADDLE_API_URL}/subscriptions/${subscriptionId}/cancel`);
      const response = await fetch(
        `${PADDLE_API_URL}/subscriptions/${subscriptionId}/cancel`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${paddleApiKey}`,
          },
          body: body,
        }
      );

      const responseData = await response.json();

      if (!response.ok) {
        console.error("Paddle API error:", responseData);
        return res.status(response.status).json({
          success: false,
          error: "Error cancelling subscription",
          details: responseData.error?.detail || "Unknown error",
        });
      }

      console.log(
        `Subscription ${subscriptionId} cancellation request sent successfully`
      );

      const message =
        effectiveFrom === "immediately"
          ? "Subscription cancelled successfully. The cancellation is effective immediately."
          : "Subscription cancellation scheduled successfully. It will remain active until the end of the current billing period.";

      res.status(200).json({
        success: true,
        message: "Subscription cancelled successfully",
        data: { subscription: responseData.data },
      });
    } catch (error) {
      console.error("Error cancelling subscription:", error);
      res.status(500).json({
        success: false,
        error: "Error cancelling subscription. Please try again.",
      });
    }
  }
);

async function cancelPaddleSubscription(billingInfo, developerId) {
  if (billingInfo?.subscriptionId) {
    try {
      const subscriptionStatus = billingInfo.status;
      if (subscriptionStatus !== "canceled") {
        const response = await fetch(
          `${PADDLE_API_URL}/subscriptions/${billingInfo.subscriptionId}/cancel`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${PADDLE_API_KEY}`,
            },
            body: JSON.stringify({ effective_from: "immediately" }),
          }
        );

        if (!response.ok) {
          const errorData = await response.json();
          console.log(
            `Failed to cancel Paddle subscription: ${JSON.stringify(errorData)}`
          );
        } else {
          console.log(
            `Cancelled Paddle subscription for developer: ${developerId}`
          );
        }
      } else {
        console.log(
          `Subscription ${billingInfo.subscriptionId} is already canceled for developer: ${developerId}`
        );
      }
    } catch (error) {
      console.log("Error cancelling Paddle subscription:", error);
    }
  }
}

async function deleteDeveloperData(developerId, developerProfile) {
  const appIds = JSON.parse(developerProfile.appIds || "[]");
  for (const appId of appIds) {
    const appData = await client.hGetAll(`app:${appId}`);
    if (appData) {
      const clientIds = JSON.parse(appData.clientIds || "[]");
      for (const clientId of clientIds) {
        await client.del(`app:client:${clientId}`);
      }
      await client.del(`app:${appId}`);
    }
  }

  const sessions = JSON.parse(developerProfile.sessions || "[]");
  for (const sessionId of sessions) {
    await client.del(`developer:session:${sessionId}`);
  }

  await client.del(`developer:billing:${developerId}`);
  await client.del(`developer:profile:${developerId}`);
  await client.hDel("developer:email:developerId", developerProfile.email);
}

router.post("/api/developer/delete-account", async (req, res) => {
  const developerId = req.developerId;

  try {
    const developerProfile = await client.hGetAll(
      `developer:profile:${developerId}`
    );
    if (!developerProfile?.email) {
      return res
        .status(404)
        .json({ success: false, error: "Developer not found" });
    }

    const billingInfo = await client.hGetAll(
      `developer:billing:${developerId}`
    );
    await cancelPaddleSubscription(billingInfo, developerId);
    await deleteDeveloperData(developerId, developerProfile);

    res.clearCookie("developerSessionId", {
      httpOnly: true,
      secure: true,
      sameSite: "strict",
    });

    res.status(200).json({
      success: true,
      message: "Developer account deleted successfully",
    });
  } catch (error) {
    console.log("Error deleting developer account:", error);
    res.status(500).json({
      success: false,
      error: "Failed to delete account. Please try again.",
    });
  }
});

// APP API's
router.get("/api/apps", async (req, res) => {
  const developerId = req.developerId;
  try {
    // Get the developer's app IDs
    const developerAppIdsString = await client.sendCommand([
      "HGET",
      `developer:profile:${developerId}`,
      "appIds",
    ]);
    const developerAppIds = JSON.parse(developerAppIdsString || "[]");

    // Fetch app details in parallel
    const apps = await Promise.all(
      developerAppIds.map(async (appId) => {
        const appDetails = await client.sendCommand([
          "HMGET",
          `app:${appId}`,
          "name",
          "createdAt",
          "userLogins",
        ]);

        return {
          id: appId,
          name: appDetails[0] || "",
          createdAt: appDetails[1] || "",
          userLogins: parseInt(appDetails[2] || "0", 10),
        };
      })
    );

    res.status(200).json({
      success: true,
      message: "Apps retrieved successfully",
      data: { apps },
    });
  } catch (error) {
    console.error("Error fetching apps:", error);
    res.status(500).json({
      success: false,
      error: "An unexpected error occurred. Please try again later.",
    });
  }
});

router.get(
  "/api/app",
  [query("appId").notEmpty().withMessage("App ID is required.")],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res
        .status(400)
        .json({ success: false, error: errors.array()[0].msg });
    }

    try {
      const { developerId } = req;
      const { appId } = req.query;

      // Check app ownership
      const appDeveloperId = await client.hGet(`app:${appId}`, "developerId");
      if (appDeveloperId !== developerId) {
        return res
          .status(403)
          .json({ success: false, error: "Access denied." });
      }

      // Fetch app data
      const appHash = await client.hGetAll(`app:${appId}`);
      if (!appHash || Object.keys(appHash).length === 0) {
        return res
          .status(404)
          .json({ success: false, error: "App data not found." });
      }

      const app = {
        ...appHash,
        allowedDomains: JSON.parse(appHash.allowedDomains || "[]"),
        blockedDomains: JSON.parse(appHash.blockedDomains || "[]"),
        allowedEmails: JSON.parse(appHash.allowedEmails || "[]"),
        blockedEmails: JSON.parse(appHash.blockedEmails || "[]"),
        oneEmailPerUser: appHash.oneEmailPerUser === "true",
        blockAllEmailProviders: appHash.blockAllEmailProviders === "true",
        blockDisposableEmailProviders:
          appHash.blockDisposableEmailProviders === "true",
        clientIds: JSON.parse(appHash.clientIds || "[]"),
        userLogins: parseInt(appHash.userLogins || "0", 10),
        scopes: JSON.parse(appHash.scopes || '["openid", "email"]'),
        profileFields: JSON.parse(appHash.profileFields || "[]"),
      };

      // Ensure 'openid' and 'email' scopes are always included
      app.scopes = [...new Set(["openid", "email", ...app.scopes])];

      // Fetch developer plan information
      const developerKey = `developer:profile:${developerId}`;
      const developerPlan = await client.hGet(developerKey, "plan");

      res.status(200).json({
        success: true,
        message: "App data retrieved successfully",
        data: { app, developerPlan },
      });
    } catch (error) {
      console.error("Error fetching app data:", error);
      res.status(500).json({
        success: false,
        error: "An unexpected error occurred. Please try again later.",
      });
    }
  }
);

router.post(
  "/api/app",
  [
    body("name").notEmpty().withMessage("App name can't be empty."),
    body("contactEmail")
      .isEmail()
      .withMessage("Invalid contact email address."),
    body("homepage")
      .optional()
      .custom(isValidLink)
      .withMessage("Invalid Homepage URI."),
    body("privacyPolicy")
      .optional()
      .custom(isValidLink)
      .withMessage("Invalid Privacy Policy URI."),
    body("terms")
      .optional()
      .custom(isValidLink)
      .withMessage("Invalid Terms URI."),
    body("allowedDomains")
      .optional()
      .custom(validateArrayOf("domain"))
      .withMessage("Invalid allowed domains."),
    body("blockedDomains")
      .optional()
      .custom(validateArrayOf("domain"))
      .withMessage("Invalid blocked domains."),
    body("allowedEmails")
      .optional()
      .custom(validateArrayOf("email"))
      .withMessage("Invalid allowed emails."),
    body("blockedEmails")
      .optional()
      .custom(validateArrayOf("email"))
      .withMessage("Invalid blocked emails."),
    body("blockAllEmailProviders").optional().isBoolean(),
    body("blockDisposableEmailProviders").optional().isBoolean(),
    body("oneEmailPerUser").optional().isBoolean(),
    body("scopes")
      .isArray()
      .withMessage("Scopes must be an array.")
      .custom((value) => {
        const validScopes = ["openid", "email", "profile", "offline"];
        return value.every((scope) => validScopes.includes(scope));
      })
      .withMessage("Invalid scope(s) provided."),
    body("profileFields")
      .isArray()
      .withMessage("Profile fields must be an array."),
    body("profileFields.*.name")
      .notEmpty()
      .withMessage("Field name is required."),
    body("profileFields.*.label")
      .notEmpty()
      .withMessage("Field label is required."),
    body("profileFields.*.type")
      .isIn(["text", "select", "tel", "url", "email"])
      .withMessage("Invalid field type."),
    body("profileFields.*.checked")
      .isBoolean()
      .withMessage("Field checked status must be a boolean."),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res
        .status(400)
        .json({ success: false, error: errors.array()[0].msg });
    }

    try {
      const {
        name,
        contactEmail,
        homepage,
        privacyPolicy,
        terms,
        allowedDomains,
        blockedDomains,
        allowedEmails,
        blockedEmails,
        blockAllEmailProviders,
        blockDisposableEmailProviders,
        oneEmailPerUser,
        scopes,
        profileFields,
      } = req.body;
      const developerId = req.developerId;

      // Ensure 'openid' and 'email' scopes are always included
      const finalScopes = [...new Set(["openid", "email", ...scopes])];

      const appId = generateId("appId");
      const app = {
        developerId,
        name,
        contactEmail,
        homepage: homepage || "",
        privacyPolicy: privacyPolicy || "",
        terms: terms || "",
        allowedDomains: JSON.stringify(allowedDomains || []),
        blockedDomains: JSON.stringify(blockedDomains || []),
        allowedEmails: JSON.stringify(allowedEmails || []),
        blockedEmails: JSON.stringify(blockedEmails || []),
        blockAllEmailProviders: blockAllEmailProviders ? "true" : "false",
        blockDisposableEmailProviders: blockDisposableEmailProviders
          ? "true"
          : "false",
        oneEmailPerUser: oneEmailPerUser ? "true" : "false",
        scopes: JSON.stringify(finalScopes),
        profileFields: JSON.stringify(
          profileFields.map((field) => ({
            ...field,
            checked: !!field.checked, // Ensure checked is a boolean
          }))
        ),
        createdAt: new Date().toISOString(),
        clientIds: JSON.stringify([]),
        userLogins: "0",
      };

      // Save app to Redis
      await client.hSet(`app:${appId}`, app);

      // Update developer's app list
      const developerKey = `developer:profile:${developerId}`;
      const currentAppIds = JSON.parse(
        (await client.hGet(developerKey, "appIds")) || "[]"
      );
      await client.hSet(
        developerKey,
        "appIds",
        JSON.stringify([...new Set([...currentAppIds, appId])])
      );

      res.status(201).json({
        success: true,
        message: "App created successfully",
        data: { appId },
      });
    } catch (error) {
      console.error("Error creating app:", error);
      res.status(500).json({
        success: false,
        error: "An unexpected error occurred. Please try again later.",
      });
    }
  }
);

router.put(
  "/api/app",
  [
    query("appId").notEmpty().withMessage("App ID is required."),
    body("name").notEmpty().withMessage("App name can't be empty."),
    body("contactEmail")
      .isEmail()
      .withMessage("Invalid contact email address."),
    body("homepage")
      .optional()
      .custom(isValidLink)
      .withMessage("Invalid Homepage URI."),
    body("privacyPolicy")
      .optional()
      .custom(isValidLink)
      .withMessage("Invalid Privacy Policy URI."),
    body("terms")
      .optional()
      .custom(isValidLink)
      .withMessage("Invalid Terms URI."),
    body("allowedDomains")
      .optional()
      .custom(validateArrayOf("domain"))
      .withMessage("Invalid allowed domains."),
    body("blockedDomains")
      .optional()
      .custom(validateArrayOf("domain"))
      .withMessage("Invalid blocked domains."),
    body("allowedEmails")
      .optional()
      .custom(validateArrayOf("email"))
      .withMessage("Invalid allowed emails."),
    body("blockedEmails")
      .optional()
      .custom(validateArrayOf("email"))
      .withMessage("Invalid blocked emails."),
    body("blockAllEmailProviders").optional().isBoolean(),
    body("blockDisposableEmailProviders").optional().isBoolean(),
    body("oneEmailPerUser").optional().isBoolean(),
    body("scopes")
      .isArray()
      .withMessage("Scopes must be an array.")
      .custom((value) => {
        const validScopes = ["openid", "email", "profile", "offline"];
        return value.every((scope) => validScopes.includes(scope));
      })
      .withMessage("Invalid scope(s) provided."),
    body("profileFields")
      .isArray()
      .withMessage("Profile fields must be an array."),
    body("profileFields.*.name")
      .notEmpty()
      .withMessage("Field name is required."),
    body("profileFields.*.label")
      .notEmpty()
      .withMessage("Field label is required."),
    body("profileFields.*.type")
      .isIn(["text", "select", "tel", "url", "email"])
      .withMessage("Invalid field type."),
    body("profileFields.*.checked")
      .isBoolean()
      .withMessage("Field checked status must be a boolean."),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res
        .status(400)
        .json({ success: false, error: errors.array()[0].msg });
    }

    try {
      const { appId } = req.query;
      const {
        name,
        contactEmail,
        homepage,
        privacyPolicy,
        terms,
        allowedDomains,
        blockedDomains,
        allowedEmails,
        blockedEmails,
        blockAllEmailProviders,
        blockDisposableEmailProviders,
        oneEmailPerUser,
        scopes,
        profileFields,
      } = req.body;
      const { developerId } = req;

      // Check app ownership
      const appDeveloperId = await client.hGet(`app:${appId}`, "developerId");
      if (appDeveloperId !== developerId) {
        return res
          .status(403)
          .json({ success: false, error: "Access denied." });
      }

      const finalScopes = getFinalScopes(scopes);
      const appUpdateData = getAppUpdateData({
        name,
        contactEmail,
        homepage,
        privacyPolicy,
        terms,
        allowedDomains,
        blockedDomains,
        allowedEmails,
        blockedEmails,
        blockAllEmailProviders,
        blockDisposableEmailProviders,
        oneEmailPerUser,
        finalScopes,
        profileFields,
      });

      await client.hSet(`app:${appId}`, appUpdateData);
      const updatedApp = await client.hGetAll(`app:${appId}`);
      const parsedApp = parseAppData(updatedApp);

      res.status(200).json({
        success: true,
        message: "App info updated successfully.",
        data: { app: parsedApp },
      });
    } catch (error) {
      console.error("Error updating app:", error);
      res.status(500).json({
        success: false,
        error: "An unexpected error occurred. Please try again later.",
      });
    }
  }
);

function getFinalScopes(scopes) {
  return [...new Set(["openid", "email", ...scopes])];
}

function getAppUpdateData({
  name,
  contactEmail,
  homepage,
  privacyPolicy,
  terms,
  allowedDomains,
  blockedDomains,
  allowedEmails,
  blockedEmails,
  blockAllEmailProviders,
  blockDisposableEmailProviders,
  oneEmailPerUser,
  finalScopes,
  profileFields,
}) {
  return {
    name,
    contactEmail,
    homepage: homepage || "",
    privacyPolicy: privacyPolicy || "",
    terms: terms || "",
    allowedDomains: JSON.stringify(allowedDomains || []),
    blockedDomains: JSON.stringify(blockedDomains || []),
    allowedEmails: JSON.stringify(allowedEmails || []),
    blockedEmails: JSON.stringify(blockedEmails || []),
    blockAllEmailProviders: blockAllEmailProviders ? "true" : "false",
    blockDisposableEmailProviders: blockDisposableEmailProviders
      ? "true"
      : "false",
    oneEmailPerUser: oneEmailPerUser ? "true" : "false",
    scopes: JSON.stringify(finalScopes),
    profileFields: JSON.stringify(
      profileFields.map((field) => ({
        ...field,
        checked: !!field.checked,
      }))
    ),
  };
}

function parseAppData(updatedApp) {
  return {
    ...updatedApp,
    allowedDomains: JSON.parse(updatedApp.allowedDomains || "[]"),
    blockedDomains: JSON.parse(updatedApp.blockedDomains || "[]"),
    allowedEmails: JSON.parse(updatedApp.allowedEmails || "[]"),
    blockedEmails: JSON.parse(updatedApp.blockedEmails || "[]"),
    scopes: JSON.parse(updatedApp.scopes || "[]"),
    profileFields: JSON.parse(updatedApp.profileFields || "[]"),
    blockAllEmailProviders: updatedApp.blockAllEmailProviders === "true",
    blockDisposableEmailProviders:
      updatedApp.blockDisposableEmailProviders === "true",
    oneEmailPerUser: updatedApp.oneEmailPerUser === "true",
  };
}

router.delete(
  "/api/app",
  [query("appId").notEmpty().withMessage("App ID is required.")],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res
        .status(400)
        .json({ success: false, error: errors.array()[0].msg });
    }

    try {
      const { developerId } = req;
      const { appId } = req.query;

      // Verify app ownership
      const appDeveloperId = await client.hGet(`app:${appId}`, "developerId");
      if (appDeveloperId !== developerId) {
        return res
          .status(403)
          .json({ success: false, error: "Access denied." });
      }

      // Get app clients
      const appClientIds = JSON.parse(
        (await client.hGet(`app:${appId}`, "clientIds")) || "[]"
      );

      // Start a Redis transaction
      const multi = client.multi();

      // Delete app clients
      for (const clientId of appClientIds) {
        multi.del(`app:client:${clientId}`);
      }

      // Delete the app
      multi.del(`app:${appId}`);

      // Update developer's app list
      multi.hGet(`developer:profile:${developerId}`, "appIds");

      // Execute the transaction
      const results = await multi.exec();

      // Process the results of the transaction
      const developerAppIds = JSON.parse(results[results.length - 1] || "[]");
      const updatedDeveloperAppIds = developerAppIds.filter(
        (id) => id !== appId
      );

      if (developerAppIds.length !== updatedDeveloperAppIds.length) {
        await client.hSet(
          `developer:profile:${developerId}`,
          "appIds",
          JSON.stringify(updatedDeveloperAppIds)
        );
      }

      res
        .status(200)
        .json({ success: true, message: "App deleted successfully." });
    } catch (error) {
      console.log("Error deleting app:", error);
      res.status(500).json({
        success: false,
        error: "Something went wrong. Please try again.",
      });
    }
  }
);

// APP CLIENT APIS
router.get(
  "/api/app/clients",
  [query("appId").notEmpty().withMessage("App ID is required.")],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res
        .status(400)
        .json({ success: false, error: errors.array()[0].msg });
    }

    try {
      const { developerId } = req;
      const { appId } = req.query;

      // Fetch app details
      const [clientIds, appDeveloperId] = await client.hmGet(`app:${appId}`, [
        "clientIds",
        "developerId",
      ]);

      if (appDeveloperId !== developerId) {
        return res
          .status(403)
          .json({ success: false, error: "Access denied." });
      }

      const appClientIds = JSON.parse(clientIds || "[]");

      // Fetch all clients data using auto-pipelining
      const clientDataPromises = appClientIds.map((clientId) =>
        client.hGetAll(`app:client:${clientId}`)
      );

      const clientsData = await Promise.all(clientDataPromises);

      // Process clients data
      const appClients = clientsData
        .map((data, index) => {
          if (Object.keys(data).length === 0) {
            console.log(`No data found for client ${appClientIds[index]}`);
            return null;
          }

          return {
            id: appClientIds[index],
            type: data.type,
            createdAt: data.createdAt,
            name: data.name,
            jsOrigins: JSON.parse(data.jsOrigins || "[]"),
            redirectUris: JSON.parse(data.redirectUris || "[]"),
            secret: data.secret,
            secretCreatedAt: data.secretCreatedAt,
            userLogins: data.userLogins,
          };
        })
        .filter((client) => client !== null);
      res.status(200).json({ success: true, data: { appClients } });
    } catch (error) {
      console.log("Error fetching app clients:", error);
      res.status(500).json({
        success: false,
        error: "Something went wrong. Please try again.",
      });
    }
  }
);
router.post(
  "/api/app/client",
  [
    query("appId").notEmpty().withMessage("App ID is required."),
    body("name").notEmpty().withMessage("Client name can't be empty."),
    body("type").notEmpty().withMessage("Client type is required."),
    body("jsOrigins")
      .isArray()
      .withMessage("JavaScript Origins must be an array."),
    body("redirectUris")
      .isArray()
      .withMessage("Redirect URIs must be an array."),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res
        .status(400)
        .json({ success: false, error: errors.array()[0].msg });
    }

    try {
      const { developerId } = req;
      const { appId } = req.query;
      const { name, type, jsOrigins, redirectUris } = req.body;

      // Validate jsOrigins and redirectUris
      const jsOriginsValidation = validateAuthorizedJSOrigins(jsOrigins);
      const redirectUrisValidation =
        validateAuthorizedRedirectURIs(redirectUris);

      if (jsOriginsValidation !== true) {
        return res
          .status(400)
          .json({ success: false, error: jsOriginsValidation });
      }
      if (redirectUrisValidation !== true) {
        return res
          .status(400)
          .json({ success: false, error: redirectUrisValidation });
      }

      // Check app ownership
      const appDeveloperId = await client.hGet(`app:${appId}`, "developerId");
      if (appDeveloperId !== developerId) {
        return res
          .status(403)
          .json({ success: false, error: "Access denied." });
      }

      const appClientId = generateId("appClientId");
      const appClient = {
        type,
        createdAt: new Date().toISOString(),
        name,
        jsOrigins: JSON.stringify(jsOrigins),
        redirectUris: JSON.stringify(redirectUris),
        secret: generateId("appClientSecret"),
        secretCreatedAt: new Date().toISOString(),
        userLogins: "0",
        appId,
        developerId,
      };

      // Use a transaction to ensure atomicity
      const multi = client.multi();
      multi.hSet(`app:client:${appClientId}`, appClient);
      multi.hGet(`app:${appId}`, "clientIds");

      const results = await multi.exec();

      if (!results || results.length !== 2) {
        throw new Error("Transaction failed");
      }

      const [, existingClientIdsString] = results;
      let clientIds = existingClientIdsString
        ? JSON.parse(existingClientIdsString)
        : [];

      if (!Array.isArray(clientIds)) {
        clientIds = [];
      }

      clientIds.push(appClientId);

      await client.hSet(`app:${appId}`, "clientIds", JSON.stringify(clientIds));

      res.status(201).json({
        success: true,
        message: "Client created successfully",
        data: { clientId: appClientId },
      });
    } catch (error) {
      console.log("Error creating client:", error);
      res.status(500).json({
        success: false,
        error: "Something went wrong. Please try again.",
      });
    }
  }
);
router.put(
  "/api/app/client",
  [
    query("appClientId").notEmpty().withMessage("App Client ID is required."),
    body("name").notEmpty().withMessage("Client name can't be empty."),
    body("jsOrigins")
      .isArray()
      .withMessage("JavaScript Origins must be an array."),
    body("redirectUris")
      .isArray()
      .withMessage("Redirect URIs must be an array."),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res
        .status(400)
        .json({ success: false, error: errors.array()[0].msg });
    }

    try {
      const { developerId } = req;
      const { appClientId } = req.query;
      const { name, jsOrigins, redirectUris } = req.body;

      // Validate jsOrigins and redirectUris
      const jsOriginsValidation = validateAuthorizedJSOrigins(jsOrigins);
      const redirectUrisValidation =
        validateAuthorizedRedirectURIs(redirectUris);

      if (jsOriginsValidation !== true) {
        return res
          .status(400)
          .json({ success: false, error: jsOriginsValidation });
      }
      if (redirectUrisValidation !== true) {
        return res
          .status(400)
          .json({ success: false, error: redirectUrisValidation });
      }

      // Check app client ownership
      const appClientDeveloperId = await client.hGet(
        `app:client:${appClientId}`,
        "developerId"
      );
      if (appClientDeveloperId !== developerId) {
        return res
          .status(403)
          .json({ success: false, error: "Access denied." });
      }

      // Update app client
      const updateData = {
        name,
        jsOrigins: JSON.stringify(jsOrigins),
        redirectUris: JSON.stringify(redirectUris),
      };

      await client.hSet(`app:client:${appClientId}`, updateData);

      res
        .status(200)
        .json({ success: true, message: "App Client updated successfully" });
    } catch (error) {
      console.log("Error updating app client:", error);
      res.status(500).json({
        success: false,
        error: "Something went wrong. Please try again.",
      });
    }
  }
);
router.delete(
  "/api/app/client",
  [
    query("appId").notEmpty().withMessage("App ID is required."),
    query("appClientId").notEmpty().withMessage("App Client ID is required."),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res
        .status(400)
        .json({ success: false, error: errors.array()[0].msg });
    }

    try {
      const { developerId } = req;
      const { appId, appClientId } = req.query;

      // Check client ownership
      const appClientDeveloperId = await client.hGet(
        `app:client:${appClientId}`,
        "developerId"
      );
      if (appClientDeveloperId !== developerId) {
        return res
          .status(403)
          .json({ success: false, error: "Access denied." });
      }

      // Use auto-pipelining for Redis operations
      await client.del(`app:client:${appClientId}`);
      const appClientIdsString = await client.hGet(`app:${appId}`, "clientIds");

      // Update the app's client list
      let appClientIds = JSON.parse(appClientIdsString || "[]");
      appClientIds = appClientIds.filter((id) => id !== appClientId);

      await client.hSet(
        `app:${appId}`,
        "clientIds",
        JSON.stringify(appClientIds)
      );

      res
        .status(200)
        .json({ success: true, message: "Client deleted successfully." });
    } catch (error) {
      console.log("Error deleting client:", error);
      res.status(500).json({
        success: false,
        error: "Something went wrong. Please try again.",
      });
    }
  }
);

// DEVELOPER AUTH ROUTES
// Send OTP (for both signup and login)
router.post(
  "/api/developer/otp/send",
  otpLimiter,
  [body("email").isEmail().withMessage("Please enter a valid email address")],
  async (req, res) => {
    if (!validationResult(req).isEmpty()) {
      return res
        .status(400)
        .json({ success: false, error: validationResult(req).array()[0].msg });
    }

    const { email } = req.body;

    try {
      const otp = crypto.randomInt(100000, 999999).toString();
      const otpExpiry = Date.now() + 10 * 60 * 1000; // 10 minutes from now

      await client.setEx(
        `developer:otp:${email}`,
        600,
        JSON.stringify({ otp, otpExpiry })
      );

      await sendOTP(email, otp);

      res.status(200).json({ success: true, message: "OTP sent successfully" });
    } catch (error) {
      console.log("OTP send error:", error);
      res.status(500).json({
        success: false,
        error: "Failed to send OTP. Please try again.",
      });
    }
  }
);

// Verify OTP (handles both signup and login)
router.post(
  "/api/developer/otp/verify",
  [
    body("email").isEmail().withMessage("Please enter a valid email address"),
    body("otp").isLength({ min: 6, max: 6 }),
  ],
  async (req, res) => {
    if (!validationResult(req).isEmpty()) {
      return res
        .status(400)
        .json({ success: false, error: validationResult(req).array()[0].msg });
    }

    const { email, otp } = req.body;

    try {
      const storedOtpData = await client.get(`developer:otp:${email}`);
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
      let developerId = await client.hGet("developer:email:developerId", email);
      let sessionId;
      let isNewAccount = false;

      if (developerId) {
        // Login
        sessionId = generateId("developerSessionId");
        const session = {
          developerId,
          deviceIdentifier: req.headers["user-agent"] || "unknown",
          sessionStartedAt: now,
          sessionLastActiveAt: now,
        };

        await client.hSet(`developer:session:${sessionId}`, session);
        let sessions = JSON.parse(
          (await client.hGet(`developer:profile:${developerId}`, "sessions")) ||
            "[]"
        );
        sessions.push(sessionId);
        await client.hSet(
          `developer:profile:${developerId}`,
          "sessions",
          JSON.stringify(sessions)
        );
        await client.hSet(`developer:profile:${developerId}`, "lastLogin", now);
      } else {
        // Signup
        developerId = generateId("developerId");
        isNewAccount = true;
        const developerData = {
          email,
          emailVerified: "true",
          firstSignedUp: now,
          lastLogin: now,
          accountStatus: "active",
          plan: "free",
          sessions: "[]",
          userLogins: "0",
        };

        await client.hSet(`developer:profile:${developerId}`, developerData);
        await client.hSet("developer:email:developerId", email, developerId);

        sessionId = generateId("developerSessionId");
        const session = {
          developerId,
          deviceIdentifier: req.headers["user-agent"] || "unknown",
          sessionStartedAt: now,
          sessionLastActiveAt: now,
        };

        await client.hSet(`developer:session:${sessionId}`, session);
        await client.hSet(
          `developer:profile:${developerId}`,
          "sessions",
          JSON.stringify([sessionId])
        );
      }

      await client.del(`developer:otp:${email}`);

      res.cookie("developerSessionId", sessionId, {
        maxAge: 400 * 24 * 60 * 60 * 1000, // 400 days
        secure: true,
        httpOnly: true,
        sameSite: "strict",
      });

      res.status(200).json({
        success: true,
        message: "OTP verified successfully",
        data: { developerId, sessionId, isNewAccount },
      });
    } catch (error) {
      console.log("OTP verification error:", error);
      res.status(500).json({
        success: false,
        error: "Verification failed. Please try again.",
      });
    }
  }
);

router.post("/api/developer/logout", async (req, res) => {
  const developerId = req.developerId;
  const developerSessionId = req.developerSessionId;
  const logoutType = req.body.logoutType || "current";
  try {
    const sessionsKey = `developer:profile:${developerId}`;
    const sessionsString = await client.hGet(sessionsKey, "sessions");
    let sessions = sessionsString ? JSON.parse(sessionsString) : [];

    if (logoutType === "all") {
      await Promise.all(
        sessions.map((sessionId) =>
          client.del(`developer:session:${sessionId}`)
        )
      );
      sessions = [];
    } else {
      const sessionIndex = sessions.indexOf(developerSessionId);
      if (sessionIndex !== -1) {
        sessions.splice(sessionIndex, 1);
      }
      await client.del(`developer:session:${developerSessionId}`);
    }

    await client.hSet(sessionsKey, "sessions", JSON.stringify(sessions));

    res.clearCookie("developerSessionId", {
      httpOnly: true,
      secure: true,
      sameSite: "strict",
    });

    res.status(200).json({
      success: true,
      message:
        logoutType === "all"
          ? "Logged out from all sessions including the current one."
          : "Logged out successfully.",
    });
  } catch (error) {
    console.log(`Error during logout (${logoutType}):`, error);
    res.status(500).json({
      success: false,
      error: `Error during logout from ${
        logoutType === "all" ? "all sessions" : "current session"
      }`,
    });
  }
});

// FUNCTIONS
const sendFile = (res, relativePath) => {
  const filePath = path.join(
    __dirname,
    "../../",
    "public",
    "developer",
    ...relativePath.split("/")
  );
  res.sendFile(filePath);
};

const safeStringify = (value) => {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number") return value.toString();
  if (typeof value === "boolean") return value.toString();
  try {
    return JSON.stringify(value);
  } catch (error) {
    console.error("Error stringifying value:", error);
    return "";
  }
};

// Helper functions for validation
function isValidEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

function isValidDomain(domain) {
  const domainRegex = /^([a-z0-9]+(-[a-z0-9]+)*\.)+[a-z]{2,}$/i;
  return domainRegex.test(domain);
}

// Custom validator for arrays of emails or domains
function validateArrayOf(type) {
  return function (value) {
    if (!Array.isArray(value)) {
      throw new Error(`${type} must be an array`);
    }

    const invalidItems = value.filter((item) =>
      type === "email" ? !isValidEmail(item) : !isValidDomain(item)
    );

    if (invalidItems.length > 0) {
      throw new Error(`Invalid ${type}s: ${invalidItems.join(", ")}`);
    }

    return true;
  };
}

function isValidLink(input) {
  if (!input || input.trim() === "") {
    return true;
  }

  try {
    const url = new URL(input);

    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      /^(?:(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}|localhost)$/.test(
        url.hostname
      ) &&
      (url.hostname === "localhost" || !url.port || !isNaN(Number(url.port)))
    );
  } catch (error) {
    return false;
  }
}

function validateAuthorizedJSOrigins(origins) {
  if (!Array.isArray(origins)) {
    return "Input must be an array of JavaScript origins";
  }

  const ORIGIN_PATTERN =
    /^https?:\/\/(?:localhost(?::\d+)?|[a-z0-9]+(?:[\-\.]{1}[a-z0-9]+)*\.[a-z]{2,}(?::\d{1,5})?)$/i;

  for (const origin of origins) {
    if (typeof origin !== "string") {
      return `Invalid input: ${origin}. All items must be strings.`;
    }
    if (origin.trim() === "") {
      return "Origin cannot be empty.";
    }
    if (!ORIGIN_PATTERN.test(origin)) {
      return `Invalid JavaScript Origin format: ${origin}. Example: https://example.com`;
    }
  }

  return true;
}

function validateAuthorizedRedirectURIs(uris) {
  if (!Array.isArray(uris)) {
    return "Input must be an array of redirect URIs";
  }

  const REDIRECT_URI_PATTERN =
    /^https?:\/\/(?:localhost(?::\d+)?|[a-z0-9]+(?:[\-\.]{1}[a-z0-9]+)*\.[a-z]{2,}(?::\d{1,5})?)(?:\/[a-zA-Z0-9\-\._~:\/?#\[\]@!$&'()*+,;=]*)(?:\?[a-zA-Z0-9\-\._~%\/?&=+;,]*)?$/i;

  for (const uri of uris) {
    if (typeof uri !== "string") {
      return `Invalid input: ${uri}. All items must be strings.`;
    }
    if (uri.trim() === "") {
      return "Redirect URI cannot be empty.";
    }
    if (!REDIRECT_URI_PATTERN.test(uri)) {
      return `Invalid redirect URI format: ${uri}. Example: https://example.com/callback`;
    }
    if (uri.includes("#")) {
      return `Invalid redirect URI format: ${uri}. Fragments are not allowed. Example: http://example.com/callback`;
    }
  }

  return true;
}

function generateId(type) {
  const ID_CONFIGS = {
    developerId: { prefix: "dev", length: 26 },
    appId: { prefix: "app", length: 26 },
    appClientId: { prefix: "cid", length: 26 },
    appClientSecret: { prefix: "cse", length: 26 },
    developerSessionId: { prefix: "dsid", length: 26 },
  };
  const ALPHABET =
    "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

  const config = ID_CONFIGS[type];

  if (!config) {
    throw new Error(`Invalid ID type: ${type}`);
  }

  const { prefix, length } = config;
  const nanoid = customAlphabet(ALPHABET, length);

  return `${prefix}_${nanoid()}`;
}

async function sendOTP(email, otp) {
  try {
    // Send OTP via email using Resend
    const { error } = await resend.emails.send({
      from: "Authnest Security <verify@mail.authnest.com>",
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
      console.error("Error sending email:", error);
      throw new Error("Failed to send OTP email");
    }

    return { otpSent: true };
  } catch (error) {
    console.error("Error in sendOTP:", error);
    throw new Error("Failed to send OTP");
  }
}

// At the end of the file
const errorHandler = (err, req, res, next) => {
  console.log(err.stack);
  res.status(500).json({ success: false, error: "Something went wrong" });
};

router.use(errorHandler);

// Paddle webhook route
router.post(
  "/webhook",
  express.raw({ type: "application/json" }),
  async (req, res) => {
    const signature = req.headers["paddle-signature"] || "";
    const rawBody = req.body;

    try {
      if (!signature || !rawBody) {
        console.error("Signature or request body missing");
        return res
          .status(400)
          .json({ success: false, error: "Invalid request" });
      }

      const eventData = paddle.webhooks.unmarshal(
        rawBody,
        PADDLE_WEBHOOK_SECRET,
        signature
      );
      console.log("Webhook event data:", JSON.stringify(eventData, null, 2));
      console.log(eventData);

      if (
        eventData.eventType === EventName.SubscriptionCreated ||
        eventData.eventType === EventName.SubscriptionUpdated
      ) {
        const {
          id: subscriptionId,
          status,
          customerId,
          nextBilledAt,
          items,
          currencyCode,
          collectionMode,
          scheduledChange,
          customData,
        } = eventData.data;

        console.log("Extracted data:", {
          subscriptionId,
          status,
          customerId,
          nextBilledAt,
          items,
          currencyCode,
          collectionMode,
          scheduledChange,
          customData,
        });

        const developerId = customData?.developerId;

        if (!developerId) {
          console.error("Developer ID not found in custom data");
          return res
            .status(400)
            .json({ success: false, error: "Developer ID not found" });
        }

        // Calculate total quantity and extract product IDs
        const totalQuantity = items.reduce(
          (sum, item) => sum + item.quantity,
          0
        );
        const productIds = items.map((item) => item.product.id);

        // Store all billing info in a single hash
        const billingKey = `developer:billing:${developerId}`;
        await client.HSET(billingKey, {
          subscriptionId: safeStringify(subscriptionId),
          customerId: safeStringify(customerId),
          developerId: safeStringify(developerId),
          status: safeStringify(status),
          nextBilledAt: safeStringify(nextBilledAt),
          lastUpdated: safeStringify(eventData.occurredAt),
          totalQuantity: safeStringify(totalQuantity),
          productIds: safeStringify(productIds),
          currencyCode: safeStringify(currencyCode),
          collectionMode: safeStringify(collectionMode),
          scheduledChange: safeStringify(scheduledChange),
        });

        const plan = ["active", "trialing", "past_due"].includes(status)
          ? "pro"
          : "free";

        // Get userLogins from developer profile
        const userLoginsStr = await client.HGET(
          `developer:profile:${developerId}`,
          "userLogins"
        );
        const userLogins = parseInt(userLoginsStr || "0", 10);

        let accountStatus;
        if (plan === "pro") {
          accountStatus = "active";
        } else {
          accountStatus = userLogins <= 1000 ? "active" : "paused";
        }

        // Update the plan and accountStatus in the developer profile
        await client.HSET(`developer:profile:${developerId}`, {
          plan,
          accountStatus,
        });

        console.log(
          `Subscription update processed for developer: ${developerId}. Plan: ${plan}, Account Status: ${accountStatus}`
        );
      } else {
        console.log("Unhandled event type:", eventData.eventType);
        res
          .status(200)
          .json({ success: true, message: "Unhandled event type" });
      }

      res
        .status(200)
        .json({ success: true, message: "Webhook processed successfully" });
    } catch (error) {
      console.error("Error processing webhook:", error);
      console.error("Error details:", error.stack);
      res
        .status(500)
        .json({ success: false, error: "Error processing webhook" });
    }
  }
);

export default router;
