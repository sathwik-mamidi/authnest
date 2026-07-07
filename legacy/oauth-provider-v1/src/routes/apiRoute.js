"use strict";
import express from "express";
const router = express.Router();
import path from "path";
import { fileURLToPath } from "url";
import jwt from "jsonwebtoken";
import { createPublicKey, createHash } from "crypto";
import { exportJWK } from "jose";
import { customAlphabet } from "nanoid";
import { body, query, validationResult, checkSchema } from "express-validator";
import winston from "winston";
import rateLimit from "express-rate-limit";

import { client } from "../../index.js";

router.use(express.json());
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const privateKeyPem = process.env.PRIVATE_KEY_PEM;
const publicKeyPem = process.env.PUBLIC_KEY_PEM;
const keyId = process.env.KEY_ID;

let keystore = [];

// Configure logging
const logger = winston.createLogger({
  level: "info",
  format: winston.format.json(),
  transports: [
    new winston.transports.File({ filename: "error.log", level: "error" }),
    new winston.transports.File({ filename: "combined.log" }),
  ],
});

// Check if required environment variables are set
if (!privateKeyPem || !publicKeyPem || !keyId) {
  throw new Error("Missing required environment variables");
}

// Helper function to fetch profile fields
async function fetchProfileFields(clientId) {
  const appId = await client.hGet(`app:client:${clientId}`, "appId");
  const profileFieldsString = await client.hGet(
    `app:${appId}`,
    "profileFields"
  );
  return JSON.parse(profileFieldsString || "[]");
}

async function initKeyStore() {
  try {
    const keyObject = createPublicKey(publicKeyPem);
    const jwk = await exportJWK(keyObject);

    jwk.kid = keyId;
    jwk.use = "sig";
    jwk.alg = "RS256";

    keystore.push(jwk);
  } catch (error) {
    console.error("Error importing key:", error);
  }
}

initKeyStore();
router.get("/.well-known/jwks.json", (req, res) => {
  res.status(200).json({ keys: keystore });
});

// Middleware to extract and validate the access token
const validateAccessToken = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    return res.status(401).json({
      error: "invalid_token",
      error_description: "Missing or invalid Authorization header",
    });
  }

  const accessToken = authHeader.split(" ")[1];

  try {
    const accessTokenClaimsString = await client.get(
      `accessToken:claims:${accessToken}`
    );
    if (!accessTokenClaimsString) {
      return res.status(401).json({
        error: "invalid_token",
        error_description: "The access token is invalid or has expired",
      });
    }

    const accessTokenClaims = JSON.parse(accessTokenClaimsString);

    // Check if the token has expired
    if (accessTokenClaims.exp < Math.floor(Date.now() / 1000)) {
      return res.status(401).json({
        error: "invalid_token",
        error_description: "The access token has expired",
      });
    }

    req.accessTokenClaims = accessTokenClaims;
    next();
  } catch (error) {
    console.error("Error validating access token:", error);
    return res.status(500).json({
      error: "server_error",
      error_description: "An unexpected error occurred",
    });
  }
};

router.get("/", (req, res) => {
  res.json({});
});

// Helper function to fetch user data
async function fetchUserData(userId) {
  const userEmailAccountsString = await client.hGet(
    `user:profile:${userId}`,
    "emailAccounts"
  );
  return JSON.parse(userEmailAccountsString || "[]");
}

// Middleware to validate client
async function validateClient(clientId, clientSecret) {
  const appClientExists = await client.exists(`app:client:${clientId}`);
  if (!appClientExists) {
    throw new Error("Invalid client_id");
  }

  const storedSecret = await client.hGet(`app:client:${clientId}`, "secret");
  if (storedSecret !== clientSecret) {
    throw new Error("Invalid client_secret");
  }

  // Fetch developerId associated with the clientId
  const developerId = await client.hGet(
    `app:client:${clientId}`,
    "developerId"
  );
  if (!developerId) {
    throw new Error("Developer not found");
  }

  // Fetch developer account status to check if it's active
  const developerAccountStatus = await client.hGet(
    `developer:profile:${developerId}`,
    "accountStatus"
  );
  if (developerAccountStatus !== "active") {
    throw new Error("Developer account is not active");
  }
}

// Apply rate limiting to sensitive endpoints
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  message: "Too many requests from this IP, please try again later",
  keyGenerator: (req) => {
    // Use Cloudflare's CF-Connecting-IP header if available
    return req.headers["cf-connecting-ip"] || req.realIP;
  },
});

router.use("/oauth2/token", limiter);
router.use("/oauth2/introspect", limiter);
router.use("/oauth2/revoke", limiter);

const tokenValidationSchema = {
  grant_type: {
    in: ["body"],
    isIn: {
      options: [["authorization_code", "refresh_token"]],
      errorMessage: "Invalid grant_type",
    },
  },
  client_id: {
    in: ["body"],
    notEmpty: {
      errorMessage: "client_id is required",
    },
  },
  client_secret: {
    in: ["body"],
    notEmpty: {
      errorMessage: "client_secret is required",
    },
  },
  code: {
    in: ["body"],
    optional: true,
    notEmpty: {
      errorMessage: "code is required for authorization_code grant",
    },
  },
  redirect_uri: {
    in: ["body"],
    optional: true,
    custom: {
      options: (value) => {
        if (!value) return false;
        try {
          new URL(value);
          return true;
        } catch (error) {
          return false;
        }
      },
      errorMessage: "Invalid redirect_uri",
    },
  },
  refresh_token: {
    in: ["body"],
    optional: true,
    notEmpty: {
      errorMessage: "refresh_token is required for refresh_token grant",
    },
  },
};

router.post(
  "/oauth2/token",
  checkSchema(tokenValidationSchema),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const {
        grant_type: grantType,
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: redirectUri,
        refresh_token: refreshToken,
      } = req.body;

      // Validate client
      await validateClient(clientId, clientSecret);

      let authRequestPayload, userId, userEmailAccount, appProfileFields;

      if (grantType === "authorization_code") {
        // Validate redirect URI
        const redirectUrisString = await client.hGet(
          `app:client:${clientId}`,
          "redirectUris"
        );
        const redirectUris = JSON.parse(redirectUrisString) || [];
        if (!redirectUris.includes(redirectUri)) {
          return res.status(400).json({
            error: "invalid_request",
            error_description: "Invalid redirect_uri",
          });
        }

        // Get auth request payload
        const authRequestPayloadString = await client.hGet(
          "api:code:authRequestPayload",
          code
        );
        if (!authRequestPayloadString) {
          return res.status(400).json({
            error: "invalid_grant",
            error_description: "The authorization code is invalid or expired",
          });
        }
        authRequestPayload = JSON.parse(authRequestPayloadString);

        // Get user data
        userId = await client.hGet(
          "user:email:userId",
          authRequestPayload.userSelectedEmailId
        );
        const userEmailAccounts = await fetchUserData(userId);
        userEmailAccount = userEmailAccounts.find(
          (account) => account.email === authRequestPayload.userSelectedEmailId
        );

        // Update authorized hosts
        if (userEmailAccount) {
          userEmailAccount.authorizedHosts =
            userEmailAccount.authorizedHosts || {};
          const url = new URL(redirectUri);
          userEmailAccount.authorizedHosts[url.host] = new Date().toISOString();
          await client.hSet(
            `user:profile:${userId}`,
            "emailAccounts",
            JSON.stringify(userEmailAccounts)
          );
        }

        // Delete used code
        await client.hDel("api:code:authRequestPayload", code);

        // Fetch app profile fields
        appProfileFields = await fetchProfileFields(clientId);
      } else if (grantType === "refresh_token") {
        // Get auth request payload from refresh token
        const authRequestPayloadString = await client.hGet(
          "api:refreshToken:authRequestPayload",
          refreshToken
        );
        if (!authRequestPayloadString) {
          return res.status(400).json({
            error: "invalid_grant",
            error_description: "The refresh token is invalid or expired",
          });
        }
        authRequestPayload = JSON.parse(authRequestPayloadString);

        // Get user data
        userId = await client.hGet(
          "user:email:userId",
          authRequestPayload.userSelectedEmailId
        );
        const userEmailAccounts = await fetchUserData(userId);
        userEmailAccount = userEmailAccounts.find(
          (userEmailAccount) =>
            userEmailAccount.email === authRequestPayload.userSelectedEmailId
        );

        // Fetch app profile fields
        appProfileFields = await fetchProfileFields(clientId);
      }

      // Generate tokens
      const accessToken = generateId("accessToken");
      const accessTokenClaims = {
        iss: "https://authnest.com",
        azp: authRequestPayload.clientId,
        aud: authRequestPayload.clientId,
        sub: authRequestPayload.userId,
        scope: authRequestPayload.scope,
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 3600,
      };

      // Add email claim if 'email' scope is present
      if (authRequestPayload.scope.includes("email")) {
        accessTokenClaims.email = authRequestPayload.userSelectedEmailId;
        accessTokenClaims.email_verified = userEmailAccount
          ? userEmailAccount.emailVerified === "true"
          : false;
      }

      // Add profile fields if 'profile' scope is present
      if (authRequestPayload.scope.includes("profile")) {
        appProfileFields.forEach((field) => {
          if (field.checked) {
            const snakeCaseFieldName = camelToSnakeCase(field.name);
            accessTokenClaims[snakeCaseFieldName] = userEmailAccount
              ? userEmailAccount[field.name]
              : undefined;
          }
        });
      }

      const atHash = createAtHash(accessToken);
      const idTokenClaims = {
        iss: "https://authnest.com",
        azp: authRequestPayload.clientId,
        aud: authRequestPayload.clientId,
        sub: authRequestPayload.userId,
        at_hash: atHash,
        nonce: authRequestPayload.nonce,
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 3600,
      };

      // Add email claim if 'email' scope is present
      if (authRequestPayload.scope.includes("email")) {
        idTokenClaims.email = authRequestPayload.userSelectedEmailId;
        idTokenClaims.email_verified = userEmailAccount
          ? userEmailAccount.emailVerified === "true"
          : false;
      }

      // Add profile fields if 'profile' scope is present
      if (authRequestPayload.scope.includes("profile")) {
        appProfileFields.forEach((field) => {
          if (field.checked) {
            const snakeCaseFieldName = camelToSnakeCase(field.name);
            idTokenClaims[snakeCaseFieldName] = userEmailAccount
              ? userEmailAccount[field.name]
              : undefined;
          }
        });
      }

      const idToken = jwt.sign(idTokenClaims, privateKeyPem, {
        algorithm: "RS256",
        header: { kid: keyId },
      });

      // Store access token
      await client.set(
        `accessToken:claims:${accessToken}`,
        JSON.stringify(accessTokenClaims),
        { EX: 3600 }
      );

      // Prepare response
      const response = {
        access_token: accessToken,
        id_token: idToken,
        expires_in: 3600,
        token_type: "Bearer",
        scope: authRequestPayload.scope,
      };

      // Handle refresh token
      if (authRequestPayload.scope.includes("offline")) {
        const newRefreshToken = generateId("refreshToken");
        await client.hSet(
          "api:refreshToken:authRequestPayload",
          newRefreshToken,
          JSON.stringify(authRequestPayload)
        );
        response.refresh_token = newRefreshToken;
      }

      // Send the response
      res.json(response);

      // Increment user login counts only for authorization_code grant type
      // This is done after sending the response to improve response time
      if (grantType === "authorization_code") {
        try {
          const appId = await client.hGet(`app:client:${clientId}`, "appId");
          const developerId = await client.hGet(
            `app:client:${clientId}`,
            "developerId"
          );

          await Promise.all([
            client.hIncrBy(`app:client:${clientId}`, "userLogins", 1),
            client.hIncrBy(`app:${appId}`, "userLogins", 1),
            client.hIncrBy(`developer:profile:${developerId}`, "userLogins", 1),
          ]);
        } catch (error) {
          console.error("Error incrementing user login counts:", error);
          // Note: We don't send this error to the client as the response has already been sent
        }
      }
    } catch (error) {
      console.error("Error in /oauth2/token:", error);
      return res.status(500).json({
        error: "server_error",
        error_description: "An unexpected error occurred",
      });
    }
  }
);

// Helper function to convert camelCase to snake_case
function camelToSnakeCase(str) {
  return str.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

router.post(
  "/oauth2/introspect",
  [
    body("token").notEmpty().withMessage("token is required"),
    body("token_type_hint")
      .optional()
      .isIn(["access_token"])
      .withMessage("Invalid token_type_hint"),
    body("client_id").notEmpty().withMessage("client_id is required"),
    body("client_secret").notEmpty().withMessage("client_secret is required"),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const {
        token,
        client_id: clientId,
        client_secret: clientSecret,
      } = req.body;

      // Validate client
      await validateClient(clientId, clientSecret);

      const accessTokenClaimsString = await client.get(
        `accessToken:claims:${token}`
      );

      if (accessTokenClaimsString) {
        const accessTokenClaims = JSON.parse(accessTokenClaimsString);

        // Check if the token is expired
        if (accessTokenClaims.exp < Math.floor(Date.now() / 1000)) {
          return res.json({
            active: false,
          });
        }

        // Prepare the response object
        const response = {
          active: true,
          scope: accessTokenClaims.scope,
          client_id: accessTokenClaims.azp,
          token_type: "Bearer",
          exp: accessTokenClaims.exp,
          iat: accessTokenClaims.iat,
          sub: accessTokenClaims.sub,
          aud: accessTokenClaims.aud,
          iss: accessTokenClaims.iss,
        };

        // Include email-related claims if present
        if (accessTokenClaims.email) {
          response.username = accessTokenClaims.email;
          response.email = accessTokenClaims.email;
          response.email_verified = accessTokenClaims.email_verified;
        }

        // Include profile fields if present
        const profileFields = [
          "name",
          "first_name",
          "middle_name",
          "last_name",
          "preferred_username",
          "picture",
          "gender",
          "birthdate",
          "locale",
          "updated_at",
          "zoneinfo",
        ];
        profileFields.forEach((field) => {
          if (accessTokenClaims[field] !== undefined) {
            response[field] = accessTokenClaims[field];
          }
        });

        // Include any custom profile fields
        Object.keys(accessTokenClaims).forEach((key) => {
          if (
            !response.hasOwnProperty(key) &&
            !["iss", "sub", "aud", "exp", "iat", "azp", "scope"].includes(key)
          ) {
            response[key] = accessTokenClaims[key];
          }
        });

        return res.json(response);
      } else {
        return res.json({
          active: false,
        });
      }
    } catch (error) {
      console.error("Error in /oauth2/introspect:", error);
      return res.status(500).json({
        error: "server_error",
        error_description: "An unexpected error occurred",
      });
    }
  }
);

router.get("/oauth2/userinfo", validateAccessToken, async (req, res) => {
  try {
    const { accessTokenClaims } = req;

    // Start with the standard claims
    const userinfo = {
      sub: accessTokenClaims.sub,
      iss: accessTokenClaims.iss,
      aud: accessTokenClaims.aud,
    };

    // Include email-related claims if present in the access token
    if (accessTokenClaims.scope.includes("email")) {
      userinfo.email = accessTokenClaims.email;
      userinfo.email_verified = accessTokenClaims.email_verified;
    }

    // Include profile claims if the 'profile' scope was requested
    if (accessTokenClaims.scope.includes("profile")) {
      const profileFields = [
        "name",
        "first_name",
        "middle_name",
        "last_name",
        "preferred_username",
        "picture",
        "gender",
        "birthdate",
        "locale",
        "updated_at",
        "zoneinfo",
      ];

      profileFields.forEach((field) => {
        if (accessTokenClaims[field] !== undefined) {
          userinfo[field] = accessTokenClaims[field];
        }
      });
    }

    // Include any custom profile fields
    Object.keys(accessTokenClaims).forEach((key) => {
      if (
        !userinfo.hasOwnProperty(key) &&
        !["iss", "sub", "aud", "exp", "iat", "azp", "scope"].includes(key)
      ) {
        userinfo[key] = accessTokenClaims[key];
      }
    });

    res.json(userinfo);
  } catch (error) {
    console.error("Error in /oauth2/userinfo:", error);
    res.status(500).json({
      error: "server_error",
      error_description: "An unexpected error occurred",
    });
  }
});

router.get(
  "/oauth2/tokeninfo",
  [
    query("access_token").optional().isString(),
    query("id_token").optional().isString(),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { access_token: accessToken, id_token: idToken } = req.query;

    if (!accessToken && !idToken) {
      return res.status(400).json({
        error: "invalid_request",
        error_description: "Either access_token or id_token is required",
      });
    }

    try {
      let tokenInfo = {};
      let accessTokenClaims = {};
      let idTokenClaims = {};

      // Handle access token
      if (accessToken) {
        const accessTokenClaimsString = await client.get(
          `accessToken:claims:${accessToken}`
        );
        if (!accessTokenClaimsString) {
          return res.status(400).json({
            error: "invalid_token",
            error_description: "Access token is invalid or expired",
          });
        }
        accessTokenClaims = JSON.parse(accessTokenClaimsString);
        tokenInfo = {
          iss: accessTokenClaims.iss,
          azp: accessTokenClaims.azp,
          aud: accessTokenClaims.aud,
          sub: accessTokenClaims.sub,
          scope: accessTokenClaims.scope,
          exp: accessTokenClaims.exp.toString(),
          iat: accessTokenClaims.iat.toString(),
          expires_in: Math.floor(
            (accessTokenClaims.exp * 1000 - Date.now()) / 1000
          ).toString(),
        };

        // Include email claims if present
        if (accessTokenClaims.email) {
          tokenInfo.email = accessTokenClaims.email;
          tokenInfo.email_verified =
            accessTokenClaims.email_verified.toString();
        }

        // Include profile claims if present
        const profileFields = [
          "name",
          "first_name",
          "middle_name",
          "last_name",
          "preferred_username",
          "picture",
          "gender",
          "birthdate",
          "locale",
          "updated_at",
          "zoneinfo",
        ];
        profileFields.forEach((field) => {
          if (accessTokenClaims[field] !== undefined) {
            tokenInfo[field] = accessTokenClaims[field];
          }
        });

        // Include any custom claims
        Object.keys(accessTokenClaims).forEach((key) => {
          if (
            !tokenInfo.hasOwnProperty(key) &&
            !["iss", "sub", "aud", "exp", "iat", "azp", "scope"].includes(key)
          ) {
            tokenInfo[key] = accessTokenClaims[key];
          }
        });
      }

      // Handle ID token
      if (idToken) {
        try {
          const decodedToken = jwt.decode(idToken, { complete: true });
          if (!decodedToken) {
            return res.status(400).json({
              error: "invalid_token",
              error_description: "ID token is invalid",
            });
          }
          const decodedHeader = decodedToken.header;
          idTokenClaims = await new Promise((resolve, reject) => {
            jwt.verify(
              idToken,
              publicKeyPem,
              { algorithms: ["RS256"] },
              (err, decoded) => {
                if (err) reject(err);
                else resolve(decoded);
              }
            );
          });

          tokenInfo = {
            ...tokenInfo,
            iss: idTokenClaims.iss,
            azp: idTokenClaims.azp,
            aud: idTokenClaims.aud,
            sub: idTokenClaims.sub,
            at_hash: idTokenClaims.at_hash,
            nonce: idTokenClaims.nonce,
            iat: idTokenClaims.iat.toString(),
            exp: idTokenClaims.exp.toString(),
            alg: decodedHeader.alg,
            kid: decodedHeader.kid,
            typ: decodedHeader.typ,
          };

          // Include email claims if present
          if (idTokenClaims.email) {
            tokenInfo.email = idTokenClaims.email;
            tokenInfo.email_verified = idTokenClaims.email_verified.toString();
          }

          // Include profile claims if present
          const profileFields = [
            "name",
            "first_name",
            "middle_name",
            "last_name",
            "preferred_username",
            "picture",
            "gender",
            "birthdate",
            "locale",
            "updated_at",
            "zoneinfo",
          ];
          profileFields.forEach((field) => {
            if (idTokenClaims[field] !== undefined) {
              tokenInfo[field] = idTokenClaims[field];
            }
          });

          // Include any custom claims
          Object.keys(idTokenClaims).forEach((key) => {
            if (
              !tokenInfo.hasOwnProperty(key) &&
              ![
                "iss",
                "sub",
                "aud",
                "exp",
                "iat",
                "azp",
                "at_hash",
                "nonce",
              ].includes(key)
            ) {
              tokenInfo[key] = idTokenClaims[key];
            }
          });
        } catch (error) {
          return res.status(400).json({
            error: "invalid_token",
            error_description: "ID token verification failed",
          });
        }
      }

      // Check if both tokens are for the same user when both are provided
      if (accessToken && idToken) {
        if (
          accessTokenClaims.sub !== idTokenClaims.sub ||
          accessTokenClaims.azp !== idTokenClaims.azp
        ) {
          return res.status(400).json({
            error: "invalid_request",
            error_description:
              "The provided tokens do not match or belong to the same user",
          });
        }
      }

      res.json(tokenInfo);
    } catch (error) {
      console.error("Error in /oauth2/tokeninfo:", error);
      res.status(500).json({
        error: "server_error",
        error_description: "An unexpected error occurred",
      });
    }
  }
);

router.post(
  "/oauth2/revoke",
  [
    body("token").notEmpty().withMessage("Token is required"),
    body("token_type_hint")
      .optional()
      .isIn(["access_token", "refresh_token"])
      .withMessage("Invalid token_type_hint"),
    body("client_id").notEmpty().withMessage("client_id is required"),
    body("client_secret").notEmpty().withMessage("client_secret is required"),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        error: "invalid_request",
        error_description: errors.array()[0].msg,
      });
    }

    const { token, token_type_hint, client_id, client_secret } = req.body;

    try {
      // Validate client
      await validateClient(client_id, client_secret);

      let tokenRevoked = false;

      if (!token_type_hint || token_type_hint === "access_token") {
        tokenRevoked = await revokeAccessToken(token, client_id);
      }

      if (
        (!token_type_hint || token_type_hint === "refresh_token") &&
        !tokenRevoked
      ) {
        await revokeRefreshToken(token, client_id);
      }

      // As per RFC 7009, the authorization server responds with HTTP status code 200
      // even if the token was invalid or already revoked
      return res.status(200).json({});
    } catch (error) {
      console.error("Error in /oauth2/revoke:", error);
      return res.status(500).json({
        error: "server_error",
        error_description: "An unexpected error occurred",
      });
    }
  }
);

// FUCNTIONS
function generateId(type) {
  const prefixesConfig = {
    accessToken: { prefix: "atn", length: 26 },
    refreshToken: { prefix: "rtn", length: 26 },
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

function createAtHash(accessToken) {
  // Step 1: Hash the access token using SHA-256
  const hash = createHash("sha256").update(accessToken).digest();

  // Step 2: Use Uint8Array.prototype.slice to get the first half of the hash
  const halfLength = Math.ceil(hash.length / 2);
  const leftHalfHash = Uint8Array.prototype.slice.call(hash, 0, halfLength);

  // Step 3: Base64 URL encode the left-most half of the hash
  const base64UrlEncodedHash = Buffer.from(leftHalfHash)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  return base64UrlEncodedHash;
}

async function revokeAccessToken(token, clientId) {
  const accessTokenClaimsString = await client.get(
    `accessToken:claims:${token}`
  );
  if (!accessTokenClaimsString) {
    return false; // Token doesn't exist or already revoked
  }

  const accessTokenClaims = JSON.parse(accessTokenClaimsString);
  if (accessTokenClaims.azp !== clientId) {
    throw new Error("Token was not issued to this client");
  }

  await client.del(`accessToken:claims:${token}`);
  return true;
}

async function revokeRefreshToken(token, clientId) {
  const refreshTokenPayloadString = await client.hGet(
    "api:refreshToken:authRequestPayload",
    token
  );
  if (!refreshTokenPayloadString) {
    return false; // Token doesn't exist or already revoked
  }

  const refreshTokenPayload = JSON.parse(refreshTokenPayloadString);
  if (refreshTokenPayload.clientId !== clientId) {
    throw new Error("Token was not issued to this client");
  }

  await client.hDel("api:refreshToken:authRequestPayload", token);
  return true;
}

// Add this at the end of the file
router.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({
    error: "server_error",
    error_description: "An unexpected error occurred",
  });
});

export default router;
