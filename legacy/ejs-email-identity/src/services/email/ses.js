const { SESClient, SendEmailCommand } = require('@aws-sdk/client-ses');

class SESEmailService {
    constructor() {
        const config = {
            endpoint: 'http://127.0.0.1:4566',
            region: 'us-east-1',
            credentials: {
                accessKeyId: 'test',
                secretAccessKey: 'test'
            },
            forcePathStyle: true,
            tls: false
        };

        this.ses = new SESClient(config);
        this.emails = new Map(); // In-memory storage for development
    }

    async sendEmail({ from, to, subject, text, html }) {
        const params = {
            Source: from,
            Destination: {
                ToAddresses: [to]
            },
            Message: {
                Subject: {
                    Data: subject
                },
                Body: {
                    Text: { Data: text },
                    Html: { Data: html }
                }
            }
        };

        try {
            console.log('Sending email with params:', params);
            const command = new SendEmailCommand(params);
            const response = await this.ses.send(command);

            // Store the email for development
            if (process.env.NODE_ENV === 'development') {
                const emailId = response.MessageId;
                this.emails.set(emailId, {
                    id: emailId,
                    source: from,
                    destination: [to],
                    message: {
                        subject: { data: subject },
                        body: {
                            text: { data: text },
                            html: { data: html }
                        }
                    },
                    timestamp: Date.now()
                });

                // Store in Redis for persistence
                await this.storeEmailInRedis(emailId, {
                    from,
                    to,
                    subject,
                    text,
                    html,
                    timestamp: Date.now()
                });
            }

            console.log('Email sent successfully:', response);
            return response;
        } catch (error) {
            console.error('SES Error:', error);
            throw error;
        }
    }

    async storeEmailInRedis(emailId, emailData) {
        try {
            const redis = require('redis').createClient({
                url: process.env.REDIS_URL
            });
            await redis.connect();

            await redis.hSet(`ses:email:${emailId}`, {
                ...emailData,
                id: emailId
            });

            await redis.disconnect();
        } catch (error) {
            console.error('Error storing email in Redis:', error);
        }
    }

    // Method to get stored emails (for development)
    async getStoredEmails() {
        if (process.env.NODE_ENV !== 'development') {
            throw new Error('Only available in development mode');
        }
        return Array.from(this.emails.values());
    }
}

module.exports = new SESEmailService();