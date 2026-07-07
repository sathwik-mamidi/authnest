const requireAuth = (req, res, next) => {
    // Check if it's a developer route
    const isDeveloperDomain = req.hostname.startsWith('developer.');

    if (isDeveloperDomain) {
        if (!req.session.developerId || !req.session.isAuthenticated) {
            return res.redirect('/login');
        }
    } else {
        // For user routes
        if (!req.session.userId) {
            const returnTo = encodeURIComponent(req.originalUrl);
            return res.redirect(`/login?redirect_uri=${returnTo}`);
        }
    }
    next();
};

const requireGuest = (req, res, next) => {
    const isDeveloperDomain = req.hostname.startsWith('developer.');

    if (isDeveloperDomain) {
        if (req.session.developerId && req.session.isAuthenticated) {
            return res.redirect('/apps');
        }
    } else {
        if (req.session.userId) {
            return res.redirect('/dashboard');
        }
    }
    next();
};

module.exports = { requireAuth, requireGuest };
