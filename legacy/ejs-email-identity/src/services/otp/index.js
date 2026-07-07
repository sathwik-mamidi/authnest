const { Resend } = require('resend');
const crypto = require('crypto');
const redis = require('redis');

class OTPService {
    constructor() {
        this.redisClient = redis.createClient({
            url: process.env.REDIS_URL
        });
    }

    async init() {
        this.resend = new Resend(process.env.RESEND_API_KEY);
        await this.redisClient.connect();
    }

    generateOTP() {
        return crypto.randomInt(100000, 999999).toString();
    }

    async sendOTP(email) {
        const otp = this.generateOTP();

        // Store OTP in Redis with 10 minutes expiry
        await this.redisClient.set(
            `dev_otp:${email}`,
            otp,
            'EX',
            600 // 10 minutes
        );

        // Send email using Resend
        const { error } = await this.resend.emails.send({
            from: "Authnest Security <verify@mail.authnest.com>",
            to: [email],
            subject: "Your Authnest Verification Code",
            html: `
                <!DOCTYPE html>
                <html lang="en">
                <head>
                    <meta charset="UTF-8">
                    <meta name="viewport" content="width=device-width, initial-scale=1.0">
                    <title>Authnest Verification Code</title>
                    <style>
                        body { line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; }
                        .container { padding: 20px; }
                        h1 { color: #000; }
                        .otp { font-size: 24px; font-weight: bold; color: #000; text-align: left; margin: 20px 0; }
                    </style>
                </head>
                <body>
                    <div class="container">
                        <h1>Authnest Verification Code</h1>
                        <p>Please use the verification code below to complete your action:</p>
                        <p class="otp"><strong>${otp}</strong></p>
                        <p>This code will expire in 10 minutes.</p>
                        <p>If you didn't request this code, please ignore this email.</p>
                    </div>
                </body>
                </html>
            `,
            text: `
                Authnest Verification Code
                Please use the verification code below to complete your action:
                ${otp}
                This code will expire in 10 minutes.
                If you didn't request this code, please ignore this email.
            `,
        });

        if (error) throw new Error('Failed to send OTP email');
        return true;
    }

    async verifyOTP(email, otp) {
        const storedOTP = await this.redisClient.get(`dev_otp:${email}`);
        if (!storedOTP) return false;

        const isValid = storedOTP === otp;
        if (isValid) {
            // Delete OTP after successful verification
            await this.redisClient.del(`dev_otp:${email}`);
        }

        return isValid;
    }
}

module.exports = new OTPService();