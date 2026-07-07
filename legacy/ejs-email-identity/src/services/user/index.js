const redis = require('redis');
const { generateId } = require('../../utils/id-generator');

let client;

async function initRedis() {
    client = redis.createClient({
        url: process.env.REDIS_URL
    });
    await client.connect();
    return client;
}

async function createUser(email) {
    const userId = generateId('userId');
    await client.hSet(userId, {
        id: userId,
        email: email,
        createdAt: Date.now()
    });
    return { id: userId, email };
}

async function findUserByEmail(email) {
    const userIdKey = `email:${email}`;
    const userId = await client.get(userIdKey);

    if (!userId) {
        return null;
    }

    const user = await client.hGetAll(userId);
    return Object.keys(user).length > 0 ? user : null;
}

async function getUser(userId) {
    const user = await client.hGetAll(userId);
    return Object.keys(user).length > 0 ? user : null;
}

async function addAuthHistory(userId, data) {
    const historyKey = `${userId}:auth_history`;
    await client.lPush(historyKey, JSON.stringify({
        ...data,
        timestamp: Date.now()
    }));
}

async function getAuthHistory(userId) {
    try {
        const historyKey = `${userId}:auth_history`;
        const history = await client.lRange(historyKey, 0, -1);
        return history.map(entry => {
            try {
                return JSON.parse(entry);
            } catch (error) {
                console.error('Error parsing history entry:', error);
                return null;
            }
        }).filter(entry => entry !== null);
    } catch (error) {
        console.error('Error getting auth history:', error);
        return [];
    }
}

async function mapEmailToUserId(email, userId) {
    const userIdKey = `email:${email}`;
    await client.set(userIdKey, userId);
}

module.exports = {
    initRedis,
    createUser,
    getUser,
    findUserByEmail,
    addAuthHistory,
    getAuthHistory,
    mapEmailToUserId
};