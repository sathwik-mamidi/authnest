const nodemailer = require('nodemailer');
const { simpleParser } = require('mailparser');
const SMTPServer = require('smtp-server').SMTPServer;
const redis = require('redis');
const emailReceiver = require('./receiver');

class EmailService {
    constructor() {
        // SMTP transport for sending emails (Maildev)
        this.transporter = nodemailer.createTransport({
            host: '127.0.0.1',     // Use IP instead of localhost
            port: process.env.SMTP_PORT || 1025,
            secure: false,
            ignoreTLS: true,       // Disable TLS for testing
            tls: {
                rejectUnauthorized: false
            }
        });

        // Redis client for storing emails
        this.redisClient = redis.createClient({
            url: process.env.REDIS_URL
        });

        // Initialize SMTP server for receiving emails
        this.smtpServer = new SMTPServer({
            secure: false,
            authOptional: true,
            disabledCommands: ['AUTH'],
            onData: this.handleIncomingMail.bind(this),
            logger: process.env.NODE_ENV === 'development'
        });
    }

    async init() {
        await this.redisClient.connect();

        // Start SMTP server
        this.smtpServer.listen(process.env.INCOMING_SMTP_PORT, () => {
            console.log(`SMTP Server listening on port ${process.env.INCOMING_SMTP_PORT}`);
        });
    }

    // Handle incoming emails
    async handleIncomingMail(stream, session, callback) {
        try {
            const parsed = await simpleParser(stream);
            const to = parsed.to.value[0].address;
            const userEmail = to.split('@')[0];

            // Store more comprehensive email data in Redis
            await this.redisClient.lPush(`emails:${userEmail}`, JSON.stringify({
                id: Date.now().toString(36) + Math.random().toString(36).substr(2),
                from: {
                    address: parsed.from.value[0].address,
                    name: parsed.from.value[0].name
                },
                subject: parsed.subject,
                text: parsed.text,
                html: parsed.html,
                attachments: parsed.attachments,
                receivedAt: Date.now(),
                read: false
            }));

            callback();
        } catch (error) {
            console.error('Error processing incoming email:', error);
            callback(new Error('Error processing email'));
        }
    }

    // Get user's emails
    async getUserEmails(userId, page = 0, limit = 20) {
        const start = page * limit;
        const end = start + limit - 1;

        // Get email IDs from user's list
        const emailIds = await this.redisClient.lRange(`user:${userId}:emails`, start, end);

        // Get email details
        const emails = await Promise.all(
            emailIds.map(async (emailId) => {
                const emailData = await this.redisClient.hGetAll(emailId);
                return {
                    ...emailData,
                    from: JSON.parse(emailData.from),
                    receivedAt: parseInt(emailData.receivedAt),
                    read: emailData.read === 'true'
                };
            })
        );

        return emails;
    }

    // Send email
    async sendEmail(to, subject, text, html) {
        await this.transporter.sendMail({
            from: process.env.DEFAULT_FROM_EMAIL,
            to,
            subject,
            text,
            html
        });
    }

    // Add a test method for development
    async sendTestEmail(to) {
        if (process.env.NODE_ENV !== 'development') {
            throw new Error('Test emails can only be sent in development mode');
        }

        await this.sendEmail(
            to,
            'Test Email from Authnest',
            'This is a test email from your Authnest account.',
            '<h1>Test Email</h1><p>This is a test email from your Authnest account.</p>'
        );
    }

    // Get single email by ID
    async getEmail(userId, emailId) {
        // Verify email belongs to user
        const userEmails = await this.redisClient.lRange(`user:${userId}:emails`, 0, -1);
        if (!userEmails.includes(emailId)) {
            throw new Error('Email not found');
        }

        const emailData = await this.redisClient.hGetAll(emailId);
        return {
            ...emailData,
            from: JSON.parse(emailData.from),
            receivedAt: parseInt(emailData.receivedAt),
            read: emailData.read === 'true'
        };
    }

    // Mark email as read
    async markEmailAsRead(userId, emailId) {
        await this.redisClient.hSet(emailId, 'read', 'true');
    }

    // Add method to store email
    async storeEmail(userId, emailData) {
        const emailId = emailData.id;

        // Add to user's email list
        await this.redisClient.lPush(`user:${userId}:emails`, emailId);

        // Store email data
        await this.redisClient.hSet(emailId, this._stringifyValues(emailData));

        console.log(`Stored email for user ${userId}:`, emailData);
    }

    _stringifyValues(obj) {
        return Object.entries(obj).reduce((acc, [key, value]) => {
            acc[key] = typeof value === 'object' ? JSON.stringify(value) : String(value);
            return acc;
        }, {});
    }
}

module.exports = new EmailService();