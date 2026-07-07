const { SESClient, GetSendStatisticsCommand, ListEmailsCommand } = require('@aws-sdk/client-ses');
const emailService = require('./index');

class SESReceiver {
    constructor() {
        this.ses = new SESClient({
            endpoint: 'http://127.0.0.1:4566',
            region: 'us-east-1',
            credentials: {
                accessKeyId: 'test',
                secretAccessKey: 'test'
            },
            forcePathStyle: true,
            tls: false
        });
        this.lastEmailCount = 0;  // Track last email count
    }

    async pollEmails() {
        let redis;
        try {
            redis = require('redis').createClient({
                url: process.env.REDIS_URL
            });
            await redis.connect();

            const keys = await redis.keys('ses:email:*');

            // Only log if the number of emails has changed
            if (keys.length !== this.lastEmailCount) {
                if (keys.length > 0) {
                    console.log(`Found ${keys.length} emails in storage`);
                }
                this.lastEmailCount = keys.length;
            }

            if (keys.length > 0) {
                const emails = [];
                for (const key of keys) {
                    const emailData = await redis.hGetAll(key);
                    if (emailData) {
                        emails.push({
                            key,
                            source: emailData.from,
                            destination: [emailData.to],
                            message: {
                                subject: { data: emailData.subject },
                                body: {
                                    text: { data: emailData.text },
                                    html: { data: emailData.html }
                                }
                            },
                            timestamp: parseInt(emailData.timestamp)
                        });
                    }
                }

                for (const email of emails) {
                    await this.processEmail(email);
                    // Delete the processed email from SES storage
                    await redis.del(email.key);
                }
            }
        } catch (error) {
            if (!error.message?.includes('ECONNREFUSED')) {
                console.error('Error polling emails:', error);
            }
        } finally {
            if (redis) {
                await redis.disconnect().catch(() => {});
            }
        }
    }

    async processEmail(email) {
        try {
            const { source, destination, message } = email;
            const to = destination[0];
            const userId = to.split('@')[0];

            const emailData = {
                id: `email:${Date.now()}:${Math.random().toString(36).substr(2, 9)}`,
                subject: message.subject.data,
                from: {
                    address: source,
                    name: source.split('@')[0]
                },
                text: message.body.text?.data || '',
                html: message.body.html?.data || '',
                receivedAt: Date.now(),
                read: false
            };

            await emailService.storeEmail(userId, emailData);
            console.log(`Processed and stored email for ${userId}`);
        } catch (error) {
            console.error('Error processing SES email:', error);
        }
    }

    start(initialInterval = 5000) {
        let interval = initialInterval;
        const maxInterval = 30000;

        const poll = async () => {
            try {
                await this.pollEmails();
                interval = initialInterval; // Reset interval on success
            } catch (error) {
                interval = Math.min(interval * 2, maxInterval);
            }
            this.pollInterval = setTimeout(poll, interval);
        };

        poll();
        console.log('SES receiver started with initial interval:', initialInterval);
    }

    stop() {
        if (this.pollInterval) {
            clearTimeout(this.pollInterval);
            console.log('SES receiver stopped');
        }
    }
}

module.exports = new SESReceiver();