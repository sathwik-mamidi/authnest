"use strict";
import "dotenv/config";
import express from "express";
import vhost from "vhost";
import cookieParser from "cookie-parser";
import bodyParser from "body-parser";
import path from "path";
import { fileURLToPath } from "url";
import { createClient } from "redis";

import userRoute from "./src/routes/userRoute.js";
import developerRoute from "./src/routes/developerRoute.js";
import apiRoute from "./src/routes/apiRoute.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const client = createClient({});
client.on("error", (err) => console.log("Redis Client Error", err)).connect();

const app = express();
app.use(cookieParser());
app.use(express.static(path.join(__dirname, "./public")));
app.use(bodyParser.urlencoded({ extended: true }));
app.set("trust proxy", ["loopback", "linklocal", "uniquelocal"]);

// Use CF-Connecting-IP header to get the real IP address
app.use((req, res, next) => {
  req.realIP =
    req.headers["cf-connecting-ip"] ||
    req.headers["x-forwarded-for"] ||
    req.socket.remoteAddress;
  next();
});

// Determine the environment
const isDevelopment = process.env.NODE_ENV === "development";

if (isDevelopment) {
  // Development environment setup
  app.use(vhost("localhost", userRoute));
  app.use(vhost("developer.localhost", developerRoute));
  app.use(vhost("api.localhost", apiRoute));
} else {
  // Production environment setup
  app.use(vhost("authnest.com", userRoute));
  app.use(vhost("developer.authnest.com", developerRoute));
  app.use(vhost("api.authnest.com", apiRoute));
}

// Handle www subdomain redirect for production
app.use(
  vhost("www.authnest.com", (req, res) => {
    res.redirect(301, "https://authnest.com" + req.originalUrl);
  })
);

// Fallback route for unmatched hosts
app.use((req, res) => {
  res.status(404).send("Not Found");
});

app.listen(3000, () => {
  console.log(
    `Server is running on port 3000 in ${
      isDevelopment ? "development" : "production"
    } mode`
  );
});
