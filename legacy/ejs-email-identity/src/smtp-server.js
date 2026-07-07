const { SMTPServer } = require('smtp-server');
const emailReceiver = require('./services/email/receiver');

const smtpServer = new SMTPServer({
    secure: false,
    authOptional: true,
    disabledCommands: ['AUTH'],

    onData(stream, session, callback) {
        let rawEmail = '';
        stream.on('data', (chunk) => {
            rawEmail += chunk;
        });

        stream.on('end', async () => {
            try {
                await emailReceiver.processIncomingEmail(rawEmail);
                callback();
            } catch (error) {
                console.error('Error processing incoming email:', error);
                callback(new Error('Error processing email'));
            }
        });
    }
});

const SMTP_PORT = process.env.SMTP_PORT || 25;
smtpServer.listen(SMTP_PORT, () => {
    console.log(`SMTP server listening on port ${SMTP_PORT}`);
});