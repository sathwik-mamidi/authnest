const express = require('express');
const router = express.Router();
const { requireGuest } = require('../middlewares/auth');

router.get("/", async (req, res) => {
    // Check if we're on the developer subdomain
    const isDeveloperDomain = req.hostname.startsWith('developer.');

    if (isDeveloperDomain) {
        // Developer portal home page
        res.render("developer/home", {
            title: "Authnest for Developers",
            redirectUrl: req.query.redirect_uri,
            appName: req.query.app_name
        });
    } else {
        // Main user portal home page
        res.render("home", {
            title: "Authnest",
            redirectUrl: req.query.redirect_uri,
            appName: req.query.app_name,
            isAuthenticated: !!req.session.userId
        });
    }
});

router.get('/', (req, res) => {
    res.render('index', {
        title: 'Welcome to Authnest',
        isAuthenticated: !!req.session.userId
    });
});

module.exports = router;