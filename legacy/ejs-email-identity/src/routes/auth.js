const express = require('express');
const router = express.Router();
const userService = require('../services/user');
const { validateEmail } = require('../utils/validation');
const { requireAuth, requireGuest } = require('../middlewares/auth');

router.post('/create-email', express.json(), express.urlencoded({ extended: true }), async (req, res) => {
    try {
        console.log('Request method:', req.method);
        console.log('Content-Type:', req.headers['content-type']);
        console.log('Raw body:', req.body);

        const emailPrefix = req.body.emailPrefix;
        console.log('Extracted emailPrefix:', emailPrefix);

        if (!emailPrefix) {
            console.error('No email prefix received');
            return res.status(400).json({
                success: false,
                error: 'Email prefix is required'
            });
        }

        // Server-side validation
        const errors = validateEmail(emailPrefix);
        console.log('Validation errors:', errors);

        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                error: errors[0]
            });
        }

        // Create the full email
        const email = `${emailPrefix}@authnest.com`;
        console.log('Creating email:', email);

        // Check if email already exists
        const existingUser = await userService.findUserByEmail(email);
        if (existingUser) {
            return res.status(400).json({
                success: false,
                error: 'This email is already taken'
            });
        }

        // Create user with custom email
        const user = await userService.createUser(email);
        await userService.mapEmailToUserId(email, user.id);  // Map email to user ID
        console.log('Created user:', user);

        // Set session data
        req.session.userId = user.id;
        req.session.email = email;
        req.session.isAuthenticated = true;

        // Save session explicitly
        await new Promise((resolve, reject) => {
            req.session.save((err) => {
                if (err) {
                    console.error('Session save error:', err);
                    reject(err);
                }
                console.log('Session saved successfully');
                resolve();
            });
        });

        console.log('Session after save:', req.session);

        // Add auth history
        await userService.addAuthHistory(email, {
            type: 'signup',
            success: true,
            timestamp: Date.now()
        });

        // Send response with session cookie
        res.json({
            success: true,
            email,
            redirect: '/dashboard'  // Add redirect URL
        });
    } catch (error) {
        console.error('Server error:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to create email',
            details: process.env.NODE_ENV === 'development' ? error.message : undefined
        });
    }
});

// Add logout route
router.get('/logout', (req, res) => {
    // Destroy session
    req.session.destroy((err) => {
        if (err) {
            console.error('Error destroying session:', err);
        }
        // Clear session cookie
        res.clearCookie('connect.sid');
        // Redirect to home
        res.redirect('/');
    });
});

// Login route
router.get('/login', requireGuest, (req, res) => {
    const redirectUri = req.query.redirect_uri || '/dashboard';
    res.render('auth/login', {
        title: 'Login',
        redirectUri
    });
});

// Handle login
router.post('/login', async (req, res) => {
    try {
        const { email } = req.body;
        // Generate or get user
        const user = await userService.findOrCreateUser(email);

        // Set user session
        req.session.userId = user.id;

        // Get redirect URI from query or default to dashboard
        const redirectUri = req.query.redirect_uri || '/dashboard';

        res.json({
            success: true,
            redirect: decodeURIComponent(redirectUri)
        });
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to process login'
        });
    }
});

module.exports = router;