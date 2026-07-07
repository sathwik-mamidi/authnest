const { customAlphabet } = require("nanoid");

const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const nanoid = customAlphabet(alphabet, 26);

const PREFIXES = {
  developerSessionId: 'dss',  // developer session
  userSessionId: 'uss',       // user session
  developerId: 'did',         // developer ID
  userId: 'uid',              // user ID
  appId: 'aid',              // application ID
  clientId: 'cid',           // client ID
  clientSecret: 'cse'        // client secret
};

function generateId(type) {
  if (!PREFIXES[type]) {
    throw new Error(`Invalid ID type: ${type}`);
  }
  return `${PREFIXES[type]}_${nanoid()}`;
}

module.exports = { generateId };
