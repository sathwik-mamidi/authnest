const express = require('express');
const router = express.Router();
const { requireAuth, requireGuest } = require('../middlewares/auth');
const developerService = require('../services/developer');
const otpService = require('../services/otp');
const multer = require('multer');
const path = require('path');
const { SCOPES } = require('../constants/scopes');

// Configure multer for logo uploads
const storage = multer.diskStorage({
    destination: 'public/uploads/logos',
    filename: function(req, file, cb) {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, 'logo-' + uniqueSuffix + path.extname(file.originalname));
    }
});

const upload = multer({
    storage: storage,
    limits: {
        fileSize: 1024 * 1024 // 1MB
    },
    fileFilter: function(req, file, cb) {
        const allowedTypes = ['image/jpeg', 'image/png', 'image/bmp'];
        if (!allowedTypes.includes(file.mimetype)) {
            cb(new Error('Invalid file type'));
        }
        cb(null, true);
    }
});

// Add some debug logging
console.log('Developer service functions:', Object.keys(developerService));

// Login page
router.get('/login', requireGuest, (req, res) => {
    res.render('developer/login', {
        title: 'Developer Login',
        error: null
    });
});

// Protected routes
router.get('/apps', requireAuth, async (req, res) => {
    try {
        const apps = await developerService.getDeveloperApplications(req.session.developerId);
        res.render('developer/apps', {
            title: 'Your Applications',
            apps
        });
    } catch (error) {
        console.error('Error fetching apps:', error);
        res.status(500).render('error', {
            title: 'Error',
            error: 'Failed to fetch applications'
        });
    }
});

// Create new application form
router.get('/apps/new', requireAuth, (req, res) => {
    res.render('developer/new-app', {
        title: 'Create New Application'
    });
});

// Create new application
router.post('/apps', upload.single('logo'), async (req, res) => {
    try {
        const app = await developerService.createApplication(
            req.session.developerId,
            req.body,
            req.file
        );
        res.json(app);
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
});

// View application details
router.get('/apps/:id', requireAuth, async (req, res) => {
    try {
        const app = await developerService.getApplication(req.params.id);
        if (!app || app.developerId !== req.session.developerId) {
            return res.status(404).render('error', {
                title: 'Error',
                error: 'Application not found'
            });
        }

        res.render('developer/app-details', {
            title: app.name,
            app,
            SCOPES,
            env: {
                AUTH_DOMAIN: process.env.AUTH_DOMAIN || 'authnest.com',
                API_DOMAIN: process.env.API_DOMAIN || 'api.authnest.com'
            }
        });
    } catch (error) {
        console.error('Error fetching app:', error);
        res.status(500).render('error', {
            title: 'Error',
            error: 'Failed to fetch application details'
        });
    }
});

// Add this route for deleting applications
router.delete('/apps/:id', requireAuth, async (req, res) => {
    try {
        await developerService.deleteApplication(req.params.id, req.session.developerId);
        res.json({ success: true });
    } catch (error) {
        console.error('Error deleting app:', error);
        res.status(400).json({
            success: false,
            error: 'Failed to delete application'
        });
    }
});

// Add this route for updating applications
router.put('/apps/:id', requireAuth, async (req, res) => {
    try {
        const app = await developerService.updateApplication(
            req.params.id,
            req.session.developerId,
            req.body
        );
        res.json({ success: true, app });
    } catch (error) {
        console.error('Error updating app:', error);
        res.status(400).json({
            success: false,
            error: error.message || 'Failed to update application'
        });
    }
});

router.post('/auth/send-otp', async (req, res) => {
    try {
        const { email } = req.body;
        console.log('Sending OTP for email:', email);

        await otpService.sendOTP(email);
        res.json({ success: true });
    } catch (error) {
        console.error('Error sending OTP:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to send OTP'
        });
    }
});

router.post('/auth/verify-otp', async (req, res) => {
    try {
        const { email, otp } = req.body;
        console.log('Verifying OTP for:', email);
        console.log('Developer service:', developerService);
        console.log('Available functions:', Object.keys(developerService));

        const isValid = await otpService.verifyOTP(email, otp);
        console.log('OTP valid:', isValid);

        if (!isValid) {
            return res.status(400).json({ error: 'Invalid verification code' });
        }

        // Check if developer exists
        console.log('Finding developer by email:', email);
        let developer = await developerService.findDeveloperByEmail(email);
        console.log('Existing developer:', developer);

        // If not, create new developer (first-time signup)
        if (!developer) {
            console.log('First time signup, creating developer account');
            developer = await developerService.createDeveloper(email);
            console.log('Created new developer:', developer);
        }

        // Set session with developer ID
        req.session.developerId = developer.id;
        req.session.email = developer.email;
        req.session.isAuthenticated = true;

        // Save session explicitly
        await new Promise((resolve, reject) => {
            req.session.save((err) => {
                if (err) {
                    console.error('Session save error:', err);
                    reject(err);
                }
                console.log('Session saved:', req.session);
                resolve();
            });
        });

        res.json({
            success: true,
            redirect: '/apps',
            developer
        });
    } catch (error) {
        console.error('Auth error:', error);
        console.error('Error stack:', error.stack);
        res.status(500).json({
            success: false,
            error: 'Authentication failed'
        });
    }
});

// Add logout route
router.post('/auth/logout', (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            console.error('Error destroying session:', err);
            res.status(500).json({ success: false, error: 'Failed to logout' });
        } else {
            res.json({ success: true });
        }
    });
});

// Add these routes for client management

// Get application clients
router.get('/apps/:appId/clients', requireAuth, async (req, res) => {
    try {
        const app = await developerService.getApplication(req.params.appId);
        if (!app || app.developerId !== req.session.developerId) {
            return res.status(404).json({ error: 'Application not found' });
        }
        res.json(app.clients);
    } catch (error) {
        console.error('Error fetching clients:', error);
        res.status(500).json({ error: 'Failed to fetch clients' });
    }
});

// Create new client
router.post('/apps/:appId/clients', requireAuth, async (req, res) => {
    try {
        // Log the incoming data to debug
        console.log('Request body:', req.body);

        // Process the data
        const clientData = {
            name: req.body.name,
            type: req.body.type,
            redirectUris: Array.isArray(req.body.redirectUris)
                ? req.body.redirectUris
                : req.body.redirectUris?.split('\n').map(uri => uri.trim()).filter(Boolean) || [],
            jsOrigins: Array.isArray(req.body.jsOrigins)
                ? req.body.jsOrigins
                : req.body.jsOrigins?.split('\n').map(origin => origin.trim()).filter(Boolean) || []
        };

        const client = await developerService.createClient(
            req.params.appId,
            req.session.developerId,
            clientData
        );

        res.json(client);
    } catch (error) {
        console.error('Error creating client:', error);
        res.status(400).json({ error: error.message || 'Failed to create client' });
    }
});

// Update client
router.put('/apps/:appId/clients/:clientId', requireAuth, async (req, res) => {
    try {
        // Process the data
        const clientData = {
            name: req.body.name,
            type: req.body.type,
            redirectUris: Array.isArray(req.body.redirectUris)
                ? req.body.redirectUris
                : req.body.redirectUris?.split('\n').map(uri => uri.trim()).filter(Boolean) || [],
            ...(req.body.type === 'spa' ? {
                jsOrigins: Array.isArray(req.body.jsOrigins)
                    ? req.body.jsOrigins
                    : req.body.jsOrigins?.split('\n').map(origin => origin.trim()).filter(Boolean) || []
            } : {})
        };

        const client = await developerService.updateClient(
            req.params.clientId,
            req.params.appId,
            req.session.developerId,
            clientData
        );

        res.json(client);
    } catch (error) {
        console.error('Error updating client:', error);
        res.status(400).json({ error: error.message || 'Failed to update client' });
    }
});

// Delete client
router.delete('/apps/:appId/clients/:clientId', requireAuth, async (req, res) => {
    try {
        await developerService.deleteClient(req.params.clientId, req.session.developerId);
        res.json({ success: true });
    } catch (error) {
        console.error('Error deleting client:', error);
        res.status(400).json({ error: 'Failed to delete client' });
    }
});

// Add logo upload route
router.post('/apps/:id/logo', requireAuth, upload.single('logo'), async (req, res) => {
    try {
        if (!req.file) {
            throw new Error('No file uploaded');
        }

        const app = await developerService.updateApplication(
            req.params.id,
            req.session.developerId,
            { logo: `/uploads/logos/${req.file.filename}` }
        );

        res.json({ success: true, app });
    } catch (error) {
        console.error('Error uploading logo:', error);
        res.status(400).json({
            success: false,
            error: error.message || 'Failed to upload logo'
        });
    }
});

// Add this route for debugging (remove in production)
router.get('/debug/redis', async (req, res) => {
    try {
        const redisClient = await developerService.getRedisClient();
        const keys = await redisClient.keys('*');
        const data = {};

        for (const key of keys) {
            if (key.startsWith('developer:')) {
                data[key] = await redisClient.hGetAll(key);
            } else {
                data[key] = await redisClient.get(key);
            }
        }

        res.json(data);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;