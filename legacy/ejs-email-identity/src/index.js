const express = require("express");
const session = require("express-session");
const RedisStore = require("connect-redis").default;
const redis = require("redis");
const helmet = require("helmet");
const cors = require("cors");
const path = require("path");
const cookieParser = require("cookie-parser");
const expressLayouts = require("express-ejs-layouts");
const { initRedis } = require("./services/user");
const emailService = require("./services/email");
const otpService = require("./services/otp");
const developerService = require("./services/developer");
const oauthService = require("./services/oauth");
const vhost = require("vhost");
const { viewLocals } = require("./middlewares/view");
const sesReceiver = require("./services/email/ses-receiver");
const { generateId } = require("./utils/id-generator");
const crypto = require("crypto");

// Load environment variables
require("dotenv").config();

async function startServer() {
  // Initialize express app
  const app = express();
  const developerApp = express();

  // Redis client for sessions
  const redisClient = await initRedis().catch((err) => {
    console.error("Failed to initialize Redis:", err);
    process.exit(1);
  });

  // Initialize services
  await emailService.init().catch((err) => {
    console.error("Failed to initialize email service:", err);
    process.exit(1);
  });

  await otpService.init().catch((err) => {
    console.error("Failed to initialize OTP service:", err);
    process.exit(1);
  });

  await developerService.init().catch((err) => {
    console.error("Failed to initialize developer service:", err);
    process.exit(1);
  });

  await oauthService.init().catch((err) => {
    console.error("Failed to initialize OAuth service:", err);
    process.exit(1);
  });

  // Session configuration
  const sessionConfig = {
    store: new RedisStore({ client: redisClient }),
    secret: process.env.SESSION_SECRET || "your-secret-key",
    resave: false,
    saveUninitialized: false,
    name: "connect.sid",
    genid: (req) => {
      if (req.hostname.startsWith("developer.")) {
        return generateId("developerSessionId");
      }
      return crypto.randomUUID();
    },
    cookie: {
      secure: false,
      httpOnly: true,
      domain:
        process.env.NODE_ENV === "production" ? ".yourdomain.com" : undefined,
      maxAge: 24 * 60 * 60 * 1000, // 24 hours
      sameSite: "lax",
      path: "/",
    },
  };

  // Apply session middleware to both apps
  app.use(session(sessionConfig));
  developerApp.use(session(sessionConfig));

  // View engine setup
  app.set("view engine", "ejs");
  app.set("views", path.join(__dirname, "views"));
  app.use(expressLayouts);
  app.set("layout", "layouts/main");
  app.use(viewLocals);
  app.use(express.static(path.join(__dirname, "../public")));

  // Middleware
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: [
            "'self'",
            "'unsafe-inline'",
            "'unsafe-eval'",
            "https://cdn.tailwindcss.com",
          ],
          scriptSrcAttr: ["'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "data:", "https:"],
          connectSrc: ["'self'"],
          fontSrc: ["'self'"],
          objectSrc: ["'none'"],
          mediaSrc: ["'self'"],
          frameSrc: ["'none'"],
        },
      },
    })
  );

  app.use(
    cors({
      origin: true, // Allow all origins in development
      credentials: true,
      methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Accept", "Authorization"],
    })
  );
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  // Developer subdomain routes
  developerApp.set("view engine", "ejs");
  developerApp.set("views", path.join(__dirname, "views"));
  developerApp.use(expressLayouts);
  developerApp.set("layout", "layouts/main");
  developerApp.use(viewLocals);
  developerApp.use(express.static(path.join(__dirname, "../public")));

  // Apply the same middleware to developer app
  developerApp.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: [
            "'self'",
            "'unsafe-inline'",
            "'unsafe-eval'",
            "https://cdn.tailwindcss.com",
          ],
          scriptSrcAttr: ["'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "data:", "https:"],
          connectSrc: ["'self'"],
          fontSrc: ["'self'"],
          objectSrc: ["'none'"],
          mediaSrc: ["'self'"],
          frameSrc: ["'none'"],
        },
      },
    })
  );
  developerApp.use(
    cors({
      origin: true, // Allow all origins in development
      credentials: true,
      methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Accept", "Authorization"],
    })
  );
  developerApp.use(express.json());
  developerApp.use(express.urlencoded({ extended: true }));
  developerApp.use(cookieParser());
  developerApp.use(session(sessionConfig));

  // Developer routes
  developerApp.use("/", require("./routes/developer"));

  // Main app routes
  app.use(vhost("developer.localhost", developerApp));
  app.use("/", require("./routes/index"));
  app.use("/auth", require("./routes/auth"));
  app.use("/dashboard", require("./routes/dashboard"));
  app.use("/oauth", require("./routes/oauth"));

  // Start SES receiver in development
  if (process.env.NODE_ENV === "development") {
    sesReceiver.start();
  }

  // Error handling middleware
  app.use((err, req, res, next) => {
    console.error(err.stack);
    res.status(500).render("error", {
      title: "Error",
      error: err,
    });
  });

  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

// Start the server
startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
