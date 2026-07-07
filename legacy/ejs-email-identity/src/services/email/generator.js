const { customAlphabet } = require('nanoid');

// Create nanoid with only alphanumeric characters
const nanoid = customAlphabet('0123456789abcdefghijklmnopqrstuvwxyz', 13);

class EmailGenerator {
  static generateAuthnestEmail() {
    const uuid = nanoid();
    return `${uuid}@authnest.com`;
  }

  static validateAuthnestEmail(email) {
    const pattern = /^[a-z0-9]{13}@authnest\.com$/;
    return pattern.test(email);
  }
}

module.exports = EmailGenerator;