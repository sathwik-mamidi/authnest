function viewLocals(req, res, next) {
    res.locals = {
        ...res.locals,
        req,
        userId: req?.session?.userId || null,
        userEmail: req?.session?.email || null,
        developerId: req?.session?.developerId || null
    };
    next();
}

module.exports = { viewLocals };