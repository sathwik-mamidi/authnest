const { simpleParser } = require('mailparser');
const redis = require('redis');

class EmailReceiver {
    constructor() {
        this.redisClient = redis.createClient({
            url: process.env.REDIS_URL
        });
    }

    async init() {
        await this.redisClient.connect();
    }

    async processIncomingEmail(rawEmail) {
        try {
            // Parse email
            const email = await simpleParser(rawEmail);

            // Extract recipient (local part before @authnest.com)
            const to = email.to.value[0].address;
            const userId = to.split('@')[0];

            // Store email in Redis
            const emailId = `email:${Date.now()}:${Math.random().toString(36).substr(2, 9)}`;
            const emailData = {
                id: emailId,
                subject: email.subject,
                from: {
                    address: email.from.value[0].address,
                    name: email.from.value[0].name
                },
                text: email.text,
                html: email.html,
                receivedAt: Date.now(),
                read: false
            };

            // Add to user's email list
            await this.redisClient.lPush(`user:${userId}:emails`, emailId);
            await this.redisClient.hSet(emailId, this._stringifyValues(emailData));

            console.log(`Processed email for user ${userId}:`, emailData);
            return emailData;
        } catch (error) {
            console.error('Error processing email:', error);
            throw error;
        }
    }

    _stringifyValues(obj) {
        return Object.fromEntries(
            Object.entries(obj).map(([key, value]) => [
                key,
                typeof value === 'object' ? JSON.stringify(value) : String(value)
            ])
        );
    }
}

module.exports = new EmailReceiver();