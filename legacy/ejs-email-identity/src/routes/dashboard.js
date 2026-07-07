const express = require("express");
const router = express.Router();
const { requireAuth } = require("../middlewares/auth");
const emailService = require('../services/email');
const userService = require('../services/user');

router.get("/", requireAuth, async (req, res) => {
  const showNewEmailModal = req.query.modal === "new-email";
  const redirectUrl = req.query.redirect_uri;
  const appName = req.query.app_name;
  const selectedEmailId = req.query.email;

  const userEmail = req.session.email.split("@")[0];
  const emails = await emailService.getUserEmails(userEmail);

  // Get selected email if any
  const selectedEmail = selectedEmailId ?
      await emailService.getEmail(userEmail, selectedEmailId) : null;

  if (selectedEmail) {
      await emailService.markEmailAsRead(userEmail, selectedEmailId);
  }

  const formattedEmails = emails.map(email => ({
      id: email.id,
      subject: email.subject,
      from: email.from.address,
      fromName: email.from.name,
      timeAgo: formatTimeAgo(email.receivedAt),
      read: email.read
  }));

  try {
      const userId = req.session.userId.replace('user:', '');
      const authHistory = await userService.getAuthHistory(userId);

      const formattedHistory = authHistory.map(entry => ({
          ...entry,
          timeAgo: formatTimeAgo(entry.timestamp)
      }));

      res.render("dashboard", {
          title: "Dashboard",
          userEmail: req.session.email,
          authHistory: formattedHistory,
          emails: formattedEmails,
          selectedEmail,
          showNewEmailModal,
          redirectUrl,
          appName,
          formatTimeAgo
      });
  } catch (error) {
      console.error('Error fetching dashboard:', error);
      res.status(500).render('error', {
          title: 'Error',
          error: 'Failed to load dashboard'
      });
  }
});

function formatTimeAgo(timestamp) {
    if (!timestamp) return 'unknown time';

    const date = typeof timestamp === 'number' ? timestamp : parseInt(timestamp);
    if (isNaN(date)) return 'invalid date';

    const seconds = Math.floor((Date.now() - date) / 1000);

    if (seconds < 30) return "just now";
    if (seconds < 60) return "less than a minute";
    if (seconds < 3600) {
        const minutes = Math.floor(seconds / 60);
        return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
    }
    if (seconds < 86400) {
        const hours = Math.floor(seconds / 3600);
        return `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
    }
    if (seconds < 2592000) { // 30 days
        const days = Math.floor(seconds / 86400);
        return `${days} ${days === 1 ? 'day' : 'days'}`;
    }
    // For older dates, return the actual date
    return new Date(date).toLocaleDateString();
}

// Add this route for testing in development
if (process.env.NODE_ENV === 'development') {
    router.post('/test-email', requireAuth, async (req, res) => {
        try {
            await emailService.sendTestEmail(req.session.email);
            res.json({ success: true, message: 'Test email sent' });
        } catch (error) {
            console.error('Error sending test email:', error);
            res.status(500).json({ success: false, error: 'Failed to send test email' });
        }
    });
}

module.exports = router;
